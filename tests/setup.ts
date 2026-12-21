import { existsSync } from 'node:fs';
import path from 'node:path';

// Utviklermaskin uten exiftool på PATH kan legge en frittstående kopi i
// tools/exiftool/ (gitignored) — ellers er 'exiftool' fra PATH (Docker,
// Homebrew o.l.) greit.
const standalone = path.resolve('tools/exiftool/exiftool');
if (!process.env.EXIFTOOL_PATH && existsSync(standalone)) {
	process.env.EXIFTOOL_PATH = standalone;
}
