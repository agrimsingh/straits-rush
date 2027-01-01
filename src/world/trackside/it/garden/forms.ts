// Landscape pieces for the grove, the Malay Garden and the lake crossing:
// free-form beds, seat walls, planter terraces, reeds and rails.
import * as THREE from 'three';
import { GAME_TITLE } from '../../../../core/brand';
import { Leaf, type Cell } from '../../../lookdev/stretch/nature/assets';
import { forgiving } from '../../../lookdev/stretch/nature/species';
import { add, arc, BLADE, clamp, cross, dirOf, Geo, GLOW, len, lift, mix, mul, norm, outward, pbr, PLAIN, Rng, SCAN, sideOf, SIGN, sub, UP, type V } from './geo';
import { coping, endCap, frame, IRON, M, masonry, P, slats, sweep, WARM, type St } from './kit';
import type { Plant } from './plants';

export const F = { honed: pbr('granite-honed') };
const PALE: V = [0.42, 0.4, 0.36];
export const TEAK: V = [0.22, 0.12, 0.065], WEATHERED: V = [0.2, 0.16, 0.13];
const PLUM: V = [0.13, 0.035, 0.12];
const jit = (R: Rng, a: number): V => [R.r(-a, a), R.r(-a, a), R.r(-a, a)];

// ---------------------------------------------------------------- signs
const SW = 1024, SH = 640;
const CELLS: Record<string, [number, number, number, number]> = {
  malay: [0, 0, 512, 256], way: [512, 0, 416, 256], info: [928, 0, 96, 512],
  race0: [0, 256, 512, 128], race1: [0, 384, 512, 128], race2: [0, 512, 512, 128], lake: [512, 512, 512, 128],
};
const cellOf = (k: string): [number, number, number, number] => { const [x, y, w, h] = CELLS[k]; return [(x + 2) / SW, 1 - (y + h - 2) / SH, (x + w - 2) / SW, 1 - (y + 2) / SH]; };

