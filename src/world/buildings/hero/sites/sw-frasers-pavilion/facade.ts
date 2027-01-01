// Walls of the pavilion: tall curtained glazing on the garden sides and grey cladding around the kitchen.
import type { Vec2, Vec3 } from '../../../core/types';
import type { HeroFrame } from '../../api';
import { crs, nrm, sub } from './kit';
import type { Kit } from './kit';
import * as L from './look';

const { FOOT, LEDGE, RAIL, HEAD, SPRING } = L;
const GD = -0.12; // glass line

/** One curtain leaf hanging from `s` toward `dir`, gathered at a tie. */
function curtain(k: Kit, f: HeroFrame, s: number, dir: 1 | -1, w: number, tie: number, glow: number) {
  const top = RAIL - 0.04, rows: [number, number][] = [[0.04, 0.4], [tie * 0.35, 0.31], [tie * 0.7, 0.21], [tie - 0.08, 0.15], [tie + 0.08, 0.15]];
  for (let j = 1; j <= 7; j++) { const t = j / 7; rows.push([tie + 0.08 + (top - tie - 0.08) * t, 0.15 + 0.85 * Math.pow(t, 0.8) * (1.25 - 0.25 * t)]); }
  const cols = 10, pos: Vec3[] = [], nn: Vec3[] = [], uv: Vec2[] = [], idx: number[] = [];
  rows.forEach(([h, r], j) => {
    for (let c = 0; c <= cols; c++) {
      const u = c / cols, x = s + dir * (0.08 + u * w * r), ph = u * Math.PI * 8, amp = 0.025 + 0.02 * r;
      pos.push(k.p(f, x, h, GD - 0.2 + Math.sin(ph) * amp));
      const tilt = -Math.cos(ph) * 0.3 * dir;
      nn.push(nrm([f.n[0] + f.t[0] * tilt, 0, f.n[1] + f.t[1] * tilt]));
      uv.push([0.02 + u * 0.96, 0.01 + (h / RAIL) * 0.98]);
      if (j && c) { const q = j * (cols + 1) + c, p = q - cols - 1; idx.push(p - 1, p, q, p - 1, q, q - 1); }
    }
  });
  // keep the winding facing outward
  const g = crs(sub(pos[idx[1]], pos[idx[0]]), sub(pos[idx[2]], pos[idx[0]]));
  if (g[0] * f.n[0] + g[2] * f.n[1] < 0) for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  k.use(L.drape(glow)).m.raw(pos, nn, uv, idx);
}

function sign(k: Kit, f: HeroFrame, c: number) {
  const w = 1.05, h0 = LEDGE + 0.14, h1 = h0 + (2 * w) / 3.2;
  k.use(L.FRAME).box(f, c - w - 0.03, h0 - 0.03, GD, c + w + 0.03, h1 + 0.03, GD + 0.1, 60);
  k.use(L.art('sign', 1.0, { bounce: 0.5 })).rect(f, c - w, h0, c + w, h1, GD + 0.1);
}

/** Curtain arrangement per bay: 1 left leaf, 2 right leaf, 3 both, 0 none. */
const LEAVES: Record<number, number[]> = { 0: [1, 3, 2, 3], 1: [3], 2: [3, 1, 3, 2], 3: [3, 2, 3], 7: [1, 0, 0, 2] };

