// The Esplanade powerhouse: a pink stone base with louvres and shutters under framed mesh screens.
import { ALL, B, F, L, R, T, bearing, edges, type Frame, type Mesh } from './mesh';
import { WARM, glow, hedge } from './parts';
import { C, K } from './plan';
import { PLANT } from './site';

/** Layout of the lower bays on each face, left to right seen from outside. */
const BAYS: Record<string, string> = { e: 'dldllsl', n: 'sldlll', w: 'ldllldl', s: 'llllll' };

function lowerBay(m: Mesh, f: Frame, kind: string, s0: number, s1: number, head: number) {
  const d = m.near ? -0.35 : 0.03;
  const open = (k: number, c: string, a: number, y0: number, b: number, y1: number, e = 0) => {
    m.panel(f, k, c, a, y0, b, y1, d, e);
    if (m.near) m.use(K.stone, C.stone, 0, 0, 0, 0.8).reveal(f, a, y0, b, y1, d, 0, L | R | B | (y0 > 0.1 ? T : 0));
  };
  const wall = (a: number, y0: number, b: number, y1: number) => { if (m.near) m.use(K.stone, C.stone, f.len / bays(f), head - 0.1, 1).rect(f, a, y0, b, y1); };
  if (kind === 's') { open(K.shutter, C.shutter, s0, 0, s1, head); return; }
  if (kind === 'l') { open(K.louvre, C.louvre, s0, 0.5, s1, head, 0.05); wall(s0, -1.5, s1, 0.5); return; }
  // transom louvre over a service door
  open(K.louvre, C.louvre, s0, head - 1.3, s1, head, 0.05);
  wall(s0, head - 1.7, s1, head - 1.3);
  const c = (s0 + s1) / 2, w = Math.min(1.3, (s1 - s0) / 2 - 0.5);
  open(K.door, C.door, c - w, 0, c + w, head - 1.7);
  wall(s0, -1.5, c - w, head - 1.7); wall(c + w, -1.5, s1, head - 1.7);
  if (m.near) m.use(K.lamp, [1.2, 0.85, 0.5], 1.2).box(f, c - 0.25, head - 1.65, 0, c + 0.25, head - 1.5, 0.15);
}
const bays = (f: Frame) => Math.max(3, Math.round(f.len / 5.2));

export function powerhouse(m: Mesh, H: number) {
  m.zone = 2;
  const ring = PLANT.ring, head = 5.0, c1 = 5.15, c2 = 7.4, m0 = H * 0.52, m1 = H - 0.7;
  const fs = edges(ring);
  for (const f of fs) {
    const br = bearing(f), key = br > 45 && br < 135 ? 'e' : br < 225 && br >= 135 ? 's' : br >= 225 && br < 315 ? 'w' : 'n';
    const n = bays(f), w = f.len / n, pier = 0.8;
    // The fixtures sit on the bay centres, which is where the shader puts its cones.
    const stone = () => m.use(K.stone, C.stone, w, head - 0.1, 1).light(0);
    if (m.near) {
      for (let i = 0; i < n; i++) {
        const a = i * w, b = a + w;
        stone().rect(f, a, -1.5, a + pier, c1); stone().rect(f, b - pier, -1.5, b, c1); stone().rect(f, a + pier, head, b - pier, c1);
        lowerBay(m, f, BAYS[key][i % BAYS[key].length], a + pier, b - pier, head);
      }
      stone().rect(f, 0, c1, f.len, H);
    } else {
      stone().rect(f, 0, -1.5, f.len, H);
      for (let i = 0; i < n; i++) lowerBay(m, f, BAYS[key][i % BAYS[key].length], i * w + pier, (i + 1) * w - pier, head);
    }
    if (m.lod < 2) {
      m.use(K.metal, C.course, 0.9, 1);
      for (const y of [c1, c2]) m.rect(f, 0, y, f.len, y + 0.16, 0.05);
      if (key === 'n' || key === 'e') hedge(m, f, 1, f.len - 1, 0, 1.0, 2.0, 0.9);
      m.use(K.stone, C.stoneDark).box(f, -0.1, H - 0.3, -0.4, f.len + 0.1, H + 0.15, 0.1, F | T | B);
    }
    if (m.near) for (let i = 0; i < n; i++) {
      const s = (i + 0.5) * w;
      m.use(K.metal, C.dark).box(f, s - 0.18, head + 0.35, 0, s + 0.18, head + 0.55, 0.6);
      m.use(K.lamp, [1.2, 0.9, 0.6], 1.6).box(f, s - 0.14, head + 0.28, 0.25, s + 0.14, head + 0.36, 0.58, B | F | L | R);
    }
    // Upper screens.
    const ns = Math.max(3, Math.round(f.len / 6.2)), sw = (f.len - 0.8) / ns, gap = 0.35, off = m.lod === 2 ? 0.05 : 0.45;
    for (let i = 0; i < ns; i++) {
      const a = 0.4 + i * sw + gap / 2, b = a + sw - gap;
      m.use(K.mesh, C.frame, b - a, m1 - m0, 3).light((p) => glow(WARM, 0.22 * Math.max(0, 1 - (p[1] - m0) / (m1 - m0)) + 0.04));
      m.rect(f, a, m0, b, m1, off, [0, 0, b - a, m1 - m0]);
      m.light(0);
      if (m.lod < 2) {
        m.use(K.metal, C.frame, 0.5).box(f, a, m0, 0, b, m1, off, L | R | T | B);
        if (m.near) {
          m.box(f, a, m0, off, b, m0 + 0.14, off + 0.08, F | T | B); m.box(f, a, m1 - 0.14, off, b, m1, off + 0.08, F | T | B);
          for (let k = 0; k <= 3; k++) { const s = Math.min(Math.max(a + ((b - a) * k) / 3, a + 0.07), b - 0.07); m.box(f, s - 0.06, m0, off, s + 0.06, m1, off + 0.08, F | L | R); }
        }
      }
    }
  }
  m.light(0);
  // Roof: weathered deck, with a slatted pergola over the northern two thirds.
  m.use(K.roof, C.roof).cap(ring, H);
  if (m.lod === 2) return;
  const north = fs.find((f) => bearing(f) < 45 || bearing(f) > 315) ?? fs[0];
  const g = north;
  const depth = Math.max(...fs.map((f) => f.len));
  const y = H + 0.9, d0 = -depth * 0.68, d1 = -1.5;
  m.use(K.metal, C.frame, 0.5);
  if (m.near) {
    for (let d = d0; d < d1; d += 1.1) m.box(g, 1.5, y, d, g.len - 1.5, y + 0.3, d + 0.35, F | 2 | T);
    for (let s = 1.5; s <= g.len - 1.4; s += (g.len - 3.3) / 4) m.box(g, s, H, d0, s + 0.3, y, d1, ALL);
  } else m.use(K.metal, '#9a978c', 0.6).box(g, 1.5, y, d0, g.len - 1.5, y + 0.3, d1, ALL);
}