export function placeSigns() {
  const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH;
  const g = cv.getContext('2d')!;
  g.fillStyle = '#15141a'; g.fillRect(0, 0, SW, SH);
  const box = (k: string, bg: string, f: (w: number, h: number) => void) => { const [x, y, w, h] = CELLS[k]; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.fillStyle = bg; g.fillRect(0, 0, w, h); f(w, h); g.restore(); };
  const text = (s: string, x: number, y: number, px: number, col = '#f4f1ea', w = 600, max = 480) => { g.fillStyle = col; g.font = `${w} ${px}px Helvetica, Arial, sans-serif`; g.textBaseline = 'middle'; g.fillText(s, x, y, max); };
  const arrow = (x: number, y: number, r: number, a: number) => {
    g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = '#f4f4f0'; g.lineWidth = r * 0.3; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(r * 0.2, -r * 0.8); g.lineTo(r, 0); g.lineTo(r * 0.2, r * 0.8); g.stroke(); g.restore();
  };
  g.textAlign = 'left';
  const big = (k: string, a: string, b: string) => box(k, '#4a2a5e', (w, h) => {
    // Faint leaf print in the lower corner.
    g.fillStyle = '#5a3870';
    for (let i = 0; i < 9; i++) { g.save(); g.translate(w - 20, h + 10); g.rotate(-1.6 + i * 0.2); g.beginPath(); g.ellipse(90, 0, 80, 14, 0, 0, 6.3); g.fill(); g.restore(); }
    g.fillStyle = '#6a4880'; g.fillRect(0, h - 22, w, 22);
    text(a, 30, 88, 76, '#f6f3ee', 600, w - 60); text(b, 30, 172, 76, '#f6f3ee', 600, w - 60);
  });
  big('malay', 'Malay', 'Garden');
  const ahead = -1.57, left = 3.14, right = 0;
  const rows: [string, number][] = [['Malay Garden', left], ['Chinese Garden', ahead], ['Supertree Grove', right], ['Visitor Centre', ahead]];
  box('way', '#1c2748', (w) => rows.forEach(([s, a], j) => {
    g.fillStyle = '#0e111a'; g.fillRect(0, j * 64 + 60, w, 4);
    text(s, 20, j * 64 + 32, 34, '#f4f4f0', 500, w - 96); arrow(w - 40, j * 64 + 32, 14, a);
  }));
  g.textAlign = 'center';
  box('info', '#17141c', (w) => {
    g.fillStyle = '#ff4a3a'; g.beginPath(); g.arc(w / 2, 34, 11, 0, 6.3); g.fill();
    g.fillRect(w / 2 - 4, 50, 8, 8);
    'INFORMATION'.split('').forEach((ch, i) => text(ch, w / 2, 88 + i * 39, 40, '#ffffff', 700, w - 16));
  });
  const race = (k: string, bg: string, fg: string, bar: string, s: string) => box(k, bg, (w, h) => {
    g.fillStyle = bar; g.fillRect(0, h - 18, w, 18); g.fillRect(0, 0, w, 6);
    text(s, w / 2, h / 2 - 4, 56, fg, 700, w - 60);
  });
  race('race0', '#1d3b34', '#f4f1ea', '#e8b33a', GAME_TITLE.toUpperCase());
  race('race1', '#5b2a5e', '#f4f1ea', '#f0a04b', 'NIGHT RACE');
  race('race2', '#d8d4cb', '#2a2a30', '#7a2f6b', 'CANOPY AFTERGLOW');
  box('lake', '#241a2a', (w, h) => { g.fillStyle = '#5aa0c8'; g.fillRect(18, 22, 10, h - 44); g.textAlign = 'left'; text('Dragonfly Lake', 48, 50, 46); text('Bay South Garden', 50, 96, 26, '#c8c0cc', 500); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
type Fr = ReturnType<typeof frame>;
const face = (g: Geo, Q: Fr, k: string, x0: number, y0: number, x1: number, y1: number, z: number, gain = 1) =>
  g.use(SIGN, [gain, gain, gain]).panel(Q.at(x0, y0, z), Q.at(x1, y0, z), Q.at(x1, y1, z), Q.at(x0, y1, z), cellOf(k));
const slab = (g: Geo, Q: Fr, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, ch = 0.02) =>
  g.beam(Q.at(x0, (y0 + y1) / 2, (z0 + z1) / 2), Q.at(x1, (y0 + y1) / 2, (z0 + z1) / 2), z1 - z0, y1 - y0, { ch, seg: 2, skip: 0 });

/** Broad purple name board on a stone plinth, its lettering held above the planting. */
export function nameBoard(g: Geo, o: V, dir: V, w = 2.6, y0 = 0.9) {
  const Q = frame(o, dir), h = w / 2;
  g.use(F.honed, [0.16, 0.155, 0.15], 0.2); slab(g, Q, -w / 2 - 0.15, w / 2 + 0.15, -1.5, y0, -0.3, 0.3, 0.03);
  g.use(M.timber, TEAK, 0.25); slab(g, Q, -w / 2 - 0.2, w / 2 + 0.2, y0 - 0.08, y0, -0.34, 0.34, 0.02);
  g.use(M.paint, [0.07, 0.03, 0.11], 0.4); slab(g, Q, -w / 2, w / 2, y0, y0 + 0.08 + h, -0.12, 0.12, 0.03);
  g.use(M.brushed, [0.35, 0.35, 0.37], 0.7); slab(g, Q, -w / 2 - 0.02, w / 2 + 0.02, y0 + 0.08 + h, y0 + 0.12 + h, -0.14, 0.14, 0.01);
  face(g, Q, 'malay', -w / 2 + 0.06, y0 + 0.1, w / 2 - 0.06, y0 + 0.04 + h, 0.13, 0.8);
}

/** Wayfinding frame: stacked direction blades between two dark posts. */
export function wayPost(g: Geo, o: V, dir: V, H = 3.0) {
  const Q = frame(o, dir), B = frame(o, mul(dir, -1)), w = 0.7, h = 0.86;
  g.use(M.paint, [0.04, 0.045, 0.07], 0.5);
  for (const x of [-w - 0.05, w + 0.05]) { g.tube([Q.at(x, -1.5, 0), Q.at(x, H + 0.12, 0)], 0.05, 8); g.box(Q.at(x, -0.2, 0), Q.r, 0.2, 0.3, 0.2, { ch: 0.02 }); }
  g.use(M.paint, [0.03, 0.04, 0.1], 0.4); slab(g, Q, -w - 0.02, w + 0.02, H - h - 0.03, H + 0.03, -0.05, 0.05, 0.01);
  for (const S of [Q, B]) face(g, S, 'way', -w, H - h, w, H, 0.06, 0.95);
}

/** Dark monolith with lit vertical lettering. */
export function infoTotem(g: Geo, o: V, dir: V, H = 3.0) {
  const Q = frame(o, dir), B = frame(o, mul(dir, -1));
  g.use(F.honed, [0.18, 0.175, 0.17], 0.2); slab(g, Q, -0.5, 0.5, -1.5, 0.15, -0.3, 0.3, 0.03);
  g.use(M.paint, [0.04, 0.03, 0.055], 0.5); slab(g, Q, -0.36, 0.36, 0.1, H, -0.14, 0.14, 0.03);
  g.use(M.brushed, [0.35, 0.35, 0.37], 0.7); slab(g, Q, -0.38, 0.38, H, H + 0.05, -0.16, 0.16, 0.01);
  for (const S of [Q, B]) face(g, S, 'info', -0.21, H - 2.35, 0.21, H - 0.12, 0.15, 1.3);
}

/** Plum steel arch of the Malay Garden, spanning `w` along `ax`. Returns points along its crown. */
export function arch(g: Geo, o: V, ax: V, w: number, H: number, far: boolean): V[] {
  const r = w / 2, spring = H - r * 0.85, pts: V[] = [add(lift(o, -1.6), ax, -r), add(lift(o, spring * 0.5), ax, -r)];
  const N = far ? 6 : 12;
  for (let i = 0; i <= N; i++) { const a = Math.PI * (1 - i / N); pts.push(add(lift(o, spring + Math.sin(a) * r * 0.85), ax, Math.cos(a) * r)); }
  pts.push(add(lift(o, spring * 0.5), ax, r), add(lift(o, -1.6), ax, r));
  g.use(M.paint, PLUM, 0.3).tube(pts, 0.12, far ? 5 : 9, (i) => (i === 0 || i === pts.length - 1 ? 0.6 : 1));
  if (!far) {
    const n: V = [-ax[2], 0, ax[0]];
    g.use(M.paint, mul(PLUM, 0.8), 0.3).tube(pts.map((p) => add(p, n, 0.45)), 0.06, 6);
    for (let i = 2; i < pts.length - 2; i += 2) g.tube([pts[i], add(pts[i], n, 0.45)], 0.03, 4);
  }
  return pts.slice(1, pts.length - 1);
}

/** Framed race board on two slim posts. */
export function raceBoard(g: Geo, o: V, dir: V, k: number, y0 = 0.45, w = 2.4) {
  const Q = frame(o, dir), h = w / 4;
  g.use(M.steel, IRON, 0.5);
  for (const x of [-w / 2 + 0.2, w / 2 - 0.2]) g.tube([Q.at(x, -0.4, -0.05), Q.at(x, y0 + h, -0.05)], 0.03, 6);
  slab(g, Q, -w / 2 - 0.04, w / 2 + 0.04, y0 - 0.04, y0 + h + 0.04, -0.04, 0.03, 0.01);
  face(g, Q, 'race' + (k % 3), -w / 2, y0, w / 2, y0 + h, 0.04, 0.55);
}

/** Low lectern sign. */
export function lectern(g: Geo, o: V, dir: V, k = 'lake') {
  const Q = frame(o, dir);
  g.use(M.paint, [0.05, 0.035, 0.06], 0.4); slab(g, Q, -0.9, 0.9, -0.4, 1.15, -0.1, 0.1, 0.03);
  face(g, Q, k, -0.84, 0.66, 0.84, 1.08, 0.11, 0.9);
}

// ---------------------------------------------------------------- free-form outlines
/** Stations around a closed outline, `out` pointing into the shape. */
export function loop(pts: V[]): St[] {
  let area = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[2] - b[0] * a[2]; }
  const sg = area > 0 ? 1 : -1, n = pts.length, out: St[] = [];
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const p = pts[i % n], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[2] - pts[i - 1][2]);
    const f = norm([b[0] - a[0], 0, b[2] - a[2]]);
    out.push({ s, o: p, f, out: [-f[2] * sg, 0, f[0] * sg], g: () => 0 });
  }
  return out;
}
/** A bed laid along the route: `at(u, v)` maps u along (0..1) and v across (0 front, 1 back) to the world. */
export interface Bed { at(u: number, v: number): V; L: number; outline(n?: number): V[]; depth(u: number): number }
export function bed(L: number, map: (d: number, o: number) => V, front: (u: number) => number, depth: (u: number) => number, round = 0.5): Bed {
  const r = Math.min(L * 0.45, round * 2 + 0.4);
  const D = (u: number) => {
    const e = Math.min(u, 1 - u) * L, k = e < r ? Math.sqrt(Math.max(0, 1 - (1 - e / r) ** 2)) : 1;
    return Math.max(0.02, depth(u) * k);
  };
  const at = (u: number, v: number) => { const d0 = depth(u), d = D(u), c = front(u) + d0 * 0.5; return map(u * L, c - d / 2 + d * v); };
  return {
    L, at, depth: D,
    outline(n = Math.max(10, Math.round(L / 0.7))) {
      const pts: V[] = [], us: number[] = [];
      // Denser samples around the rounded ends.
      for (let i = 0; i <= 5; i++) us.push(((1 - Math.cos((i / 5) * 1.5708)) * r) / L);
      for (let i = 1; i < n; i++) { const u = i / n; if (u * L > r + 0.2 && (1 - u) * L > r + 0.2) us.push(u); }
      for (let i = 5; i >= 0; i--) us.push(1 - ((1 - Math.cos((i / 5) * 1.5708)) * r) / L);
      for (const u of us) pts.push(at(u, 0));
      for (let i = us.length - 2; i > 0; i--) pts.push(at(us[i], 1));
      return pts;
    },
  };
}
/** Soil filling a bed, domed by `dome` in the middle. */
export function fill(g: Geo, b: Bed, h: number, dome: number, inset = 0.3, n = Math.max(6, Math.round(b.L / 1.0))) {
  const i0 = g.count, cols = 5;
  for (let i = 0; i <= n; i++) {
    const e = Math.min(0.3, inset / b.L), u = e + ((1 - 2 * e) * i) / n, d = b.depth(u), m = Math.min(0.45, inset / d);
    for (let j = 0; j < cols; j++) {
      const t = j / (cols - 1), v = m + (1 - 2 * m) * t, k = Math.sin(t * Math.PI) * Math.min(1, Math.sin(Math.PI * i / n) * 2.5);
      const p = lift(b.at(u, v), h + dome * k), q = b.at(u, Math.min(1, v + 0.1)), w = b.at(u, Math.max(0, v - 0.1));
      const across = norm([q[0] - w[0], 0, q[2] - w[2]]);
      g.vert(p, norm(add(UP, across, -Math.cos(t * Math.PI) * dome * 2 / Math.max(0.5, d))), p[0] * 0.6, p[2] * 0.6, 0.5 + 0.3 * k);
    }
  }
  g.grid(i0, n + 1, cols);
}

