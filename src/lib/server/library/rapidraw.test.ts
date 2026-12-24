import { describe, expect, it } from 'vitest';
import { oversettTilRapidrawSti, rensToken } from './rapidraw';

describe('rensToken', () => {
	it('fjerner anførselstegn, Bearer-prefiks og luft', () => {
		expect(rensToken('  abc123  ')).toBe('abc123');
		expect(rensToken('"abc123"')).toBe('abc123');
		expect(rensToken("'abc123'")).toBe('abc123');
		expect(rensToken('Bearer abc123')).toBe('abc123');
		expect(rensToken('Bearer abc123\n')).toBe('abc123');
		expect(rensToken('  "Bearer abc123"  ')).toBe('abc123');
		expect(rensToken('abc123')).toBe('abc123');
	});
});

describe('oversettTilRapidrawSti', () => {
	it('bytter bibliotekroten mot RapidRAWs stirområde', () => {
		process.env.LIBRARY_ROOT = '/library';
		expect(oversettTilRapidrawSti('/library/2024/Navn/bilde/x.jpg', {
			url: 'http://x:8780',
			token: 't',
			bibliotekSti: '/photos'
		})).toBe('/photos/2024/Navn/bilde/x.jpg');
		expect(oversettTilRapidrawSti('/library', {
			url: 'http://x:8780',
			token: 't',
			bibliotekSti: '/photos'
		})).toBe('/photos');
	});
});
