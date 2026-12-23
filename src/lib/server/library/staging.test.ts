import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { hentStagedeFiler, lesStagetFil, ryddJobb, stageFil } from './staging';

async function jpegBytes(): Promise<Buffer> {
	return sharp({ create: { width: 32, height: 24, channels: 3, background: '#2c6e8f' } })
		.jpeg()
		.toBuffer();
}

/** Gyldig jobb-id etter validerId (8-64 tegn, alfanumerisk + bindestrek). */
function testId(): string {
	return `test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

describe('staging', () => {
	it('parallelle stage-kall for samme jobb deler én filliste (single-flight)', async () => {
		const id = testId();
		const data = await jpegBytes();
		try {
			const resultater = await Promise.all(
				['en.jpg', 'to.jpg', 'tre.jpg', 'fire.jpg'].map((navn) => stageFil(id, navn, data))
			);
			expect(resultater).toHaveLength(4);
			const stagede = hentStagedeFiler(id);
			expect(stagede.map((f) => f.name).sort()).toEqual(['en.jpg', 'fire.jpg', 'to.jpg', 'tre.jpg']);
		} finally {
			await ryddJobb(id);
		}
	});

	it('stagede filer er lesbare og klassifisert riktig', async () => {
		const id = testId();
		const jpg = await jpegBytes();
		try {
			const raf = Buffer.concat([Buffer.from('FUJIFILMCCD-RAW '), Buffer.alloc(64)]);
			await stageFil(id, 'bilde.jpg', jpg);
			const rawInfo = await stageFil(id, 'bilde.RAF', raf);
			expect(rawInfo.kind).toBe('raw');
			const stagede = hentStagedeFiler(id);
			expect(stagede).toHaveLength(2);
			const lest = await lesStagetFil(id, 'bilde.jpg');
			expect(lest.length).toBe(jpg.length);
		} finally {
			await ryddJobb(id);
		}
	});
});
