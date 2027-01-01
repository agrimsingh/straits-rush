// Stair cores, the mesh-clad escalator tower and the round services building.
import type { Vec2 } from '../../../core/types';
import { frameOn, LOCAL } from '../../api';
import type { HeroFrame, HeroSurface } from '../../api';
import type { Kit } from './kit';
import { art, C, lamp, lit, litBand, M, NIGHT, paint, vary } from './look';
import { batten, door, pipe, vent, wallPack } from './parts';
import { B0, B1, C0, C1, CORE, EDGE, G0, L1, DR, DTOP, DU, DV, E, F, MIDC, NE, NEDGE, NW, P, R0, rectR, ROOF, SE, sides, TOP, TTOP, TU0, TU1 } from './plan';

type Box4 = [number, number, number, number];

/** Pale band standing just proud of a core wall. */
function ledge(k: Kit, f: HeroFrame, h0: number, h1: number, m: HeroSurface = M.white) {
  k.use(m); k.rect(f, 0, h0, f.len, h1, 0.03);
  if (k.near) { k.use(M.white); k.box(f, 0, h0, 0, f.len, h1, 0.03, 60); }
}

/** Side of a core inside the decks, catching light from the fittings. */
function inside(k: Kit, f: HeroFrame, s0: number, s1: number) {
  if (!k.near) return;
  k.use(art('inner', 0.4 * NIGHT.deck, C.cool, { tint: '#444444', bounce: 0.1, ao: 0.7 }));
  k.rect(f, s0, G0, s1, C0, 0.01); k.rect(f, s0, L1, s1, C1, 0.01);
}

/** Plain clad stair core with a darker cap band. */
function core(k: Kit, b: Box4, top = CORE, bands: number[] = []) {
  const fs = sides(...b);
  fs.forEach((f, i) => {
    k.use(vary(M.core, [1, 0.98, 0.97, 0.99][i])); k.rect(f, 0, -0.5, f.len, top - 0.7);
    k.use(M.cap); k.rect(f, 0, top - 0.7, f.len, top);
    if (bands.includes(i) && !k.far) {
      // The slab lines carry on across the core as paler bands.
      ledge(k, f, B0, B1); ledge(k, f, R0, TOP, litBand(0.9));
    }
  });
  k.use(M.roof); k.cap(rectR(...b), top);
  return fs;
}

