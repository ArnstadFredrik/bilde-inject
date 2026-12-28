import { beforeEach, describe, expect, it } from 'vitest';
import { dbInstans } from './settings';
import { duplikatAntallPerProsjekt, duplikatFlaggForProsjekt, hentDuplikatGrupper } from './hash';

beforeEach(() => {
	dbInstans().exec('DELETE FROM bilde');
});

function frø(prosjekt: string, subfolder: string, fil: string, hash: string | null): void {
	dbInstans()
		.prepare(
			`INSERT INTO bilde (prosjekt, subfolder, fil, raw, mtime_ms, preview, rating, flag, tags, hash)
			 VALUES (?, ?, ?, 0, 0, NULL, 0, 0, '[]', ?)`
		)
		.run(prosjekt, subfolder, fil, hash);
}

describe('duplikatdeteksjon mot registeret', () => {
	it('flagger bilder i prosjektet som finnes også andre steder', () => {
		frø('2024/Sommer', 'bilde', 'a.jpg', 'hash1');
		frø('2025/Tur', 'bilde', 'b.jpg', 'hash1');
		frø('2024/Sommer', 'raw', 'u.RAF', 'hash2');

		const flagg = duplikatFlaggForProsjekt('2024/Sommer');
		expect(flagg.get('bilde/a.jpg')).toContain('2025/Tur');
		expect(flagg.has('raw/u.RAF')).toBe(false);
	});

	it('flagger også duplikat mellom filer i SAMME prosjekt', () => {
		frø('2024/Sommer', 'bilde', 'a.jpg', 'hash1');
		frø('2024/Sommer', 'bilde', 'kopi.jpg', 'hash1');

		const flagg = duplikatFlaggForProsjekt('2024/Sommer');
		expect(flagg.get('bilde/a.jpg')).toContain('kopi.jpg');
	});

	it('henter alle grupper med riktig sted-info', () => {
		frø('2024/Sommer', 'bilde', 'a.jpg', 'hash1');
		frø('2025/Tur', 'bilde', 'b.jpg', 'hash1');
		frø('2024/Sommer', 'raw', 'u.RAF', 'hash2');

		const grupper = hentDuplikatGrupper();
		expect(grupper).toHaveLength(1);
		expect(grupper[0].hash).toBe('hash1');
		expect(grupper[0].bilder.map((b) => b.prosjekt).sort()).toEqual(['2024/Sommer', '2025/Tur']);
		expect(grupper[0].bilder[0].previewUrl).toBeNull(); // ingen preview i frøet
	});

	it('bilder uten hash aldri grupperes', () => {
		frø('2024/Sommer', 'bilde', 'a.jpg', null);
		frø('2025/Tur', 'bilde', 'b.jpg', null);

		expect(hentDuplikatGrupper()).toHaveLength(0);
		expect(duplikatFlaggForProsjekt('2024/Sommer').size).toBe(0);
	});

	it('duplikatantall per prosjekt (én spørring, alle prosjekter)', () => {
		frø('2024/Sommer', 'bilde', 'a.jpg', 'hash1');
		frø('2024/Sommer', 'bilde', 'a2.jpg', 'hash1'); // samme prosjekt × 2
		frø('2025/Tur', 'bilde', 'b.jpg', 'hash1');
		frø('2026/Vinter', 'bilde', 'c.jpg', 'hash2');

		const antall = duplikatAntallPerProsjekt();
		expect(antall.get('2024/Sommer')).toBe(2);
		expect(antall.get('2025/Tur')).toBe(1);
		expect(antall.has('2026/Vinter')).toBe(false);
	});
});