export interface WallStyle { code: number; tone: V; cap: number; capTone: V; H: number; w: number; foot?: number; lit?: number; wood?: boolean; gloss?: number; strip?: number }
/** Curved seat wall around a loop: recessed body, overhanging cap in separate pieces, marker lights. */
export function seatWall(g: Geo, R: Rng, st: St[], S: WallStyle, far: boolean, litAt?: (i: number) => boolean) {
  const { H, w } = S, foot = S.foot ?? -0.8, t = Math.min(0.1, H * 0.3), ins = H > 0.3 ? 0.07 : 0;
  g.use(S.code, S.tone, S.gloss ?? 0.15);
  sweep(g, st, [[ins, foot, 0.4], [ins, 0, 0.5], [ins, H * 0.5, 0.85], [ins, H - t, 0.6]]);
  const prof: [number, number, number?][] = far ? [[0, H - t, 0.8], [0, H, 1], [w, H, 1], [w, H - 0.2, 0.6]] : [[ins, H - t, 0.4], [0, H - t, 0.6], [0, H - 0.025, 1], [0.025, H, 1], [w - 0.025, H, 1], [w, H - 0.025, 0.8], [w, H - 0.25, 0.5]];
  if (far) { g.use(S.cap, S.capTone, 0.2); sweep(g, st, prof); }
  else {
    // Cap pieces of about a metre, each its own tone.
    let i = 0;
    while (i < st.length - 1) {
      let j = i + 1; while (j < st.length - 1 && st[j].s - st[i].s < (S.wood ? 1.8 : 1.1)) j++;
      const part = st.slice(i, j + 1).map((q) => ({ ...q }));
      part[0].o = add(part[0].o, part[0].f, 0.008); part[part.length - 1].o = add(part[part.length - 1].o, part[part.length - 1].f, -0.008);
      g.use(S.cap, mul(S.capTone, R.r(0.86, 1.12)), S.wood ? 0.25 : 0.3); sweep(g, part, prof);
      i = j;
    }
    // Vertical joints in the body.
    g.use(PLAIN, mul(S.tone, 0.5), 0, 0.6);
    for (let k = 1; k < st.length - 1; k += 2) { const q = st[k], a = P(q, ins - 0.006, 0); g.quad(add(a, q.f, -0.012), add(a, q.f, 0.012), add(lift(a, H - t), q.f, 0.012), add(lift(a, H - t), q.f, -0.012), mul(q.out, -1)); }
  }
  if (S.strip) {
    // A soft line of light tucked under the cap.
    g.use(GLOW, mul(WARM, S.strip));
    for (let k = 0; k < st.length - 1; k++) {
      if (litAt && !litAt(k)) continue;
      const a = P(st[k], ins - 0.01, H - t - 0.07), b = P(st[k + 1], ins - 0.01, H - t - 0.07);
      g.quad(a, b, lift(b, 0.035), lift(a, 0.035), mul(st[k].out, -1));
    }
  }
  if (S.lit) {
    let next = S.lit * 0.5;
    for (let k = 1; k < st.length - 1; k++) {
      const q = st[k]; if (q.s < next) continue; next = q.s + S.lit;
      if (litAt && !litAt(k)) continue;
      marker(g, P(q, ins, Math.max(0.08, H - t - 0.14)), mul(q.out, -1), q.f);
    }
  }
}
/** Small recessed marker light on a wall face. */
export function marker(g: Geo, p: V, n: V, f: V, k = 2.2) {
  g.use(PLAIN, IRON, 0.4).beam(add(add(p, n, 0.01), f, -0.14), add(add(p, n, 0.01), f, 0.14), 0.04, 0.11, { ch: 0 });
  g.use(GLOW, mul(WARM, k)).beam(add(add(p, n, 0.03), f, -0.1), add(add(p, n, 0.03), f, 0.1), 0.02, 0.05, { ch: 0, skip: 0 });
}

