import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { jobbenKjorer, planlegg, registrerJobb, trengNyKjoring } from './jobbko';

const NAVN = 'test-jobb';

async function venter(ms: number): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Venter (poller) til betingelsen stemmer — robust mot treg maskinlast. */
async function ventPaa(betingelse: () => boolean, tidsavbruddMs = 2_000): Promise<void> {
	const frist = Date.now() + tidsavbruddMs;
	while (!betingelse() && Date.now() < frist) {
		await venter(10);
	}
}

describe('jobbko', () => {
	beforeEach(() => {
		// Registrer en tom jobb som overskrives per test.
		registrerJobb(NAVN, async () => undefined);
	});

	it('kjører jobben én gang for mange planlegginger (single-flight)', async () => {
		let kall = 0;
		registrerJobb(NAVN, async () => {
			kall += 1;
			await venter(30);
		});
		planlegg(NAVN);
		planlegg(NAVN);
		planlegg(NAVN);
		await venter(10);
		expect(kall).toBe(1);
		await venter(60);
		expect(kall).toBe(1); // ingen «trengNy» var satt under kjøringen
	});

	it('re-kjører én gang når jobben markert treng ny under kjøring', async () => {
		let kall = 0;
		registrerJobb(NAVN, async () => {
			kall += 1;
			await venter(20);
			// Marker ny behov mens første kjøring pågår (som en endring ville):
			if (kall === 1) planlegg(NAVN);
		});
		planlegg(NAVN);
		await ventPaa(() => kall >= 2);
		expect(kall).toBe(2);
		await ventPaa(() => !jobbenKjorer(NAVN) && !trengNyKjoring(NAVN));
		expect(jobbenKjorer(NAVN)).toBe(false);
		expect(trengNyKjoring(NAVN)).toBe(false);
	});

	it('de-Bouncer: planlegg med forsinkelse kjører kun siste behov', async () => {
		let kall = 0;
		registrerJobb(NAVN, async () => {
			kall += 1;
		});
		planlegg(NAVN, 20);
		planlegg(NAVN, 20);
		planlegg(NAVN, 20);
		expect(jobbenKjorer(NAVN)).toBe(true); // planlagt (timer) teller som pågående
		await venter(60);
		expect(kall).toBe(1);
	});

	it('kaster ved planlegging av uregistrert jobb', () => {
		expect(() => planlegg('finnes-ikke')).toThrow(/ikke registrert/);
	});
});
