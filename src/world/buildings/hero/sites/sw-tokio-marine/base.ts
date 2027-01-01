// Base: a tall open concourse under a thin dark canopy, carried on splayed concrete piers.
import type { Hex, Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { edges, fr, G, hash, sub } from './kit';
import type { Kit, P2 } from './kit';
import { BEDS } from './layout';
import { COOL, lamp, M, paint, WARM } from './look';
import { BASE, plate, strut } from './tower';

const MEZ = 7.6, PARK = 12.6, CAN = BASE - 0.6, DOWN_GAP = 0.1;
const LOT: P2[] = [[0, -0.1], [45.5, -0.1], [45, -27], [37.5, -36.9], [5.2, -37], [-0.6, -30.9]];
const CANOPY: P2[] = [[0.4, -0.6], [45.1, -0.6], [45.1, -28.5], [38.6, -36.6], [6.6, -36.6], [0.4, -30.4]];

/** Piers per edge of the pier line: [foot, head, foot width, head width]. */
const PIERS: Record<number, [number, number, number, number][]> = {
  1: [[7, 7, 1.7, 2.3], [14.5, 13.5, 1.6, 2.2], [17, 18.5, 1.5, 2.1], [25.5, 26, 1.7, 2.4]],
  3: [[1.6, 1.2, 1.7, 2.5], [9, 10.5, 1.6, 2.2], [11.2, 14, 1.4, 2.0], [19.5, 19.5, 1.7, 2.4], [28.6, 29.2, 1.8, 2.6]],
  5: [[1.6, 1.0, 1.8, 2.6], [10, 9, 1.6, 2.3], [12.2, 14.5, 1.4, 2.0], [20, 20, 1.7, 2.4], [26, 26, 1.6, 2.2]],
};

function disc(k: Kit, f: HeroFrame, c: number, h: number, r: number, d: number) {
  const p: Vec3[] = [];
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; p.push(k.p(f, c + Math.cos(a) * r, h + Math.sin(a) * r, d)); }
  k.m.poly(p);
}

/** Front half of a band wrapped round a sphere of radius r, its axis tilted by `tilt` degrees. */
function wrap(k: Kit, f: HeroFrame, c: number, h: number, r: number, lat0: number, lat1: number, tilt: number, d: number) {
  const N = k.near ? 18 : 8, n: Vec3 = [f.n[0], 0, f.n[1]], T = (tilt * Math.PI) / 180, lean = 0.35;
  const pt = (i: number, lat: number) => {
    const a = -Math.PI / 2 + (i / N) * Math.PI, l = (lat * Math.PI) / 180;
    const x = Math.cos(l) * Math.sin(a), y0 = Math.sin(l), z0 = Math.cos(l) * Math.cos(a);
    const y = y0 * Math.cos(lean) - z0 * Math.sin(lean);
    return k.p(f, c + r * (x * Math.cos(T) - y * Math.sin(T)), h + r * (x * Math.sin(T) + y * Math.cos(T)), d);
  };
  for (let i = 0; i < N; i++) k.quadT(pt(i, lat0), pt(i + 1, lat0), pt(i + 1, lat1), pt(i, lat1), n);
}

/** The owner's mark and name hung from the canopy over the corner. */
function hungSign(k: Kit) {
  const f = fr([10.2, -36.2], [0.8, -26.8]), c = f.len / 2, h = CAN - 4.4, r = 2.1;
  const blue = (tint: Hex, glowColor: Hex) => paint(tint, { glow: 0.3, glowColor, bounce: 0.5, rough: 0.35 });
  k.use(paint('#c4a062', { glow: 0.25, glowColor: '#f0cc88', bounce: 0.5, rough: 0.35 })); disc(k, f, c + 0.3, h + 0.3, r * 0.8, 0);
  k.use(blue('#3d86c4', '#6aaee8')); wrap(k, f, c, h, r, 14, 36, -45, 0.06);
  k.use(blue('#2f74b8', '#5a9ee0')); wrap(k, f, c, h, r, -20, 4, -45, 0.08);
  k.use(blue('#2866aa', '#4f90d6')); wrap(k, f, c, h, r, -56, -30, -45, 0.1);
  k.m.sign(f, c - 3.6, k.g + h - 3.6, c + 3.6, k.g + h - 2.6, 0.12, { text: 'TOKIO MARINE', color: '#e4e4e0', glow: 0.6, font: 'serif', weight: 600 });
  if (k.near) { k.use(M.steel); for (const s of [c - 1.6, c + 1.6]) k.box(f, s - 0.04, h - 3.4, -0.1, s + 0.04, CAN, -0.02, 15); }
}