/** Continuous raised planter along the route: coursed stone or slatted timber face under a coping, with marker
 *  lights. `D` is the depth of the bed behind the face. */
export function terrace(g: Geo, R: Rng, st: St[], o: number, D: number, H: number, far: boolean, wood = false, tone: V = [0.27, 0.25, 0.22], seat = wood, foot = -1.5) {
  const t = 0.1, w = H < 0.35 ? 0.3 : 0.42, body = H - t;
  if (far) { g.use(wood ? M.timber : M.stone, wood ? TEAK : tone, 0.1); sweep(g, st, [[o + 0.05, foot, 0.5], [o + 0.05, body, 0.9]]); }
  else if (wood) slats(g, R, st, o + 0.05, -0.22, body, TEAK, 0.11);
  else masonry(g, R, st, o + 0.05, -0.3, body, M.stone, tone, 0.16, 0.25);
  const cap = seat ? M.timber : M.cast, capTone: V = seat ? mul(TEAK, 1.15) : mul(PALE, 0.7);
  if (far) { g.use(cap, capTone, 0.2); sweep(g, st, [[o, body, 0.8], [o, H], [o + w, H], [o + w, H - 0.2, 0.6]]); }
  else coping(g, R, st, o + w / 2, body, w, t, cap, capTone, seat ? 2.4 : 1.2);
  if (H >= 0.35) for (let i = 1; i < st.length - 1; i += 2) marker(g, P(st[i], o + 0.03, body - 0.14), mul(st[i].out, -1), st[i].f);
  g.use(SCAN.mulch, [1.3, 1.2, 1.1]); sweep(g, st, [[o + w - 0.05, H - 0.1, 0.5], [o + (w + D) / 2, H + 0.02, 0.7], [o + D, H - 0.1, 0.5]], 0.6, true);
  g.use(M.concrete, mul(tone, 0.8), 0.05); sweep(g, st, [[o + D, H - 0.05, 0.8], [o + D, foot, 0.4]]);
  for (const [q, d] of [[st[0], -1], [st[st.length - 1], 1]] as [St, number][]) endCap(g, q, o + 0.05, o + D, foot, H - 0.05, d);
}

