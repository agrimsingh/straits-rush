// Packs a baked set and its rigged bodies for the game: node tools/characters/it/parks/pack.mjs <set dir> <rigged dir> <out.pack.bin>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { writePack } from '../../../../scripts/assets/pack.mjs';

const [dir, rig, out] = process.argv.slice(2);
const files = [...['bodies.json', 'bodies.bin', 'topo.bin', 'bodies.webp'].map((name) => [dir, name]), ...['pedfit.json', 'pedfit.bin', 'pedfit.webp', 'mask.webp'].map((name) => [rig, name])];
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, writePack(files.map(([d, name]) => ({ name, data: readFileSync(join(d, name)) })), { mount: null, mode: 'whole' }));
console.log(out);
