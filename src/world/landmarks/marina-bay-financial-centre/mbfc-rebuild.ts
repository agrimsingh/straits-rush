// Rebuilt shell of the three towers above the existing ground floors, shown by day.
// From dusk on the towers of towers.ts show instead, with their own night light.
import { findUber, MeshBuilder, offsetRing, surface, type Surface, type Vec2, type Vec3 } from '../_kit/kit';
import { M } from './facade';
import { F1, F2, F3, T1, T2, T3, type Roof } from './layout';
import { LOBBY } from './lobby';
import { frontage } from './mbfc-front-fit-geo';
import { G1, G2, G3, R1, R2, R3 } from './mbfc-rebuild-plan';
import { crownScreen, RB_DAY, RB_DUSK, STYLE, terraceGlass, trim, wall } from './mbfc-rebuild-skin';
import { along, bar, ccw, gable, hAt, mix2, rail, roofCap, sides, slice, wallSide, type Height, type Side } from './shape';
import { shared } from './towers';

const west = (d: Side) => d.n[0] < -0.7, east = (d: Side) => d.n[0] > 0.7, north = (d: Side) => d.n[1] < -0.7, south = (d: Side) => d.n[1] > 0.7;
// ---- skins ----
const S1 = wall({ grid: G1, style: STYLE.t1, seed: 11, plant: [R1.plant], reach: 10 });
const S1w = wall({ grid: G1, style: STYLE.t1w, seed: 11, plant: [R1.plant], reach: 10 });
const S1a = wall({ grid: G1, style: STYLE.t1a, seed: 12, roofLouvre: 2.2 });
const S2 = wall({ grid: G2, style: STYLE.t2, seed: 21, plant: [R2.plant], reach: 18, crown: R2.crown });
const S2a = wall({ grid: G2, style: STYLE.t2a, seed: 22, roofLouvre: 1.4 });
const S3a = wall({ grid: G3, style: STYLE.t3a, seed: 31, plant: R3.plant, reach: 22, crown: R3.crown, sign: 225.5 });
const S3b = wall({ grid: G3, style: STYLE.t3b, seed: 32, plant: R3.plant, reach: 22, crown: R3.crown, sign: 220 });
const S3i = wall({ grid: G3, style: STYLE.t3i, seed: 33 });
const S3r = wall({ grid: G3, style: STYLE.t3r, seed: 34 });

const blade = trim(0xc8d8e8, 0.4);
const coping = trim(0xa8b8c8, 0.35);
const railS = trim(0x8090a0, 0.2);
const column = trim(0xd8dcdc, 0.16);
const deckS = trim(0xa0a4a8, 0.3);
const soffitS = trim(0xa0a4a8, 0.12);
const beaconS = trim(0xa04030, 0.3);
const screen = crownScreen();
const lantern = terraceGlass();

// ---- geometry ----
type Skin = (face?: number) => Surface;
interface Face { skin: Skin; anchor?: Vec2 }

/** Wall quad carrying distance from its anchor corner and depth below the roofline. */
function shell(b: MeshBuilder, s: Surface, d: Side, o: { anchor?: Vec2; top?: [number, number]; out?: number } = {}) {
  const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], l = Math.hypot(dx, dz);
  if (l < 0.01) return;
  const ux = dx / l, uz = dz / l;
  const out = o.out ?? 0;
  const P = (p: Vec2, y: number): Vec3 => [p[0] + d.n[0] * out, y, p[1] + d.n[1] * out];
  const A = P(d.a, d.y0a), B = P(d.b, d.y0b), C = P(d.b1, d.y1b), D = P(d.a1, d.y1a);
  const e1 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], e2 = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
  let n: Vec3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const nl = Math.hypot(...n);
  if (nl < 1e-6) return;
  n = [n[0] / nl, n[1] / nl, n[2] / nl];
  const U = (p: Vec3) => p[0] * ux + p[2] * uz;
  const fromB = o.anchor ? Math.hypot(o.anchor[0] - d.b[0], o.anchor[1] - d.b[1]) < Math.hypot(o.anchor[0] - d.a[0], o.anchor[1] - d.a[1]) : false;
  const u0 = o.anchor ? o.anchor[0] * ux + o.anchor[1] * uz : U(A);
  const sg = fromB ? -1 : 1;
  const [ta, tb] = o.top ?? [d.y1a, d.y1b];
  b.begin(s);
  const v = (p: Vec3, top: number) => {
    let i = 0;
    b.shade({ glow: (U(p) - u0) * sg, phase: top - p[1] }, () => { i = b.vert(p[0], p[1], p[2], n[0], n[1], n[2], U(p), p[1]); });
    return i;
  };
  const i = v(A, ta), j = v(B, tb), k = v(C, tb), m = v(D, ta);
  b.tri(i, j, k); b.tri(i, k, m);
}