// ---------------------------------------------------------------- rails
/** Bridge balustrade: pale posts leaning outward, a timber handrail and taut horizontal wires. */
export function bridgeRail(g: Geo, st: St[], o: number, base: number, far: boolean, tone: V = [0.36, 0.36, 0.38], H = 1.1) {
  const lean = 0.3, at = (q: St, h: number) => P(q, o + lean * (h / H), base + h);
  g.use(M.timber, [0.2, 0.13, 0.08], 0.3);
  sweep(g, st, [[o + lean - 0.09, base + H - 0.03, 0.6], [o + lean - 0.09, base + H + 0.03], [o + lean - 0.06, base + H + 0.06], [o + lean + 0.06, base + H + 0.06], [o + lean + 0.09, base + H + 0.03], [o + lean + 0.09, base + H - 0.03, 0.6], [o + lean - 0.09, base + H - 0.03, 0.5]]);
  g.use(M.paint, tone, 0.45);
  g.tube(st.map((q) => at(q, 0.2)), 0.03, far ? 3 : 5);
  g.use(GLOW, mul(WARM, 0.9)); sweep(g, st, [[o + lean - 0.02, base + H - 0.04], [o + lean - 0.06, base + H - 0.04]]);
  g.use(M.brushed, mul(tone, 0.8), 0.7);
  const n = far ? 3 : 5;
  for (let k = 1; k <= n; k++) g.tube(st.map((q) => at(q, 0.2 + ((H - 0.25) * k) / (n + 1))), far ? 0.016 : 0.011, 3);
  for (const q of st) {
    g.use(M.paint, tone, 0.45).beam(at(q, -0.4), at(q, H - 0.02), 0.06, 0.16, { ref: q.out, ch: far ? 0 : 0.012, seg: 2 });
    if (!far) { g.box(at(q, -0.02), q.f, 0.16, 0.05, 0.26, { ch: 0 }); g.beam(P(q, o + 0.25, base - 0.4), at(q, 0.45), 0.04, 0.06, { ref: q.out, ch: 0 }); }
  }
}

/** Slim dark garden rail on round posts. */
export function slimRail(g: Geo, st: St[], o: number, base: number, far: boolean, H = 0.95, tone: V = [0.07, 0.07, 0.075], wood?: V) {
  g.use(wood ? M.timber : M.paint, wood ?? tone, wood ? 0.25 : 0.5);
  if (wood) sweep(g, st, [[o - 0.07, base + H - 0.03, 0.6], [o - 0.07, base + H + 0.02], [o - 0.05, base + H + 0.04], [o + 0.05, base + H + 0.04], [o + 0.07, base + H + 0.02], [o + 0.07, base + H - 0.03, 0.6], [o - 0.07, base + H - 0.03, 0.5]]);
  else g.tube(st.map((q) => P(q, o, base + H)), 0.035, far ? 4 : 6);
  g.use(M.paint, tone, 0.5);
  g.tube(st.map((q) => P(q, o, base + H * 0.55)), 0.018, 3);
  if (!far) g.tube(st.map((q) => P(q, o, base + H * 0.25)), 0.014, 3);
  for (const q of st) g.tube([P(q, o, base - 0.3), P(q, o, base + H)], 0.035, far ? 3 : 6, (i) => (i ? 1 : 0.6));
}