/** Freestanding name sign on crossed white blades. */
function bladeSign(k: Kit, f: HeroFrame, c: number) {
  for (let i = 0; i < 7; i++) {
    const x = c - 1.2 + i * 0.4, lean = (hash(i, 5) - 0.5) * 0.9;
    strut(k, f, x, 0.3, 0, x + lean, 6.2, 0, 0.14, 0.1, 0.12, M.white, M.white);
  }
  k.use(M.deck); k.box(f, c - 1.5, 0, -0.4, c + 1.5, 0.35, 0.2, 31);
  ['TOKIO', 'MARINE', 'CENTRE'].forEach((t, i) => k.m.sign(f, c - 1.3, k.g + 4.7 - i * 0.65, c + 1.3, k.g + 5.25 - i * 0.65, 0.08, { text: t, color: '#f0f0ec', glow: 0.6, weight: 700 }));
}

export function base(k: Kit) {
  // Canopy.
  k.use(M.dark); for (const f of edges(CANOPY)) k.rect(f, 0, CAN, f.len, BASE - DOWN_GAP);
  k.cap(CANOPY, BASE - DOWN_GAP);
  k.use(M.canopy); k.cap(CANOPY, CAN, true);

  // Car park storey behind louvres.
  const P = plate(4.0, 0.6), EP = edges(P);
  EP.forEach((f, e) => { k.use(e ? M.park : M.louvre); k.rectB(f, 0, PARK, f.len, CAN, PARK); });
  k.use(M.canopy); k.cap(P, PARK, true);
  if (k.near) {
    EP.forEach((f, e) => {
      if (!e) return;
      k.use(M.dark);
      k.box(f, 0, PARK - 0.7, -0.3, f.len, PARK + 0.2, 0.2, 49);
      k.box(f, 0, (PARK + CAN) / 2 - 0.12, -0.1, f.len, (PARK + CAN) / 2 + 0.12, 0.12, 49);
      for (let s = 0; s <= f.len + 0.01; s += f.len / Math.max(1, Math.round(f.len / 6))) k.box(f, s - 0.12, PARK, -0.1, s + 0.12, CAN, 0.18, 13);
      k.use(lamp(WARM, 0.5)); k.rect(f, 0.3, CAN - 0.35, f.len - 0.3, CAN - 0.25, 0.22);
    });
  }

  // Mezzanine with its coloured glass band.
  const Z = plate(4.6, 0.6), EZ = edges(Z), ZI = edges(plate(6.4, 0.6));
  EZ.forEach((f, e) => {
    k.use(M.clad); k.rect(f, 0, MEZ - 1.2, f.len, MEZ);
    if (!e) return;
    k.use(M.band); k.rectB(f, 0, MEZ, f.len, MEZ + 1.1, MEZ);
    if (k.near) { k.use(M.dark); k.box(f, 0, MEZ + 1.1, -0.1, f.len, MEZ + 1.18, 0.05, 49); }
    const g = ZI[e];
    k.pane(g, 0, MEZ, g.len, PARK, 0, { room: 'cafe', tint: '#3c4448', lit: 0.6, kelvin: 3200, depth: 8, seed: 70 + e, reflect: 0.6, bars: [Math.max(1, Math.round(g.len / 2)), 1], frameColor: '#2a2c2f', ...(k.near ? {} : { cell: [6, PARK - MEZ] as [number, number], litShare: 0.8 }) });
  });
  k.use(M.canopy); k.cap(Z, MEZ - 1.2, true);
  if (!k.far) { k.use(M.pave); k.cap(Z, MEZ); }

  // Lobby and core at ground level.
  const H: P2[] = [[13, -0.6], [34, -0.6], [34, -24.5], [13, -24.5]], EH = edges(H);
  EH.forEach((f, e) => {
    if (!e) { k.use(M.core); k.rect(f, 0, -0.3, f.len, MEZ); return; }
    const n = Math.max(1, Math.round(f.len / 6));
    for (let i = 0; i < n; i++) {
      const a = (f.len * i) / n, b = (f.len * (i + 1)) / n;
      if (e === 1 && i < 2) { k.use(M.clad); k.rect(f, a, -0.3, b, MEZ); continue; }
      k.pane(f, a, 0.1, b, MEZ - 1.2, 0, { room: 'lobby', tint: '#4a4a48', lit: 0.75, kelvin: 3400, depth: 10, seed: 130 + e * 10 + i, reflect: 0.6, see: 0.9 });
      if (k.near) { k.use(M.mull); for (let j = 0; j <= 3; j++) { const s = a + ((b - a) * j) / 3; k.box(f, s - 0.05, 0.1, 0, s + 0.05, MEZ - 1.2, 0.12, 13); } }
    }
  });
  // Close the party wall behind the concourse.
  const rear = fr([0.4, -0.5], [45.1, -0.5]);
  k.use(M.core); k.rect(rear, 0, -0.3, rear.len, BASE);
  const inner = fr([45.1, -0.7], [0.4, -0.7]);
  k.use(M.clad); k.rect(inner, 0, -0.3, inner.len, CAN);

  // Piers.
  const E = edges(plate(2.6));
  for (const key of Object.keys(PIERS)) {
    const e = +key, f = E[e];
    PIERS[e].forEach(([a, b, w0, w1], i) => {
      const d = i % 2 ? 0.08 : 0;
      if (k.far) { k.use(M.colFar); k.rect(f, a - w0 / 2, 0, a + w0 / 2, CAN, 0.3); return; }
      const wash = { glow: 0.12, glowColor: WARM, wash: [k.g - 1, 8] as [number, number] };
      const front = k.near ? { ...M.col[i % 2], ...wash } : M.colFar;
      strut(k, f, a, -0.3, 0.6 + d, b, CAN, 0.9 + d, w0, w1, 1.7, front, k.near ? { ...M.colSide, ...wash } : M.colSide, k.near);
    });
  }
  if (k.far) return;
  k.use(M.pave); k.cap(LOT, 0.12);
  hungSign(k);
  if (!k.near) return;
  bladeSign(k, sub(E[3], 0, 1.3), 5.3);

  // Planters in the concourse.
  for (const [u0, u1, v0, v1] of BEDS) {
    k.use(M.planter); k.box(G, u0, 0.1, v0, u1, 0.6, v1, 31);
    k.use(M.soil); k.floor(G, u0 + 0.15, v0 + 0.15, u1 - 0.15, v1 - 0.15, 0.62);
  }

  // Downlights.
  k.use(lamp(WARM, 2.0));
  for (const e of [1, 3, 5]) for (let s = 2; s < E[e].len; s += 3.5) {
    k.floor(E[e], s - 0.15, 1.8, s + 0.15, 2.1, CAN - 0.03, true);
    k.floor(E[e], s - 0.15, -3.3, s + 0.15, -3.0, MEZ - 1.23, true);
    k.floor(E[e], s - 0.15, -6.3, s + 0.15, -6.0, MEZ - 1.23, true);
  }
  for (const e of [3, 5]) for (const t of [0.25, 0.7]) k.light(k.p(E[e], E[e].len * t, MEZ - 2, -4), WARM, 0.8, 12);
  k.light(k.w(10, 5.5, -28), WARM, 0.8, 16, { live: true });
  k.light(k.w(24, 5.5, -29), WARM, 0.7, 16, { live: true });
  k.light(k.w(-8, 12, -44), COOL, 0.3, 30);
}