function mass(b: MeshBuilder, lo: readonly Vec2[], hi: readonly Vec2[], y0: Height, y1: Height, pick: (d: Side) => Face | null, roof = true) {
  for (const d of sides(lo, hi, y0, y1)) {
    const fc = pick(d);
    if (!fc) continue;
    shell(b, fc.skin(d.i), d, fc);
  }
  if (roof) roofCap(b, b.lod === 2 ? M.roof : deckS, hi, y1);
}

/** Ground floor of the farthest LOD, where the other shell runs its walls to the ground. Nearer LODs share theirs. */
function ground(b: MeshBuilder, lo: readonly Vec2[], hi: readonly Vec2[], top: Height, keep: (d: Side) => boolean = () => true) {
  if (b.lod < 2) return;
  for (const d of sides(lo, hi, -3, top)) if (keep(d)) wallSide(b, M.lobby, slice(d, -3, LOBBY));
}

function rim(b: MeshBuilder, ring: readonly Vec2[], h: Height, w = 0.4) {
  if (b.lod === 2) return;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length];
    b.beam(coping, [p[0], hAt(h, p), p[1]], [q[0], hAt(h, q), q[1]], w, w);
  }
}
function edge(b: MeshBuilder, a: Vec2, c: Vec2, y0: number, top: Roof, w = 0.4) {
  if (b.lod < 2) b.beam(blade, [a[0], y0, a[1]], [c[0], top(c[0], c[1]), c[1]], w, w);
}
function beacon(b: MeshBuilder, p: Vec2, roof: Roof) {
  if (b.lod < 2) b.block(beaconS, p[0], roof(p[0], p[1]), p[1], 0.8, 0.8, 0.8);
}

/** Hollow parapet with a recessed deck. */
function parapet(b: MeshBuilder, plan: readonly Vec2[], roof: Roof, drop = 3) {
  const lo = Math.min(...plan.map((p) => roof(p[0], p[1]))) - drop;
  if (b.lod === 2) { roofCap(b, M.roof, plan, roof); return lo; }
  const ins = offsetRing(plan, -0.6), outer = ccw(plan);
  for (const d of sides(ins, ins, lo, roof)) wallSide(b, M.plant, { ...d, a: d.b, b: d.a, a1: d.b1, b1: d.a1, y0a: d.y0b, y0b: d.y0a, y1a: d.y1b, y1b: d.y1a, n: [-d.n[0], -d.n[1]] });
  for (let i = 0; i < ins.length; i++) {
    const j = (i + 1) % ins.length, P = (p: Vec2): Vec3 => [p[0], hAt(roof, p), p[1]];
    b.quad(coping, P(outer[i]), P(outer[j]), P(ins[j]), P(ins[i]));
  }
  roofCap(b, M.roof, ins, lo);
  return lo;
}

