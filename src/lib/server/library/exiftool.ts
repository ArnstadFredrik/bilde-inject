import { spawn } from 'node:child_process';

function binary(): string {
	return process.env.EXIFTOOL_PATH || 'exiftool';
}

export function exiftool(args: string[]): Promise<{ stdout: Buffer; stderr: string }> {
	return new Promise((resolve, reject) => {
		const proc = spawn(binary(), args);
		const out: Buffer[] = [];
		let err = '';
		let settled = false;
		proc.stdout.on('data', (chunk) => out.push(chunk));
		proc.stderr.on('data', (chunk) => {
			err += chunk;
		});
		proc.on('error', (e) => {
			if (!settled) {
				settled = true;
				reject(e);
			}
		});
		proc.on('close', (code) => {
			if (settled) return;
			settled = true;
			if (code === 0) resolve({ stdout: Buffer.concat(out), stderr: err });
			else reject(new Error(`exiftool avsluttet med kode ${code}: ${err}`));
		});
		proc.stdin.end();
	});
}

const DATE_LINE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/;

/** Dato bildet ble tatt (EXIF DateTimeOriginal/CreateDate), eller null. */
export async function dateTaken(file: string): Promise<Date | null> {
	const { stdout } = await exiftool([
		'-s3',
		'-d',
		'%Y-%m-%d %H:%M:%S',
		'-DateTimeOriginal',
		'-CreateDate',
		file
	]);
	for (const line of stdout.toString('utf8').split('\n')) {
		const value = line.trim();
		if (DATE_LINE.test(value)) return new Date(`${value}Z`); // kameratid uten tidssone; bare årstallet brukes
	}
	return null;
}
