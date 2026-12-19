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

	it('leser rating og tags igjen (roundtrip vår egen mal)', async () => {
		const image = await makeImage('b.jpg');
		await writeSidecar(image, { rating: 4, tags: ['familie', 'høsttur'] });
		expect(await readSidecar(image)).toEqual({ rating: 4, tags: ['familie', 'høsttur'] });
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
		expect(meta).toEqual({ rating: 5, tags: ['utvalgt'] });
		const content = await import('node:fs/promises').then((fs) => fs.readFile(sidecarPath(image), 'utf8'));
		expect(content).toContain('crs:Exposure2012="+0.35"');
		expect(content).not.toContain('gammel');
	});

	it('håndterer æøå og XML-spesialtegn i tags', async () => {
		const image = await makeImage('d.jpg');
		const tags = ['brønn & båt', 'årstid <vinter>', 'Olsen "hytte"'];
		await writeSidecar(image, { rating: 3, tags });
		expect(await readSidecar(image)).toEqual({ rating: 3, tags });
	});

	it('støtter element-form av xmp:Rating', async () => {
		const image = await makeImage('e.jpg');
		const elementForm = sidecarTemplate({ rating: 0, tags: [] }, new Date('2026-01-01T00:00:00Z'))
			.replace('xmp:Rating="0"', '')
			.replace(/xmp:MetadataDate/, 'xmp:MetadataDate');
		await writeFile(sidecarPath(image), elementForm.replace('<dc:subject>', '<xmp:Rating>2</xmp:Rating><dc:subject>'), 'utf8');
		expect(await readSidecar(image)).toEqual({ rating: 2, tags: [] });
		await writeSidecar(image, { rating: 1, tags: [] });
		expect(await readSidecar(image)).toEqual({ rating: 1, tags: [] });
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
		expect(await readSidecar(image)).toEqual({ rating: -1, tags: [] });
		// Fjern avvis ved å sette rating igjen
		await writeSidecar(image, { rating: 3, tags: [] });
		expect(await readSidecar(image)).toEqual({ rating: 3, tags: [] });
	});

	it('readSidecar gir null når sidecar mangler', async () => {
		const image = await makeImage('f.jpg');
		expect(await readSidecar(image)).toBeNull();
	});
});
