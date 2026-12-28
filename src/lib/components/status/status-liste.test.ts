// @vitest-environment jsdom
import { render, screen } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import { StatusListe } from '@arnstadfredrik/bilde-ui';

describe('StatusListe', () => {
	it('viser filnavn med status-tekst og detalj', () => {
		render(StatusListe, {
			props: {
				filer: ['a.RAF', 'b.JPG'],
				fremdrift: {
					'a.RAF': { status: 'ferdig' },
					'b.JPG': { status: 'leser', detalj: 'RAW' }
				},
				busy: true
			}
		});
		expect(screen.getByText('a.RAF')).toBeTruthy();
		expect(screen.getByText('b.JPG')).toBeTruthy();
		expect(screen.getByText('Ferdig')).toBeTruthy();
		expect(screen.getByText('Leser EXIF — RAW')).toBeTruthy();
	});

	it('markerer rader med data-status for styling', () => {
		render(StatusListe, {
			props: {
				filer: ['ferdig.jpg', 'avvist.txt'],
				fremdrift: {
					'ferdig.jpg': { status: 'ferdig' },
					'avvist.txt': { status: 'hoppet-over', detalj: 'ikke et støttet bildeformat' }
				},
				busy: false
			}
		});
		const ferdig = screen.getByText('ferdig.jpg').closest('li');
		expect(ferdig?.getAttribute('data-status')).toBe('ferdig');
		const hoppet = screen.getByText('avvist.txt').closest('li');
		expect(hoppet?.getAttribute('data-status')).toBe('hoppet-over');
		expect(screen.getByText(/ikke et støttet bildeformat/)).toBeTruthy();
	});

	it('ferdig opplastet fil viser Lastet opp-rad med staget-status', () => {
		render(StatusListe, {
			props: {
				filer: ['a.RAF', 'b.jpg'],
				fremdrift: {
					'a.RAF': { status: 'staget', detalj: '2024' },
					'b.jpg': { status: 'kø' }
				},
				busy: true
			}
		});
		expect(screen.getByText('Lastet opp — 2024')).toBeTruthy();
		const rad = screen.getByText('Lastet opp — 2024').closest('li');
		expect(rad?.getAttribute('data-status')).toBe('staget');
		expect(rad?.textContent).toContain('a.RAF');
		// Filen som ennå ikke er lastet opp viser fortsatt Venter-kø.
		expect(screen.getByText('b.jpg').closest('li')?.getAttribute('data-status')).toBe('kø');
	});

	it('uratede filer i kjørende jobb viser Venter-rad uten detalj', () => {
		render(StatusListe, {
			props: { filer: ['x.jpg'], fremdrift: { 'x.jpg': { status: 'kø' } }, busy: true }
		});
		expect(screen.getByText('x.jpg')).toBeTruthy();
		expect(screen.queryByText('Venter')).toBeNull();
	});

	it('fil som lastes opp viser Laster opp-rad', () => {
		render(StatusListe, {
			props: {
				filer: ['stor.RAF', 'liten.jpg'],
				fremdrift: { 'stor.RAF': { status: 'opplaster' }, 'liten.jpg': { status: 'kø' } },
				busy: true
			}
		});
		expect(screen.getByText('Laster opp')).toBeTruthy();
		const rad = screen.getByText('stor.RAF').closest('li');
		expect(rad?.getAttribute('data-status')).toBe('opplaster');
	});
});