// ---------------- Tower 1 ----------------
function tower1(b: MeshBuilder) {
  const { core, roof, deck, soffit, terrace, terraceBack } = R1;
  ground(b, core, core, deck);
  const pick = (d: Side): Face => ({ skin: west(d) ? S1w : S1, anchor: [0, 4.5] });
  mass(b, core, core, LOBBY, deck, pick, false);
  roofCap(b, deckS, core, deck);
  if (b.lod < 2) {
    for (const d of sides(terraceBack, terraceBack, deck, soffit)) {
      const m = mix2(d.a, d.b, 0.5);
      if ([m[1] - 8.5, m[0] - 38.5, m[0] - 9, m[1] - 31].some((v) => Math.abs(v) < 0.01)) shell(b, lantern, d);
    }
    roofCap(b, soffitS, terrace, soffit, true);
  }
  for (const d of sides(core, core, deck, roof)) {
    const open = north(d) || east(d), s = along(d), fc = pick(d);
    const u0 = open && !north(d) ? d.len - 26.5 : 0, u1 = north(d) ? 33.5 : d.len;
    const topAt = (u: number) => s.top(u);
    const low = (a: number, c: number) => {
      if (c - a > 0.1) shell(b, fc.skin(d.i), slice(d, deck, soffit, a / d.len, c / d.len), { anchor: fc.anchor, top: [topAt(a) + 50, topAt(c) + 50] });
    };
    if (!open) low(0, d.len);
    else {
      low(0, u0); low(u1, d.len);
      const nb = Math.round((u1 - u0) / 8.4);
      if (b.lod === 2) shell(b, lantern, slice(d, deck, soffit, u0 / d.len, u1 / d.len));
      else {
        rail(b, column, d, u0, u1, soffit - 0.7, 0.7, -0.8, 0.05);
        rail(b, railS, d, u0, u1, deck + 1.05, 0.08, -0.1, 0);
      }
      for (let i = 0; i <= nb; i++) {
        const u = Math.min(d.len - 0.4, Math.max(0.4, u0 + ((u1 - u0) * i) / nb));
        if (b.lod === 2) b.quad(column, s.at(u - 0.45, deck, 0.1), s.at(u + 0.45, deck, 0.1), s.at(u + 0.45, soffit, 0.1), s.at(u - 0.45, soffit, 0.1));
        else bar(b, column, d, u, deck, soffit - 0.7, 0.9, -1.0, -0.05, true);
      }
    }
    const g = gable(d, soffit, 0, d.len);
    // Just proud of the other shell's crown glass, which stays in place.
    if (g) shell(b, screen, g, { out: b.lod < 2 ? 0.25 : 0 });
  }
  roofCap(b, deckS, core, roof);
  rim(b, core, roof, 0.4);
  beacon(b, [0.6, 5], roof);

  const inner = (d: Side) => (Math.abs(d.a[0] - 42.3) < 0.01 && Math.abs(d.b[0] - 42.3) < 0.01) || (Math.abs(d.a[1] - 4.7) < 0.01 && Math.abs(d.b[1] - 4.7) < 0.01);
  ground(b, T1.annex(0), T1.annex(1), T1.annexRoof, (d) => !inner(d));
  mass(b, R1.annex0, R1.annex1, LOBBY, R1.annexRoof, (d) => (inner(d) ? null : { skin: S1a }));
  rim(b, R1.annex1, R1.annexRoof, 0.35);
  edge(b, R1.annex0[0], R1.annex1[0], LOBBY, R1.annexRoof, 0.35);
  edge(b, R1.annex0[2], R1.annex1[2], LOBBY, R1.annexRoof, 0.35);
}

// ---------------- Tower 2 ----------------
function tower2(b: MeshBuilder) {
  const { core, roof } = R2;
  ground(b, core, core, T2.roof);
  mass(b, core, core, LOBBY, roof, () => ({ skin: S2, anchor: [52.8, 3.4] }), false);
  const y = parapet(b, core, roof);
  beacon(b, [52.2, 4], roof);
  if (b.lod < 2) {
    b.block(M.plant, 20, y, 20, 18, 4, 12, { top: M.unit });
    b.block(M.plant, 38, y, 22, 10, 4.5, 10, { top: M.unit });
    b.beam(coping, [44, y, 18], [44, roof(44, 18) + 9, 18], 0.9);
    b.beam(coping, [36, roof(44, 18) + 8.5, 18], [56, roof(44, 18) + 8.5, 18], 0.6);
  }
  const inside = (p: Vec2) => p[0] > 0.1 && p[1] > 0.1;
  const outU = (d: Side) => !(inside(d.a) && inside(d.b));
  const outL = (d: Side) => west(d) || south(d) || east(d) || (north(d) && d.b[0] < -5);
  ground(b, T2.upper(0), T2.upper(1), T2.upperRoof, outU);
  ground(b, T2.lower(0), T2.lower(1), T2.lowerRoof, outL);
  mass(b, R2.upper0, R2.upper1, LOBBY, R2.upperRoof, (d) => (outU(d) ? { skin: S2a } : null));
  mass(b, R2.lower0, R2.lower1, LOBBY, R2.lowerRoof, (d) => (outL(d) ? { skin: S2a } : null));
  rim(b, R2.upper1, R2.upperRoof, 0.35); rim(b, R2.lower1, R2.lowerRoof, 0.35);
  edge(b, R2.upper0[1], R2.upper1[1], LOBBY, R2.upperRoof, 0.35);
  edge(b, R2.lower0[0], R2.lower1[0], LOBBY, R2.lowerRoof, 0.35);
  edge(b, R2.lower0[7], R2.lower1[7], LOBBY, R2.lowerRoof, 0.35);
}

