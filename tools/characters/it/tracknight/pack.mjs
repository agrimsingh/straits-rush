// Packs <folder>/street and <folder>/garden for the game: node tools/characters/it/tracknight/pack.mjs <folder> <out.pack.bin>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePack } from '../../../../scripts/assets/pack.mjs';

const WEIGHT = { cheer: 0.35, fist: 0.5, wave: 0.45, clap: 0.8, film: 0.9, watch: 1.4 };
/** Distinctive people appear less often. */
const ODD = { street06: 0.5, street15: 0.5, street10: 0.5, garden13: 0.4, garden21: 0.35, garden09: 0.7 };

const SETS = {
  street: {
    tracks: ['chinatown-sprint'],
    zones: [{ zone: 'office', s: [0, 380] }, { zone: 'shophouse', s: [380, 1150] }, { zone: 'office', s: [1500, 9999] }],
    place: {
      sky: [0.2, 0.25, 0.35], ground: [0.07, 0.06, 0.05], lamp: 1.7, knee: 2.6, chroma: 0.9, spill: [0.12, 0.1, 0.08], glow: 0,
      rim: 1, fall: 0.55, gain: 1, saturation: 0.9, contrast: 1.05, extra: 0.6, phones: 0.25, sticks: 0.05, shine: 1, torch: 0.4, lively: 0.85,
    },
  },
  garden: {
    tracks: ['supertree-loop'],
    place: {
      sky: [0.09, 0.11, 0.19], ground: [0.04, 0.035, 0.03], lamp: 1, knee: 2, chroma: 0.9, spill: [0.13, 0.115, 0.1], glow: 1.2,
      rim: 1.2, fall: 0.55, gain: 0.95, saturation: 0.9, contrast: 1.05, extra: 1.2, phones: 0.3, sticks: 0.07, shine: 1, torch: 0.5, lively: 0.85,
    },
  },
};

const [dir, out] = process.argv.slice(2);
const files = [], sets = [];
for (const [name, S] of Object.entries(SETS)) {
  const M = JSON.parse(readFileSync(join(dir, name, 'volume.json'), 'utf8'));
  for (const p of M.people) p.weight = (WEIGHT[p.calm] ?? 1) * (ODD[p.id] ?? 1);
  files.push({ name: `${name}/volume.json`, data: Buffer.from(JSON.stringify(M)) });
  for (const f of ['volume.bin', 'volume.webp']) files.push({ name: `${name}/${f}`, data: readFileSync(join(dir, name, f)) });
  sets.push({ fit: `${name}/volume.json`, ...S });
}
files.unshift({ name: 'lap.json', data: Buffer.from(JSON.stringify({ v: 1, name: 'tracknight', sets })) });
writeFileSync(out, writePack(files, { mount: null, mode: 'whole' }));
console.log(out);