function cores(k: Kit) {
  const se = core(k, SE, 12.2, [0]);
  // A warm fitting on the face the approach sees.
  inside(k, se[1], EDGE + 0.3, se[1].len);
  wallPack(k, se[0], 4, TOP - 0.5);
  door(k, se[3], 3.2); vent(k, se[3], [1, 4.5, 2.2, 5.3]); pipe(k, se[3], 6.1, 0, 11.5);
  wallPack(k, se[3], 3.2, 2.7); k.light(k.p(se[3], 3.2, 2.6, 0.6), C.warm, 0.8, 6);

  // Middle core: its roof falls to the west and oversails the north side.
  const [u0, v0, u1, v1] = MIDC, hi = CORE, lo = CORE - 0.9;
  const fs = sides(u0, v0, u1, v1);
  k.use(M.core);
  k.rect(fs[0], 0, -0.5, fs[0].len, hi - 0.7); k.rect(fs[2], 0, -0.5, fs[2].len, lo - 0.7);
  k.shape(fs[1], [[0, -0.5], [fs[1].len, -0.5], [fs[1].len, lo - 0.7], [0, hi - 0.7]], 0);
  k.shape(fs[3], [[0, -0.5], [fs[3].len, -0.5], [fs[3].len, hi - 0.7], [0, lo - 0.7]], 0);
  k.use(M.cap);
  const e = 0.9, Q = (u: number, v: number, h: number) => k.p(E, u, h, -v);
  k.box(E, u0, hi - 0.7, -v0 - 0.1, u1 + e, hi, -v0, 1 | 8 | 32);
  k.quadT(Q(u1 + e, v0, hi - 0.7), Q(u1 + e, v1, lo - 0.7), Q(u1 + e, v1, lo), Q(u1 + e, v0, hi), [E.t[0], 0, E.t[1]]);
  k.quadT(Q(u0, v0, hi - 0.7), Q(u0, v1, lo - 0.7), Q(u0, v1, lo), Q(u0, v0, hi), [-E.t[0], 0, -E.t[1]]);
  k.quadT(Q(u0, v1, lo - 0.7), Q(u1 + e, v1, lo - 0.7), Q(u1 + e, v1, lo), Q(u0, v1, lo), [-E.n[0], 0, -E.n[1]]);
  k.quadT(Q(u1, v0, hi - 0.7), Q(u1 + e, v0, hi - 0.7), Q(u1 + e, v1, lo - 0.7), Q(u1, v1, lo - 0.7), [0, -1, 0]);
  k.use(M.roof); k.quadT(Q(u0, v0, hi), Q(u1 + e, v0, hi), Q(u1 + e, v1, lo), Q(u0, v1, lo), [0, 1, 0]);
  if (!k.far) {
    ledge(k, fs[0], B0, B1); ledge(k, fs[0], R0, TOP, litBand(0.8));
    inside(k, fs[1], EDGE - v0 + 0.3, fs[1].len); inside(k, fs[3], 0, fs[3].len - (EDGE - v0 + 0.3));
    k.use({ ...M.core, sculpt: 'corewall', glow: 0.4, glowColor: C.warm }); k.rect(fs[0], 0, 0, fs[0].len, B0, 0.01);
  }
  wallPack(k, fs[0], 4.5, TOP - 0.5);
  door(k, fs[0], 7.25, 1.5, 2.15); vent(k, fs[0], [8.2, 2.3, 8.8, 2.8]);
  wallPack(k, fs[0], 7.25, 2.75);
  k.light(k.p(fs[0], 7.25, 2.7, 0.8), C.warm, 0.7, 6);
  door(k, fs[1], 3, 1.2); pipe(k, fs[1], 1.0, ROOF, hi - 0.9, 0.12, 0.05);
  vent(k, fs[1], [2.4, 8.6, 3.8, 9.4]); wallPack(k, fs[1], 3, 2.7);
  if (k.near) {
    k.use(M.step); k.box(fs[0], 6.2, -0.3, 0, 8.3, 0.08, 1.2, 29);
  }

  const ne = core(k, NE, 11.6);
  if (!k.far) { k.use(art('logo', 0.35, '#c8d4ff', { bounce: 0.25 })); k.rect(ne[1], 1.6, 9.4, 4.8, 10.6, 0.02); }
  door(k, ne[0], 3); wallPack(k, ne[0], 3, 2.7); k.light(k.p(ne[0], 3, 2.6, 0.6), C.warm, 0.8, 6);
  const nw = core(k, NW, 11.8);
  vent(k, nw[2], [2, 1.5, 3.4, 2.4]); door(k, nw[2], 5);
}

/** Front of the tower, bowing out toward its north end. */
function front(n: number): [number, number][] {
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; pts.push([TU0 + (TU1 - TU0) * t, 1.5 - 2.1 * Math.sin((t * Math.PI) / 2) ** 0.8 - 0.5 * Math.sin(t * Math.PI)]); }
  return pts;
}

const ROWS = [0.3, 3.3, 6.3, 9.3, 12.0];

