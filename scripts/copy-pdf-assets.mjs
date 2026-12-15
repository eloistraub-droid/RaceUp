import { copyFile, cp, mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const manifest = require.resolve('pdfjs-dist/package.json');
const source = dirname(manifest);
const { version } = JSON.parse(await readFile(manifest, 'utf8'));
const target = join('public', 'pdfjs', version);
await mkdir(target, { recursive: true });
await Promise.all([
  copyFile(join(source, 'build/pdf.worker.min.mjs'), join(target, 'pdf.worker.min.mjs')),
  ...['cmaps', 'iccs', 'standard_fonts', 'wasm'].map((directory) =>
    cp(join(source, directory), join(target, directory), { recursive: true })),
]);
