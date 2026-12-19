import { existsSync } from 'node:fs';

// Lokal utviklermaskin uten exiftool på PATH (f.eks. Hermes-containeren) bruker
// en frittstående kopi; ellers er 'exiftool' fra PATH (Docker, macOS brew) greit.
const standalone = '/opt/data/tools/exiftool/exiftool';
if (!process.env.EXIFTOOL_PATH && existsSync(standalone)) {
	process.env.EXIFTOOL_PATH = standalone;
}
