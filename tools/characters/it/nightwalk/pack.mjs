// Packs a baked set for the game: node tools/characters/it/nightwalk/pack.mjs <set dir> <out.pack.bin>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { writePack } from '../../../../scripts/assets/pack.mjs';

const [dir, out] = process.argv.slice(2);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, writePack(['bodies.json', 'bodies.bin', 'topo.bin', 'bodies.webp'].map((name) => ({ name, data: readFileSync(join(dir, name)) })), { mount: null, mode: 'whole' }));
console.log(out);