// ---------------- Tower 3 ----------------
function tower3(b: MeshBuilder) {
  const S = R3.size;
  ground(b, T3.wingA(0), T3.wingA(1), T3.roofA);
  ground(b, T3.wingB(0), T3.wingB(1), T3.roofB);
  ground(b, T3.infillNE, T3.infillNE, T3.launchY);
  ground(b, T3.infillSW, T3.infillSW, T3.infillSWRoof);

  const wing = (lo: Vec2[], hi: Vec2[], roof: Roof, sk: Skin, corner: Vec2, outer: (d: Side) => boolean) => {
    for (const d of sides(lo, hi, LOBBY, roof)) {
      if (outer(d)) shell(b, sk(d.i), d, { anchor: corner });
      else shell(b, S3r(d.i), d);
    }
    return parapet(b, hi, roof, 2.5);
  };
  const ya = wing(R3.a0, R3.a1, R3.roofA, S3a, [0, 0], (d) => north(d) || west(d));
  const yb = wing(R3.b0, R3.b1, R3.roofB, S3b, [S, S], (d) => south(d) || east(d));
  if (b.lod < 2) { b.block(M.plant, 18, ya, 20, 16, 4, 14, { top: M.unit }); b.block(M.plant, 50, yb, 40, 8, 3, 16, { top: M.unit }); }
  beacon(b, [0.6, 0.6], R3.roofA); beacon(b, [S - 0.6, S - 0.6], R3.roofB);

  const outerI = (d: Side) => Math.abs(d.n[0]) > 0.99 || Math.abs(d.n[1]) > 0.99;
  for (const d of sides(R3.ne, R3.ne, LOBBY, R3.deck)) if (outerI(d)) shell(b, S3i(d.i), d, { top: north(d) ? [300, 300] : undefined });
  roofCap(b, M.deck, R3.ne, R3.deck);
  mass(b, R3.neScreen, R3.neScreen, R3.deck, R3.roofA, (d) => ({ skin: north(d) ? S3i : S3r }));
  for (const d of sides(R3.sw, R3.sw, LOBBY, R3.swRoof)) if (outerI(d)) shell(b, S3i(d.i), d);
  roofCap(b, deckS, R3.sw, R3.swRoof);

  if (b.lod < 2) {
    edge(b, R3.a0[1], R3.a1[1], LOBBY, R3.roofA, 0.5); edge(b, R3.a0[7], R3.a1[7], LOBBY, R3.roofA, 0.5);
    edge(b, R3.b0[1], R3.b1[1], LOBBY, R3.roofB, 0.5); edge(b, R3.b0[5], R3.b1[5], LOBBY, R3.roofB, 0.5);
    for (let i = 0; i < 3; i++) {
      const c = mix2([47, 8], [55, 8], i / 2);
      for (const sg of [-1, 1]) {
        const p: Vec2 = [c[0] + 1.7, c[1]], q: Vec2 = [c[0] - 1.7, c[1] + sg * 3.1];
        roofCap(b, M.mark, [p, q, [q[0] - 1, q[1]], [p[0] - 1, p[1]]], R3.deck + 0.05);
      }
    }
  }
}

const tagged = new Map<string, Surface>();
/** The same surface, shown only by day or only from dusk on. */
function tag(s: Surface, when: number): Surface {
  if (s.material || !s.uber || s.uber !== findUber('mbfc-facade-3') || s.spec.params?.[7] === when) return s;
  const key = `${s.index}:${when}`;
  let r = tagged.get(key);
  if (!r) {
    const params = Array.from({ length: 8 }, (_, i) => s.spec.params?.[i] ?? 0);
    params[7] = when;
    // The seed is pinned so the surface keeps the variation it had.
    r = surface({ ...s.spec, seed: s.spec.seed ?? s.index * 7.31, params, uber: s.uber });
    tagged.set(key, r);
  }
  return r;
}

/**
 * Build the towers of towers.ts for dusk and night and the rebuilt shell for day. The first keeps its geometry,
 * bake and shadows; the second is a mesh of its own, outside both.
 */
export function dayAndNightTowers(b: MeshBuilder, night: () => void) {
  const prev = b.remap, base = (s: Surface) => (prev ? prev(s) : s);
  const dusk = (s: Surface) => tag(base(s), RB_DUSK);
  b.remap = dusk;
  shared.run = (fn) => { b.remap = prev; fn(); b.remap = dusk; };
  try { night(); } finally { shared.run = (fn) => fn(); b.remap = prev; }
  const d = new MeshBuilder(b.lod, 'mbfc-day', b.tier);
  d.remap = (s) => tag(base(s), RB_DAY);
  d.at(F1.x, 0, F1.z, F1.rot, () => tower1(d));
  d.at(F2.x, 0, F2.z, F2.rot, () => tower2(d));
  d.at(F3.x, 0, F3.z, F3.rot, () => tower3(d));
  frontage(d);
  for (const m of [...d.finish().children]) {
    m.name = 'lm-mbfc-day';
    m.castShadow = false;
    // A detail layer stays out of the bake and the shadow proxy and shares the baked program.
    m.userData.lmDetail = { light: 'inherit', shadow: false };
    b.add(m);
  }
}
