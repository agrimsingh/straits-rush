// Packs a baked set for the game: node tools/characters/it/dinefit/pack.mjs <set dir> <out.pack.bin>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writePack } from '../../../../scripts/assets/pack.mjs';

const [dir, out] = process.argv.slice(2);
mkdirSync(dirname(out), { recursive: true });
const files = ['diners.json', 'diners.bin', 'diners.webp'].map((name) => ({ name, data: readFileSync(join(dir, name)) }));
files.push({ name: 'README.md', data: readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'README.md')) });
writeFileSync(out, writePack(files, { mount: null, mode: 'whole' }));
console.log(out);