function front(k: Kit, f: HeroFrame, i: number) {
  const E = f.len, leaves = LEAVES[i], n = leaves.length, bw = E / n;
  const signBay = i === 2 ? 2 : i === 7 ? 1.5 : -1;
  if (!k.near) {
    k.pane(f, 0, 0, E, HEAD, 0, L.farRoom(i + 3, E));
    if (!k.far) {
      k.use(L.FIN).box(f, 0, LEDGE - 0.05, 0, E, LEDGE + 0.05, 0.45, 49);
      k.use({ mat: 'fabric', tint: '#bdb5a6', glow: 0.2, glowColor: '#ffe0bc' });
      leaves.forEach((v, b) => {
        const a = b * bw;
        if (v & 1) k.tri(k.p(f, a + 0.1, RAIL, 0.03), k.p(f, a + bw * 0.45, RAIL, 0.03), k.p(f, a + 0.1, 1.2, 0.03), [f.n[0], 0, f.n[1]]);
        if (v & 2) k.tri(k.p(f, a + bw - 0.1, RAIL, 0.03), k.p(f, a + bw * 0.55, RAIL, 0.03), k.p(f, a + bw - 0.1, 1.2, 0.03), [f.n[0], 0, f.n[1]]);
      });
    }
    return;
  }
  k.use(L.GLASS).rect(f, 0, 0, E, RAIL, GD);
  // green-tinted clerestory over the curtain rail
  k.use(L.CLERE).rect(f, 0, RAIL, E, HEAD, GD);
  for (let b = 0; b < n; b++) k.use(L.inner('#7d8a85', [0.1, 0.14, 0.12][(b + i) % 3], 'paint', { glowColor: '#e8f0e4' })).rect(f, b * bw - (b ? 0 : 0.3), RAIL, (b + 1) * bw + (b < n - 1 ? 0 : 0.3), HEAD, GD - 0.45);
  k.use(L.inner('#4a4440', 0.2)).flat(f, 0, E, GD - 0.45, GD, RAIL, true);
  for (let b = 0; b <= n; b++) {
    const s = b * bw;
    k.use(L.FRAME).box(f, s - 0.07, 0, GD - 0.12, s + 0.07, HEAD, GD + 0.1, 15);
    if (b < n) k.box(f, s + bw / 2 - 0.035, 0, GD - 0.05, s + bw / 2 + 0.035, LEDGE, GD + 0.05, 13);
  }
  k.use(L.FRAME).box(f, 0, RAIL - 0.06, GD - 0.1, E, RAIL + 0.06, GD + 0.08, 49);
  k.box(f, 0, HEAD - 0.1, GD - 0.1, E, HEAD, GD + 0.08, 33);
  k.box(f, 0, 0, GD - 0.1, E, 0.1, GD + 0.08, 17);
  // projecting sun fin at door height
  k.use(L.FIN).ledge(f, -0.12, LEDGE - 0.05, GD - 0.05, E + 0.12, LEDGE + 0.06, 0.5, 0.02);
  leaves.forEach((v, b) => {
    const a = b * bw, w = bw * k.rng.range(0.38, 0.47), tie = k.rng.range(1.3, 1.55), glow = [0.24, 0.32, 0.28][(b + i) % 3];
    if (v & 1) curtain(k, f, a, 1, w, tie, glow);
    if (v & 2) curtain(k, f, a + bw, -1, w * 0.95, tie + 0.08, glow);
  });
  if (signBay >= 0) sign(k, f, (signBay + 0.5) * bw);
  if (i === 7) {
    // entrance doors
    const c = E / 2;
    k.use(L.FRAME);
    for (const x of [c - 1.1, c, c + 1.1]) k.box(f, x - 0.06, 0, GD - 0.05, x + 0.06, LEDGE, GD + 0.07, 13);
    k.use(L.TRIM);
    for (const x of [c - 0.18, c + 0.18]) k.rod(k.p(f, x, 0.8, GD + 0.12), k.p(f, x, 1.6, GD + 0.12), 0.02);
  }
}

function solid(k: Kit, f: HeroFrame, i: number) {
  const E = f.len;
  k.use({ ...L.CLAD, glow: 0.07, glowColor: '#ffe2c0', wash: [L.G - 0.3, 2.6] }).rect(f, 0, FOOT, E, SPRING);
  if (!k.near) return;
  if (i === 4) {
    // pale pier where the glazing stops
    k.use({ ...L.CLAD_UP, tint: '#8e9093' }).box(f, 0, FOOT, -0.4, 0.7, SPRING, 0.18, 13);
    // shadow gap under the soffit and a darker skirting
    k.use(L.FRAME).box(f, 0.7, HEAD + 0.05, 0, E, HEAD + 0.2, 0.06, 33);
    k.use(L.paint('#55585b', { wear: 0.5 }, 'granite')).box(f, 0.7, FOOT, 0, E, 0.3, 0.04, 17);
  }
  if (i === 6) {
    k.use({ ...L.CLAD_UP, tint: '#8e9093' }).box(f, E - 0.7, FOOT, -0.4, E, SPRING, 0.18, 13);
    // service door and louvre
    k.use(L.FRAME).box(f, 2.0, 0, 0, 3.3, 2.4, 0.05, 13);
    k.use(L.paint('#6c6f72')).rect(f, 2.08, 0, 3.22, 2.32, 0.07);
    k.use({ mat: 'louvre', tint: '#6c6f72', wear: 0.4, metal: 0.3 }).box(f, 3.8, 3.0, 0, 5.6, 4.2, 0.08, 61);
  }
}

export function facade(k: Kit) {
  L.FACES.forEach((f, i) => {
    if (!L.glazed(i)) { solid(k, f, i); return; }
    front(k, f, i);
    // fascia band between glass head and soffit
    k.use(L.TRIM);
    if (k.near) k.box(f, -0.08, HEAD, GD - 0.5, f.len + 0.08, SPRING, 0.15, 45);
    else k.rect(f, 0, HEAD, f.len, SPRING);
    if (!k.near) k.use(L.PLINTH).rect(f, 0, FOOT, f.len, 0);
  });
  // paved apron under the eave
  const apron: Vec2[] = L.WALL.map((p, i) => [p[0] + (L.EAVE[i][0] - p[0]) * 0.7, p[1] + (L.EAVE[i][1] - p[1]) * 0.7]);
  if (!k.far) k.use(L.PLINTH).prism(apron, FOOT, -0.03);
}