function screenRun(k: Kit, f: HeroFrame, rich: boolean, open = false) {
  if (k.far) { k.use({ mat: 'paint', tint: '#5e5a57', glow: 0.06, glowColor: C.neutral }); k.rect(f, 0, 0, f.len, 12); return; }
  if (!k.near || !rich) {
    const n = Math.max(1, Math.round(f.len / 6));
    k.use(art('meshfar', 0.16, C.neutral, { tint: '#4a4644' }));
    for (let i = 0; i < n; i++) for (const h of [0, 6]) k.rect(f, (i * f.len) / n, h, ((i + 1) * f.len) / n, h + 6);
    return;
  }
  const n = Math.max(1, Math.round(f.len / 1.5)), w = f.len / n;
  for (let i = 0; i < n; i++) {
    const a = i * w, b = a + w;
    for (let j = 0; j < 4; j++) {
      if (open && j < 2) continue;
      k.use(M.mesh); k.weave(f, a, ROWS[j], b, ROWS[j + 1], -0.06);
    }
    k.use(M.mull); k.box(f, a - 0.06, ROWS[open ? 2 : 0], -0.12, a + 0.06, 12, 0.06, 13);
  }
  k.use(M.mull);
  for (let j = open ? 2 : 0; j < 5; j++) k.box(f, 0, ROWS[j] - 0.05, -0.1, f.len, ROWS[j] + 0.05, 0.04, 49);
  if (!open) { k.use(M.cap); k.box(f, 0, -0.4, -0.3, f.len, ROWS[0], 0.05, 17); }
}

/** Sloping escalator between two points in a frame. */
function escalator(k: Kit, f: HeroFrame, s0: number, h0: number, s1: number, h1: number, d: number) {
  const w = 0.75, dir = Math.sign(s1 - s0);
  const strip = (o0: number, o1: number, z: number, t: number) => {
    const q = (s: number, h: number, dd: number) => k.p(f, s, h, dd);
    k.quadT(q(s0, h0 + o0, z), q(s1, h1 + o0, z), q(s1, h1 + o1, z), q(s0, h0 + o1, z), [f.n[0], 0, f.n[1]]);
    k.quadT(q(s0, h0 + o0, z - t), q(s1, h1 + o0, z - t), q(s1, h1 + o1, z - t), q(s0, h0 + o1, z - t), [-f.n[0], 0, -f.n[1]]);
    k.quadT(q(s0, h0 + o1, z), q(s1, h1 + o1, z), q(s1, h1 + o1, z - t), q(s0, h0 + o1, z - t), [0, 1, 0]);
  };
  k.use({ ...M.steel, tint: '#8a8d8f', rough: 0.5 }); strip(-0.8, 0.15, d + w, 2 * w);
  k.quadT(k.p(f, s0, h0 - 0.8, d + w), k.p(f, s1, h1 - 0.8, d + w), k.p(f, s1, h1 - 0.8, d - w), k.p(f, s0, h0 - 0.8, d - w), [0, -1, 0]);
  if (!k.near) return;
  k.use(M.dark); k.quadT(k.p(f, s0, h0 + 0.17, d + 0.5), k.p(f, s1, h1 + 0.17, d + 0.5), k.p(f, s1, h1 + 0.17, d - 0.5), k.p(f, s0, h0 + 0.17, d - 0.5), [0, 1, 0]);
  for (const z of [d + 0.62, d - 0.55]) {
    k.use(M.glass); strip(0.15, 1.05, z, 0.04);
    k.use(M.dark); strip(1.05, 1.13, z + 0.03, 0.1);
    k.use(lamp(C.neutral, 0.18)); strip(0.2, 0.23, z + (z > d ? -0.06 : 0.04), 0.02);
  }
  k.use(M.steel); k.box(f, Math.min(s0, s0 - dir * 1.6), h0 - 0.2, d - w, Math.max(s0, s0 - dir * 1.6), h0 + 0.03, d + w, 31);
}

