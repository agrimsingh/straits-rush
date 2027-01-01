// node scripts/headless.mjs tools/characters/it/dinefit/halls.ts SET_DIR
// Adds to the manifest where each seated diner of the hawker halls has their meal, read from the venues' own layouts.
import fs from 'node:fs';
import path from 'node:path';
import { rng, toWorld } from '../../../../src/world/landmarks/_kit/pure';
import { FLOOR, ORIGIN, ROT } from '../../../../src/world/landmarks/lau-pa-sat/plan';
import { ALL_TABLES, isRound, seatsOf, tablePose } from '../../../../src/world/landmarks/lau-pa-sat/seating';
import * as CC from '../../../../src/world/interiors/venues/chinatown-complex/layout';
import * as CS from '../../../../src/world/interiors/venues/chinatown-complex/site';
import * as MX from '../../../../src/world/interiors/venues/maxwell/layout';
import { seating } from '../../../../src/world/interiors/venues/maxwell/plan';

const rot = (a: number, x: number, z: number): [number, number] => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
type Row = number[];

function maxwell(): Row[] {
  const { x: ox, z: oz, heading } = MX.SITE, W = (x: number, z: number) => { const [a, b] = rot(heading, x, z); return [ox + a, oz + b]; };
  const out: Row[] = [];
  MX.tables.forEach((t, i) => {
    for (const k of seating.get(t) ?? []) {
      const [sx, sz] = t.seats[k]!, f = (t.r - 0.2) / (t.r + 0.3);
      out.push([...W(sx, sz), ...W(t.x + (sx - t.x) * f, t.z + (sz - t.z) * f), 0.76, ...W(t.x, t.z), i]);
    }
  });
  return out;
}

function lauPaSat(): Row[] {
  const f = { origin: ORIGIN, rotationY: ROT }, out: Row[] = [];
  ALL_TABLES.forEach((t, i) => {
    // Replay the draws of fitout.ts to find each tray.
    const R = rng(100 + (2000 + i) * 7), [px, pz, a] = tablePose(t);
    const W = (x: number, z: number) => { const [u, v] = rot(a, x, z), w = toWorld(f, [px + u, FLOOR, pz + v]); return [w[0], w[2]]; };
    R();
    for (const s of seatsOf(t, i)) {
      R();
      if (!s.taken) continue;
      const x = s.sx * (t.long ? 1 : 0.33), z = s.sz * (t.long ? 0.3 : 0.33);
      R(); R(); R(); R(); R();
      const [cx, cz] = t.long ? [s.sx, 0] : [0, 0];
      out.push([...W(s.x, s.z), ...W(x, z), 0.805, ...W(cx, cz), i + (isRound(t) ? 0 : 1000)]);
    }
  });
  return out;
}

function complex(): Row[] {
  const W = (x: number, z: number) => [CS.wx(x, z), CS.wz(x, z)], out: Row[] = [];
  CC.tables.forEach((t, i) => {
    for (const k of t.diners) {
      const [sx, sz] = t.seats[k]!;
      const dx = t.round ? (sx - t.x) / 0.82 : t.along === 'x' ? 0 : Math.sign(sx - t.x), dz = t.round ? (sz - t.z) / 0.82 : t.along === 'x' ? Math.sign(sz - t.z) : 0;
      const mx = t.round ? t.x + dx * 0.33 : t.along === 'x' ? sx : t.x + dx * 0.2, mz = t.round ? t.z + dz * 0.33 : t.along === 'x' ? t.z + dz * 0.2 : sz;
      out.push([...W(sx, sz), ...W(mx, mz), 0.762, ...W(t.x, t.z), i]);
    }
  });
  return out;
}

export default async function run([dir]: string[]) {
  const file = path.join(dir!, 'diners.json'), M = JSON.parse(fs.readFileSync(file, 'utf8'));
  M.halls = ([['maxwell', 'hawker', maxwell()], ['lau-pa-sat', 'satay', lauPaSat()], ['chinatown-complex', 'hawker', complex()]] as [string, string, Row[]][]).map(([id, menu, rows]) => {
    const x = rows.reduce((s, r) => s + r[0]!, 0) / rows.length, z = rows.reduce((s, r) => s + r[1]!, 0) / rows.length;
    console.log(id, rows.length, 'places');
    return { id, menu, x: Math.round(x), z: Math.round(z), r: Math.ceil(Math.max(...rows.map((r) => Math.hypot(r[0]! - x, r[1]! - z)))) + 2, places: rows.flat().map((v) => Math.round(v * 100) / 100) };
  });
  fs.writeFileSync(file, JSON.stringify(M));
}
