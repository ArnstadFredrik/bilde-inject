import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readSidecar, sidecarPath, sidecarTemplate, writeSidecar } from './xmp';

let work: string;

beforeAll(async () => {
	work = await mkdtemp(path.join(tmpdir(), 'xmp-test-'));
});

afterAll(async () => {
	await rm(work, { recursive: true, force: true });
});

async function makeImage(name: string, content = 'jpeg-bytes'): Promise<string> {
	const file = path.join(work, name);
	await writeFile(file, content, { flag: 'wx' });
	return file;
}

describe('xmp-sidecar', () => {
	it('skriver en standardkonform mal med rating 0 og tom Bag', async () => {
		const image = await makeImage('a.jpg');
		await writeSidecar(image, { rating: 0, tags: [] });
		const content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toContain('xmlns:xmp="http://ns.adobe.com/xap/1.0/"');
		expect(content).toContain('xmlns:dc="http://purl.org/dc/elements/1.1/"');
		expect(content).toContain('xmp:Rating="0"');
		expect(content).toContain('<rdf:Bag/>');
	});

	it('holder xmpDM:pick i sync med flagget (Adobe Dynamic Media-konvensjonen)', async () => {
		const image = await makeImage('pick.jpg');
		await writeSidecar(image, { rating: 2, tags: [], flag: true });
		let content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toContain('xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"');
		expect(content).toMatch(/xmp:Rating="2"/);
		expect(content).toMatch(/xmpDM:pick="1"/);
		await writeSidecar(image, { rating: -1, tags: [], flag: false });
		content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toMatch(/xmp:Rating="-1"/);
		expect(content).toMatch(/xmpDM:pick="-1"/);
		await writeSidecar(image, { rating: 3, tags: [] });
		content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toMatch(/xmp:Rating="3"/);
		expect(content).toMatch(/xmpDM:pick="0"/);
	});

	it('leser RapidRAW-flagg: pick=1 → flagg uavhengig av stjerner, pick=-1 → avvis', async () => {
		const rapidraw = (pick: string, rating: string) => `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Bilde Inject">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:Rating="${rating}"
   xmp:MetadataDate="2026-12-19T21:30:49.909Z"
   xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"
   xmpDM:pick="${pick}">
   <dc:subject>
    <rdf:Bag/>
   </dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

		// Plukket i RapidRAW → flagg, stjernene urørt
		const plukket = await makeImage('plukket.jpg');
		await writeFile(sidecarPath(plukket), rapidraw('1', '0'), 'utf8');
		expect(await readSidecar(plukket)).toMatchObject({ rating: 0, flag: true });

		// Avvist i RapidRAW → avvist i appen
		const avvist = await makeImage('rapidraw-avvist.jpg');
		await writeFile(sidecarPath(avvist), rapidraw('-1', '0'), 'utf8');
		expect(await readSidecar(avvist)).toMatchObject({ rating: -1, flag: false });

		// Plukket med stjerner: både flagg og stjerner bevares
		const medStjerner = await makeImage('stjerner.jpg');
		await writeFile(sidecarPath(medStjerner), rapidraw('1', '3'), 'utf8');
		expect(await readSidecar(medStjerner)).toMatchObject({ rating: 3, flag: true });
	});

	it('rydder bort duplikat-pick som RapidRAW kan etterlate (ulovlig XML)', async () => {
		const image = await makeImage('duplikat.jpg');
		// Nøyaktig formen RapidRAW skrev (pick både etter Rating og etter MetadataDate)
		const duplikat = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Bilde Inject">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:Rating="5" xmpDM:pick="1"
   xmp:MetadataDate="2026-12-19T21:31:00.026Z"
   xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"
   xmpDM:pick="1">
   <dc:subject>
    <rdf:Bag/>
   </dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
		await writeFile(sidecarPath(image), duplikat, 'utf8');
		// Behold bildet flagget: rating 5 + flag → nøyaktig én pick="1" igjen
		await writeSidecar(image, { rating: 5, tags: [], flag: true });
		const content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content.match(/xmpDM:pick="-?[0-9]"/g)).toHaveLength(1);
		expect(content).toMatch(/xmp:Rating="5"/);
		expect(content).toMatch(/xmpDM:pick="1"/);
	});

	it('legger til xmlns:xmpDM når sidecaren mangler deklarasjonen (gamle maler)', async () => {
		const image = await makeImage('uten-navnerom.jpg');
		const gammel = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Bilde Inject">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:Rating="0">
   <dc:subject>
    <rdf:Bag/>
   </dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
		await writeFile(sidecarPath(image), gammel, 'utf8');
		await writeSidecar(image, { rating: 0, tags: [], flag: true });
		const content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toContain('xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"');
		// Gyldig XML med navnerommet oppløst — exiftool må kunne lese pick
		const { execFileSync } = await import('node:child_process');
		const lest = execFileSync(process.env.EXIFTOOL_PATH || 'exiftool', ['-s3', '-XMP-xmpDM:Pick', sidecarPath(image)]).toString().trim();
		expect(lest).toBe('1');
	});

	it('skriver og fjerner prosjektbeskrivelsen i dc:description (LangAlt x-default)', async () => {
		const image = await makeImage('beskrivelse.jpg');
		await writeSidecar(image, { rating: 2, tags: ['jul'], beskrivelse: 'Julekortbilder 2026 — utvalg' });
		let content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toContain('<dc:description>');
		expect(content).toContain('xml:lang="x-default"');
		expect(content).toContain('Julekortbilder 2026 — utvalg');
		expect(content).toMatch(/xmp:Rating="2"/);
		expect(content).toMatch(/<rdf:li>jul<\/rdf:li>/);

		// Gyldig XML og lesbar for exiftool
		const { execFileSync } = await import('node:child_process');
		const lest = execFileSync(process.env.EXIFTOOL_PATH || 'exiftool', ['-s3', '-XMP-dc:Description', sidecarPath(image)]).toString().trim();
		expect(lest).toContain('Julekortbilder 2026');

		// undefined beskrivelse = urørt
		await writeSidecar(image, { rating: 3, tags: ['jul'] });
		content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toContain('Julekortbilder 2026 — utvalg');
		expect(content).toMatch(/xmp:Rating="3"/);

		// tom streng = fjernet
		await writeSidecar(image, { rating: 3, tags: ['jul'], beskrivelse: '' });
		content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).not.toContain('<dc:description>');
		expect(content).not.toContain('dc:description=');
		expect(content).toMatch(/xmp:Rating="3"/);
	});

	it('erstatter attributtdc:description (kortform) med elementform', async () => {
		const image = await makeImage('kortform.jpg');
		const kortform = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Bilde Inject">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   dc:description="Gammel kortform"
   xmp:Rating="1">
   <dc:subject>
    <rdf:Bag/>
   </dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
		await writeFile(sidecarPath(image), kortform, 'utf8');
		await writeSidecar(image, { rating: 1, tags: [], beskrivelse: 'Ny beskrivelse' });
		const content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).not.toContain('Gammel kortform');
		expect(content.match(/<dc:description>/g)).toHaveLength(1);
		expect(content).toContain('Ny beskrivelse');
	});

	it('oppdaterer pick-attributten i en RapidRAW-sidecar uten å ødelegge strukturen', async () => {
		const image = await makeImage('rapidraw.jpg');
		const rapidrawXmp = `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Bilde Inject">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:Rating="0"
   xmp:MetadataDate="2026-12-19T21:30:49.909Z"
   xmlns:xmpDM="http://ns.adobe.com/xmp/1.0/DynamicMedia/"
   xmpDM:pick="1">
   <dc:subject>
    <rdf:Bag/>
   </dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
		await writeFile(sidecarPath(image), rapidrawXmp, 'utf8');
		await writeSidecar(image, { rating: -1, tags: ['julekort'] });
		const content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toMatch(/xmp:Rating="-1"/);
		expect(content).toMatch(/xmpDM:pick="-1"/);
		expect(content).toContain('xmp:MetadataDate="2026-12-19T21:30:49.909Z"');
		expect(content).toContain('<rdf:li>julekort</rdf:li>');
	});

	it('leser rating og tags igjen (roundtrip vår egen mal)', async () => {
		const image = await makeImage('b.jpg');
		await writeSidecar(image, { rating: 4, tags: ['familie', 'høsttur'] });
		expect(await readSidecar(image)).toMatchObject({ rating: 4, tags: ['familie', 'høsttur'], flag: false });
	});

	it('oppdaterer rating/tags i en Lightroom-aktig sidecar uten å ødelegge resten', async () => {
		const image = await makeImage('c.raf');
		const lrStyle = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:Rating="2"
   crs:Exposure2012="+0.35">
   <dc:subject>
    <rdf:Bag>
     <rdf:li>gammel</rdf:li>
    </rdf:Bag>
   </dc:subject>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>
`;
		await writeFile(sidecarPath(image), lrStyle, 'utf8');
		await writeSidecar(image, { rating: 5, tags: ['utvalgt'] });

		const meta = await readSidecar(image);
		expect(meta).toMatchObject({ rating: 5, tags: ['utvalgt'] });
		const content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toContain('crs:Exposure2012="+0.35"');
		expect(content).not.toContain('gammel');
	});

	it('håndterer æøå og XML-spesialtegn i tags', async () => {
		const image = await makeImage('d.jpg');
		const tags = ['brønn & båt', 'årstid <vinter>', 'Olsen "hytte"'];
		await writeSidecar(image, { rating: 3, tags });
		expect(await readSidecar(image)).toMatchObject({ rating: 3, tags });
	});

	it('støtter element-form av xmp:Rating', async () => {
		const image = await makeImage('e.jpg');
		const elementForm = sidecarTemplate({ rating: 0, tags: [] }, new Date('2026-01-01T00:00:00Z'))
			.replace('xmp:Rating="0"', '')
			.replace(/xmp:MetadataDate/, 'xmp:MetadataDate');
		await writeFile(sidecarPath(image), elementForm.replace('<dc:subject>', '<xmp:Rating>2</xmp:Rating><dc:subject>'), 'utf8');
		expect(await readSidecar(image)).toMatchObject({ rating: 2, tags: [] });
		await writeSidecar(image, { rating: 1, tags: [] });
		expect(await readSidecar(image)).toMatchObject({ rating: 1, tags: [] });
	});

	it('nekter å skrive sidecar når bildefilen ikke finnes', async () => {
		await expect(writeSidecar(path.join(work, 'finnes-ikke.jpg'), { rating: 1, tags: [] })).rejects.toThrow(
			/Finner ikke bildefilen/
		);
	});

	it('avviser rating utenfor −1–5', () => {
		expect(() => sidecarTemplate({ rating: 6, tags: [] }, new Date())).toThrow(/avvis/);
		expect(() => sidecarTemplate({ rating: -2, tags: [] }, new Date())).toThrow(/avvis/);
		expect(() => sidecarTemplate({ rating: 2.5, tags: [] }, new Date())).toThrow(/avvis/);
	});

	it('avvis-flagget (-1) roundtrips og leses tilbake', async () => {
		const image = await makeImage('avvist.jpg');
		await writeSidecar(image, { rating: -1, tags: [] });
		expect(await readSidecar(image)).toMatchObject({ rating: -1, tags: [] });
		// Fjern avvis ved å sette rating igjen
		await writeSidecar(image, { rating: 3, tags: [] });
		expect(await readSidecar(image)).toMatchObject({ rating: 3, tags: [] });
	});

	it('readSidecar gir null når sidecar mangler', async () => {
		const image = await makeImage('f.jpg');
		expect(await readSidecar(image)).toBeNull();
	});
});