function tower(k: Kit) {
  const fr = front(k.near ? 12 : k.far ? 3 : 6);
  const back: [number, number][] = [[TU1 - 0.6, 15.5], [TU0 + 4.4, 13]];
  const outline = [...fr, ...back];
  const R = outline.map(([u, v]) => P(u, v));
  for (let i = 0; i < R.length; i++) {
    const f = frameOn(R[i], R[(i + 1) % R.length]);
    const isFront = i < fr.length - 1, isNorth = i === fr.length - 1;
    if (isNorth && k.near) {
      // Opening where the outer escalator enters.
      screenRun(k, frameOn(R[i], P(TU1 - 0.6 * (3.4 / 16), 2.8)), true, true);
      screenRun(k, frameOn(P(TU1 - 0.6 * (3.4 / 16), 2.8), R[i + 1]), true);
    } else screenRun(k, f, isFront || i === R.length - 1);
    // Double fascia.
    k.use(M.fascia); k.box(f, -0.03, 12.0, -0.4, f.len + 0.03, 12.6, 0.12, k.far ? 1 : 33);
    k.box(f, -0.04, 12.66, -0.4, f.len + 0.04, TTOP, 0.22, k.far ? 1 : 49);
    if (k.near) { k.use(M.dark); k.rect(f, 0, 12.6, f.len, 12.66, 0.1); }
  }
  k.use(M.roof); k.cap(R, TTOP - 0.15);
  if (k.far) return;
  // Outer escalator and its steps.
  const H0 = 0.5, s0 = TU1 + 5.6;
  escalator(k, E, s0, H0, TU1 - 0.2, 3.5, -1.5);
  k.use(M.step);
  k.box(E, s0 - 1, -0.4, -NEDGE, s0 + 9, H0, -0.2, 29);
  if (k.near) for (let i = 0; i < 3; i++) k.box(E, s0 + 2, -0.4, -0.2, s0 + 9, H0 - 0.13 * (i + 1), 0.2 + 0.4 * i, 29);
  k.use({ ...M.steel, tint: '#8a8d8f', rough: 0.5 }); k.box(E, TU1 - 0.5, 2.7, -2.25, TU1 - 0.2, 3.65, -0.75, 49);
  k.light(k.p(E, s0 + 2, 3.0, -2.2), C.cool, 0.35, 9, [E.n[0], -1.2, E.n[1]], 1.0, true);
  if (!k.near) return;

  // Inside: landings, a second escalator, columns and pools of light on the back wall.
  k.use(M.floor); k.cap(R, 0.3);
  k.use(M.soffit); k.cap(R, 12.0, true);
  const bw = F(TU0 + 4.4, 12.6, TU1 - 0.8, 15.1), n = 3;
  for (let i = 0; i < n; i++) for (const [a, b, g] of [[0.3, 6.2, 0.5], [6.2, 12, 0.35]]) {
    k.use(lit('plume', '#6a665f', g * [0.35, 1, 0.6][(i + (a > 1 ? 1 : 0)) % 3], '#ffdcb4')); k.rect(bw, (i * bw.len) / n, a, ((i + 1) * bw.len) / n, b);
  }
  k.use(M.inner);
  const land = [P(TU0 + 3, 8), P(TU1 - 0.4, 8), P(TU1 - 0.6, 15.3), P(TU0 + 4.4, 12.9)];
  k.prism(land, 6.0, 6.4, true, true); k.prism(land, 3.2, 3.5, true, true);
  k.prism([P(TU1 - 4, 0.4), P(TU1 - 0.1, 0.2), P(TU1 - 0.4, 8), P(TU1 - 4, 8)], 3.2, 3.5, true, true);
  escalator(k, E, TU0 + 3, 0.3, TU1 - 4, 6.4, -5);
  k.use(M.col);
  for (const u of [TU0 + 3, TU0 + 8.5, TU1 - 3]) k.post(E, u, -3, 0.25, 0.3, 12, 8, 0.25, false);
  for (const [u, h] of [[TU0 + 5, 3.1], [TU0 + 10, 5.9], [TU1 - 4, 5.9], [TU0 + 9, 11.9]]) {
    batten(k, E, u, h, h > 10 ? -6 : -10, C.neutral);
    k.light(k.p(E, u, h - 0.6, -7), C.neutral, 0.9, 9);
  }
}