// ---------------------------------------------------------------- planting
export function makeFlora(atlases: Record<string, Cell>[]) {
  const C = atlases.map(forgiving), U = C[Leaf.Under], Hd = C[Leaf.Hedge];

  /** Dense low growth along a path. */
  const hedgeRun = (g: Geo, R: Rng, st: St[], o: number, base: number, w: number, H: number, far: boolean, tone: V, cells: Cell[]) => {
    const x = w / 2;
    g.use(M.leaf, [0.035 * tone[0], 0.06 * tone[1], 0.025 * tone[2]], 0);
    sweep(g, st, [[o - x * 0.8, base - 0.2, 0.3], [o - x * 0.85, base + H * 0.6, 0.7], [o - x * 0.6, base + H * 0.92, 1], [o + x * 0.6, base + H * 0.92, 1], [o + x * 0.85, base + H * 0.6, 0.7], [o + x * 0.8, base - 0.2, 0.3]], 1.5, true);
    for (const [q, d] of [[st[0], -1], [st[st.length - 1], 1]] as [St, number][]) g.quad(P(q, o - x * 0.8, base - 0.2), P(q, o + x * 0.8, base - 0.2), P(q, o + x * 0.6, base + H * 0.9), P(q, o - x * 0.6, base + H * 0.9), mul(q.f, d), 0.3, 0.9);
    for (let i = 0; i < st.length - 1; i++) {
      const A = st[i], B = st[i + 1], L = len(sub(B.o, A.o)), N = Math.ceil(L * (H * 1.6 + w) * (far ? 2.2 : 11));
      for (let k = 0; k < N; k++) {
        const t = R.next(), pick = R.next() * (H * 1.6 + w);
        let oo: number, h: number, n: V;
        if (pick < H) { oo = o - x * 0.95; h = pick; n = mul(A.out, -1); }
        else if (pick < H + w) { oo = o - x + (pick - H); h = H; n = UP; }
        else { oo = o + x * 0.95; h = H - (pick - H - w); n = A.out; }
        const p = mix(P(A, oo, base + h), P(B, oo, base + h), t), cell = far ? U['lod-cluster.deep0'] : R.pick(cells), s = far ? 0.85 : R.r(0.36, 0.5);
        const fc = norm(add(n, jit(R, 0.5))), d = norm(cross(fc, jit(R, 1))), N2 = norm(add(n, UP, 0.6)), ao = 0.4 + 0.6 * (h / H);
        g.c = mul(tone, R.r(0.8, 1.2));
        g.card(cell, add(p, d, -s * (0.5 - cell.pivot[1])), d, fc, s, () => N2, ao * 0.85, ao);
      }
    }
  };

  /** Reeds and cattails of the lake margin. */
  const reed = (H: number, c0: V, c1: V, heads: boolean): Plant => (g, R, o, k, far) => {
    const nrm = outward(lift(o, -0.5), 0.7), N = far ? 6 : 16;
    g.use(BLADE, c1);
    for (let i = 0; i < N; i++) {
      const az = i * 2.4 + R.r(-0.4, 0.4), v = R.r(0.75, 1.25), b = add(o, dirOf(az * 1.3, 0), R.r(0, 0.35) * k);
      const sp = arc(b, dirOf(az, R.r(1.15, 1.5)), H * k * R.r(0.6, 1.15), R.r(0.2, 0.9), far ? 2 : 3);
      g.ribbon(sp, norm(add(sideOf(az), UP, R.r(-0.4, 0.4))), (q) => (far ? 0.09 : 0.03) * k * (1 - q ** 2) + 0.004, null, nrm, { ao0: 0.3, ao1: 1, c0: mul(c0, v), c1: mul(c1, v) });
    }
    for (let i = 0; i < 2; i++) { g.c = [1.0, 1.0, 0.75]; g.card(U.turf1, lift(o, -0.05), UP, dirOf(i * 1.57 + R.next(), 0.15), H * k * 0.8, nrm, 0.3, 0.9, 0, 0, 0.9); }
    if (heads && !far) for (let i = 0; i < 4; i++) {
      const az = R.r(0, 6.28), b = add(o, dirOf(az, 0), 0.2), top = add(lift(b, H * k * R.r(0.95, 1.2)), dirOf(az, 0), 0.15);
      g.use(PLAIN, [0.1, 0.11, 0.05]).tube([b, top], 0.01, 3, (j) => 0.4 + j * 0.6);
      g.use(PLAIN, [0.13, 0.07, 0.035]).tube([lift(top, -0.28), lift(top, -0.05)], 0.03, 5);
    }
  };
  /** Papyrus: tall stems with burst heads. */
  const papyrus: Plant = (g, R, o, k, far) => {
    const nrm = outward(lift(o, 0.3), 0.7), N = far ? 4 : 9;
    for (let i = 0; i < N; i++) {
      const az = i * 2.4 + R.next(), sp = arc(add(o, dirOf(az, 0), 0.1), dirOf(az, R.r(1.2, 1.5)), R.r(1.1, 1.8) * k, 0.15, 2), top = sp[2];
      g.use(PLAIN, [0.07, 0.12, 0.04]).tube(sp, 0.015, 3, (j) => 0.4 + j * 0.3);
      g.use(BLADE, [0.14, 0.2, 0.06]);
      for (let j = 0; j < (far ? 4 : 9); j++) { const b = j * 2.4; g.ribbon(arc(top, dirOf(b, R.r(-0.1, 1.2)), 0.32 * k, 0.8, 2), sideOf(b), (q) => (far ? 0.06 : 0.022) * (1 - q * 0.7), null, nrm, { ao0: 0.7, ao1: 1 }); }
    }
  };
  /** Fuller bromeliad with a coloured heart. */
  const brom = (c0: V, c1: V, heart: V): Plant => (g, R, o, k, far) => {
    const nrm = outward(lift(o, -0.3 * k), 0.8), N = far ? 6 : 13, a0 = R.r(0, 6);
    g.use(BLADE, c1);
    for (let i = 0; i < N; i++) {
      const az = a0 + i * 2.4, t = i / N, v = R.r(0.85, 1.15), inner = t < 0.4;
      const sp = arc(o, dirOf(az, 1.35 - t * 1.0), 0.55 * k * (0.65 + 0.5 * t), 0.5 + t * 0.9, far ? 2 : 3);
      g.ribbon(sp, sideOf(az), (q) => 0.075 * k * (far ? 1.5 : 1) * (0.8 + 0.4 * Math.sin(q * 2.5 + 0.3)) * (1 - q ** 3) + 0.004, null, nrm, { ao0: 0.4, ao1: 1, c0: mul(inner ? heart : c0, v), c1: mul(inner ? mix(heart, c1, 0.5) : c1, v) });
    }
  };
  /** Curtain of trailing growth hanging from a to b, facing `n`. */
  const curtain = (g: Geo, R: Rng, a: V, b: V, n: V, L: number, far: boolean, ph = 0) => {
    const W = len(sub(b, a)), f = norm(sub(b, a)), N2 = norm(add(n, UP, 0.7));
    const lenAt = (t: number) => L * clamp(0.55 + 0.35 * Math.sin((t * W + ph) * 0.8) + 0.2 * Math.sin((t * W + ph) * 2.1 + 1), 0.15, 1.1);
    // A dark backing so the growth reads as one mass.
    g.use(M.leaf, [0.03, 0.05, 0.02], 0);
    const K = Math.ceil(W / 0.5), i0 = g.count;
    for (let i = 0; i <= K; i++) { const t = i / K, p = mix(a, b, t), l = lenAt(t) * 0.6; g.vert(add(lift(p, 0.05), n, 0.02), N2, t * W, 0, 0.8); g.vert(add(lift(p, -l), n, 0.04), N2, t * W, l, 0.4); }
    g.grid(i0, K + 1, 2);
    const cells = [U.deep0, Hd.murraya0, Hd.murraya1, U.gold0, Hd.duranta1, U.broad0];
    const N = Math.ceil(W * (far ? 3 : 22));
    for (let i = 0; i < N; i++) {
      const t = R.next(), l = lenAt(t), v = R.next() ** 1.3, p = add(lift(mix(a, b, t), 0.15 - v * l), n, 0.08 + 0.2 * (1 - v) * R.next());
      const cell = far ? U['lod-cluster.deep0'] : R.pick(cells), s = far ? 0.8 : R.r(0.4, 0.6) * (1 - v * 0.3);
      g.c = mul([1.05, 1.15, 0.9], R.r(0.8, 1.2));
      const ao = 1 - 0.45 * v;
      g.card(cell, p, norm(add([0, -1, 0], f, R.r(-0.5, 0.5))), norm(add(n, jit(R, 0.5))), s, () => N2, ao, ao * 0.85);
    }
    if (!far) for (let i = 0; i < W * 6; i++) {
      const t = R.next(), l = lenAt(t) * R.r(0.9, 1.35), p = add(mix(a, b, t), n, 0.12), v = R.r(0.75, 1.25);
      g.use(BLADE, [0.1, 0.16, 0.04]).ribbon([lift(p, -l * 0.3), add(lift(p, -l * 0.7), n, 0.06), add(lift(p, -l), f, R.r(-0.1, 0.1))], f, (q) => 0.035 * (1 - q * 0.8) + 0.005, null, () => N2, { ao0: 0.8, ao1: 0.6, c0: mul([0.1, 0.16, 0.04], v), c1: mul([0.08, 0.13, 0.03], v) });
    }
  };
  /** Climbers wound along a path of points. */
  const climber = (g: Geo, R: Rng, pts: V[], n: V, far: boolean, amt = 1) => {
    const cells = [U.deep0, Hd.murraya0, Hd.murraya1, U.gold0, Hd.boug0, U.broad0], N2 = norm(add(n, UP, 0.8));
    for (let i = 0; i < pts.length - 1; i++) {
      const L = len(sub(pts[i + 1], pts[i])), K = Math.ceil(L * amt * (far ? 1.5 : 9));
      for (let k = 0; k < K; k++) {
        const p = add(mix(pts[i], pts[i + 1], R.next()), jit(R, 0.3)), cell = far ? U['lod-cluster.deep0'] : R.pick(cells), s = far ? 0.9 : R.r(0.45, 0.7);
        const fc = norm(add(n, jit(R, 0.9))), d = norm(cross(fc, jit(R, 1)));
        g.c = mul([1.05, 1.12, 0.95], R.r(0.8, 1.2));
        g.card(cell, add(p, d, -s * (0.5 - cell.pivot[1])), d, fc, s, () => N2, 0.6, 0.95);
      }
    }
  };
  /** Flowering shrub. */
  const bloom = (cells: Cell[], farC: Cell, r: number, h: number): Plant => (g, R, o, k, far) => {
    const c = lift(o, h * k * 0.45), nrm = outward(lift(o, h * k * 0.1), 0.6), N = far ? 5 : 14, ph = R.r(0, 6);
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / N) * 1.3, a = i * 2.4 + ph, q = Math.sqrt(Math.max(0, 1 - y * y)), u: V = [Math.cos(a) * q, y, Math.sin(a) * q];
      const p = add(c, [u[0] * r * k * 0.85, u[1] * h * k * 0.5, u[2] * r * k * 0.85]), cell = far ? farC : R.pick(cells), s = (far ? 1.0 : 0.6) * k;
      const fc = norm(add(add(u, jit(R, 0.5)), UP, 0.3)), d = norm(cross(fc, jit(R, 1))), ao = 0.4 + 0.6 * clamp((p[1] - o[1]) / (h * k));
      g.c = mul([1.1, 1.1, 1.1], R.r(0.85, 1.15));
      g.card(cell, add(p, d, -s * (0.5 - cell.pivot[1])), d, fc, s, nrm, ao * 0.8, ao);
    }
  };
  const plants: Record<string, Plant> = {
    papyrus,
    reed: reed(1.5, [0.04, 0.06, 0.02], [0.15, 0.16, 0.06], true),
    sedge: reed(1.0, [0.035, 0.06, 0.02], [0.11, 0.15, 0.05], false),
    bromR: brom([0.07, 0.1, 0.03], [0.16, 0.19, 0.06], [0.26, 0.07, 0.04]),
    bromG: brom([0.06, 0.1, 0.03], [0.2, 0.24, 0.07], [0.3, 0.2, 0.04]),
    boug: bloom([Hd.boug0, Hd.boug1, Hd.murraya0], Hd['lod-cluster.boug0'], 0.6, 0.9),
    ixO: bloom([Hd.ixora0, U.deep0], U['lod-cluster.ixO0'], 0.5, 0.7),
  };
  /** Low massed planting along a bed, with drifts of colour. */
  const gold: [V, Cell[]] = [[1.15, 1.2, 0.85], [Hd.duranta0, Hd.duranta1, U.gold0]], green: [V, Cell[]] = [[1.05, 1.15, 0.95], [Hd.murraya0, Hd.murraya1, U.deep0]];
  const wine: [V, Cell[]] = [[1.1, 1.0, 1.05], [Hd.phyl0, Hd.phyl1]], deep: [V, Cell[]] = [[1.0, 1.12, 0.95], [U.deep0, U.broad0, Hd.murraya0]];
  const bloomK: [V, Cell[]] = [[1.1, 1.1, 1.05], [Hd.ixora0, Hd.ixora1, U.deep0]];
  const palettes: Record<string, [V, Cell[]][]> = { malay: [gold, green, [[1.2, 1.2, 0.8], [U.gold0, Hd.duranta1]], wine, deep], forest: [green, deep, wine, green, gold], plaza: [deep, bloomK, gold, green, wine] };
  const massRun = (g: Geo, R: Rng, st: St[], o: number, base: number, w: number, H: number, far: boolean, pal = 'malay', k2?: (s: number) => number) => {
    const kinds = palettes[pal];
    for (let i = 0, k = Math.floor(R.r(0, 5)); i < st.length - 1; i += 3, k++) {
      const [tone, cells] = kinds[k % kinds.length];
      hedgeRun(g, R, st.slice(i, i + 4), o, base, w, H * R.r(0.8, 1.15) * (k2 ? k2(st[Math.min(st.length - 1, i + 1)].s) : 1), far, tone, cells);
    }
  };
  /** The same growth filling a free-form bed. */
  const massBed = (g: Geo, R: Rng, b: Bed, h: number, inset: number, H: number, far: boolean, pal: string, k2?: (u: number) => number) => {
    const n = Math.max(3, Math.round(b.L / 1.5)), st: St[] = [];
    let w = 0;
    for (let i = 0; i <= n; i++) {
      const u = 0.04 + (0.92 * i) / n, a = b.at(u, 0), c = b.at(u, 1), out = norm([c[0] - a[0], 0, c[2] - a[2]]);
      st.push({ s: u * b.L, o: b.at(u, 0.5), out, f: [out[2], 0, -out[0]], g: () => 0 }); w += b.depth(u);
    }
    w = Math.max(0.3, w / (n + 1) - inset * 2);
    massRun(g, R, st, 0, h, w, H, far, pal, k2 && ((s) => k2(s / b.L)));
  };
  return { plants, massRun, massBed, curtain, climber };
}
