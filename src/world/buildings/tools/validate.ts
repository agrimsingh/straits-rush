// Validate an override file: npm run headless -- src/world/buildings/tools/validate.ts file.json
import { readFileSync } from 'node:fs';
import { loadBuildingIndex } from '../api';
import { buildErrors, buildTile } from '../core/build';
import { BASE_PARAMS } from '../core/classify';
import { GLOW_MODES, INTERIORS, KIT_IDS, PATTERNS, ROOFLINES } from '../core/types';
import type { Override, OverrideFile } from '../core/types';
import { KITS, REGISTRY } from '../registry';

const ENUMS: Record<string, readonly string[]> = {
  kit: KIT_IDS, pattern: PATTERNS, roofline: ROOFLINES, glowMode: GLOW_MODES, interior: INTERIORS,
  mat: ['glass', 'concrete', 'plaster', 'stone', 'granite', 'brick', 'tile', 'metal', 'timber'],
  roofMat: ['membrane', 'clay', 'slate', 'metal', 'gravel', 'green', 'glass'],
  top: ['auto', 'none', 'plant', 'tanks', 'garden', 'pool', 'helipad', 'solar'],
  base: ['auto', 'shops', 'lobby', 'arcade', 'void', 'plain', 'blank'],
};
const EXTRA = ['at', 'conf', 'hide', 'h', 'addH', 'y0', 'front', 'shops', 'mass', 'parts'];

export default async function main([file]: string[]) {
  const f: OverrideFile = JSON.parse(readFileSync(file, 'utf8')), idx = await loadBuildingIndex();
  const errs: string[] = []; let n = 0;
  const check = (id: string, o: any, kit: keyof typeof KITS) => {
    for (const k in o) {
      const v = o[k], d = (BASE_PARAMS as any)[k], E = (m: string) => errs.push(`${id}.${k}: ${m}`);
      if (d === undefined && !EXTRA.includes(k)) { E('unknown key'); continue; }
      if (ENUMS[k] && !ENUMS[k].includes(v)) E(`bad value ${v}`);
      else if (typeof d === 'number' && !Number.isFinite(v)) E('not a number');
      else if (Array.isArray(d) && !(Array.isArray(v) && v.length === 2 && v.every(Number.isFinite))) E('expected [a,b]');
      else if (typeof d === 'string' && d.startsWith('#') && !/^#[0-9a-f]{6}$/i.test(v)) E(`bad colour ${v}`);
    }
    const K = KITS[(o.kit ?? kit) as keyof typeof KITS];
    if (o.style && K && !K.styles.includes(o.style) && !(K.styles.length === 1 && K.styles[0] === 'default')) errs.push(`${id}.style: '${o.style}' not in ${K.id} [${K.styles}]`);
  };
  for (const [id, o] of Object.entries<Override>(f.buildings)) {
    n++;
    if (!idx.entries.has(id)) { errs.push(`${id}: unknown building`); continue; }
    idx.setOverride(id, o);
    const b = idx.resolved(id)!;
    check(id, o, b.p.kit);
    for (const [pid, po] of Object.entries(o.parts ?? {})) { const p = b.parts.find((q) => q.id === pid); if (!p) errs.push(`${id}: unknown part ${pid}`); else check(`${id}/${pid}`, po, p.p.kit); }
    for (const lod of [0, 1, 2] as const) { const d = buildTile([{ b, layout: idx.layout(id)! }], lod, 0, 0, REGISTRY); if (!d.pos.every(Number.isFinite)) errs.push(`${id}: NaN geometry at lod ${lod}`); }
  }
  for (const e of buildErrors) errs.push(`${e.id}: ${e.error.split('\n')[0]}`);
  console.log(`${n} overrides, ${errs.length} problems`); for (const e of errs) console.log(e);
  if (errs.length) process.exitCode = 1;
}
