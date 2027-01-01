// Dumps the city's massing and uncalibrated parameters for calib.py.
// npm run headless -- src/world/buildings/tools/calib/export.ts out/calib/city.json
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { loadBuildingIndex } from '../../api';
import { isCalib } from '../../core/calib';
import { collectOverrides } from '../../core/overrides';
import { planFor } from '../../core/resolve';
import { skylineLook } from '../../core/skyline-look';
import type { Params } from '../../core/types';
import { known as colonialKnown } from '../../kits/colonial/styles';
import { KITS, OVERRIDES } from '../../registry';

const ID = /\b[wr]\d{6,}\b/g;
const ROOT = 'src/world';

/** Building ids named in source files under `dir`. */
function named(dir: string, out = new Set<string>(), skip = /\.test\.ts$/) {
  for (const n of readdirSync(dir)) {
    const f = join(dir, n);
    if (statSync(f).isDirectory()) named(f, out, skip);
    else if (/\.(ts|json)$/.test(n) && !skip.test(f)) for (const m of readFileSync(f, 'utf8').match(ID) ?? []) out.add(m);
  }
  return out;
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const pick = (p: Params) => ({ kit: p.kit, style: p.style, floors: p.floors, floor: +p.floor.toFixed(2), gf: +p.gf.toFixed(2), bay: +p.bay.toFixed(2), win: p.win, sill: p.sill, pattern: p.pattern, group: p.group, mat: p.mat,
  wall: p.wall, trim: p.trim, frame: p.frame, glass: p.glass, accent: p.accent, base: p.base, arcade: p.arcade, lit: p.lit, warm: p.warm, interior: p.interior, roofH: p.roofH, roofline: p.roofline, roof: p.roof, x: p.x });

export default async function main([file = 'out/calib/city.json']: string[]) {
  const idx = await loadBuildingIndex();
  const list = [...idx.entries.values()].map((e) => e.src);
  const hand = collectOverrides(OVERRIDES.filter((f) => !isCalib(f)), list);
  const landmark = named(join(ROOT, 'landmarks')), hero = named(join(ROOT, 'buildings/hero/sites'));
  try { for (const b of JSON.parse(readFileSync('public/__cursor/assets/buildings/hero/index.json', 'utf8')).buildings) for (const id of b.replaces ?? []) hero.add(id); } catch { /* no published heroes */ }
  const authored = named(join(ROOT, 'buildings/kits'), new Set(), /\.test\.ts$|rooftops|storefronts/);
  const out = [];
  for (const s of list) {
    if (idx.overrides.has(s.id) && !hand.has(s.id)) idx.setOverride(s.id, null);
    const b0 = idx.resolved(s.id)!, b = skylineLook(b0, KITS)?.b ?? b0;
    const curated = b0.parts.some((q) => KITS[q.p.kit].curated?.(b0)) || (b0.p.kit === 'colonial' && !!colonialKnown(s));
    const skip = landmark.has(s.id) ? 'landmark' : hero.has(s.id) ? 'hero' : hand.has(s.id) ? 'fitted' : curated || authored.has(s.id) ? 'authored'
      : b0.hidden ? 'hidden' : s.construction || /canopy|station|construction/.test(s.typology ?? '') ? 'other' : undefined;
    const main = b0.parts[b0.main], plan = planFor(b0, main, KITS);
    out.push({
      id: s.id, c: s.c.map(r1), g: b.groundY, h: r1(b.h), area: Math.round(s.area), district: s.district, type: s.typology ?? s.type, use: s.use, name: s.name, addr: s.addr ?? ([s.num, s.street].filter(Boolean).join(' ') || undefined), site: s.site, era: s.era, shops: s.places?.slice(0, 6).map((q) => q.name), levels: s.levels, hSrc: s.hSrc,
      places: s.places?.length ?? 0, plan: plan ? { kind: typeof plan.kind === 'string' ? plan.kind : 'mixed', edges: typeof plan.edges === 'string' ? plan.edges : 'custom', recess: r1(plan.recess) } : null,
      skip, hand: hand.get(s.id), p: pick(b.p),
      parts: b.parts.map((q) => ({ id: q.id, y0: r1(q.base), y1: r1(q.top), area: Math.round(q.area), poly: q.poly.map((v) => v.map(r1)),
        ...(q.p.kit !== b.p.kit ? { p: pick(q.p) } : {}) })),
    });
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ kits: Object.fromEntries(Object.values(KITS).map((k) => [k.id, k.styles])), knobs: Object.fromEntries(Object.values(KITS).map((k) => [k.id, k.knobs ?? {}])), buildings: out }));
  const n: Record<string, number> = {};
  for (const o of out) n[o.skip ?? 'free'] = (n[o.skip ?? 'free'] ?? 0) + 1;
  console.log(`${out.length} buildings -> ${file}`, n);
}