function drum(k: Kit) {
  const [cx, cz] = P(DU, DV), seg = k.near ? 56 : k.far ? 12 : 24, H = DTOP - 0.8;
  const pt = (a: number, r: number): Vec2 => [cx + Math.cos(a) * r, cz - Math.sin(a) * r];
  const ringAt = (r: number, n = seg) => Array.from({ length: n }, (_, i) => pt((i / n) * Math.PI * 2, r));
  // Overhanging rim.
  k.use(M.fascia); k.cyl(cx, cz, DR + 0.5, H, DTOP, seg, DR + 0.5, false);
  if (k.far) {
    k.use({ mat: 'paint', tint: '#66645f' }); k.cyl(cx, cz, DR, -0.5, H, seg, DR, false);
    k.use(M.roof); k.cap(ringAt(DR + 0.5), DTOP); return;
  }
  k.cap(ringAt(DR + 0.5), DTOP, false, [ringAt(DR - 0.3)]);
  k.cap(ringAt(DR + 0.5), H, true, [ringAt(DR - 0.3)]);
  // Plant block inside.
  k.use(M.inner); k.cyl(cx, cz, 7.5, -0.5, 6.5, 16);
  k.use(M.floor); k.cap(ringAt(DR, 24), 0.1);
  k.use(M.cap); k.cyl(cx, cz, DR + 0.05, -0.5, 0.4, seg, DR + 0.05, false);
  const fin = k.mod(`fin${k.lod}`, (q) => { q.use(M.mull); q.box(LOCAL, -0.07, 0, -0.15, 0.07, H, 0.15, k.near ? 15 : 13); });
  for (let i = 0; i < seg; i++) {
    const f = frameOn(pt((i / seg) * Math.PI * 2, DR), pt(((i + 1) / seg) * Math.PI * 2, DR));
    k.put(fin, f, 0, 0, 0);
    if (k.near) { k.use({ ...M.mesh, tint: '#55544f', screen: 0.55 }); k.weave(f, 0, 0.4, f.len, H, -0.05); }
    else { k.use(art('meshfar', 0.05, C.neutral, { tint: '#55544f' })); k.rect(f, 0, 0.4, f.len, H, -0.05); }
    k.use(M.mull); for (const h of [2.4, 3.6]) k.box(f, 0, h, -0.1, f.len, h + 0.14, 0.08, k.near ? 49 : 1);
  }
  // Slatted roof on two cross beams.
  const [ax, az] = [E.t[0], E.t[1]], r = DR - 0.3;
  const g: HeroFrame = { o: [cx, cz], t: [ax, az], n: [-az, ax], len: 1 };
  if (!k.near) { k.use(art('slats', 0, C.cool, { tint: '#77777a' })); k.cap(ringAt(r), DTOP - 0.3); return; }
  k.use(M.mull);
  for (let s = -r + 0.3; s < r - 0.2; s += 0.4) { const c = Math.sqrt(r * r - s * s); k.box(g, s - 0.06, DTOP - 0.5, -c, s + 0.07, DTOP - 0.2, c, 28); }
  for (const s of [-4.5, 4.5]) { const c = Math.sqrt(r * r - s * s); k.box(g, -c, DTOP - 0.9, s - 0.15, c, DTOP - 0.5, s + 0.15, 51); }
  k.use(paint('#8c8e8c')); for (const s of [-3, 1.5]) k.box(g, s, 6.5, -2, s + 2, 7.6, 1, 31);
  k.light([cx + 9 * E.n[0], k.g + 4, cz + 9 * E.n[1]], C.neutral, 0.5, 9);
  k.light([cx - 9 * E.t[0], k.g + 4, cz - 9 * E.t[1]], C.neutral, 0.5, 9);
}

export function structures(k: Kit) { cores(k); tower(k); drum(k); }
