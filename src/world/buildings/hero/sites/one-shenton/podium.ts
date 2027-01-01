import { hashStr, Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { at, LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';
import { coat, face, ivy, lamp, shade, shrub, spandrel } from './kit';
import type { K } from './kit';
import { box, CP, DECK, F, FASCIA, G, M, P, PODIUM, ring, SOFFIT, W } from './plan';
import { club, lens, T1, T2 } from './tower';

const EDGES = PODIUM.map((a, i) => F(a, PODIUM[(i + 1) % PODIUM.length]));
const INNER = 1.6, OPEN0 = CP - 1.0;
const MESHES: HeroSurface[] = ['#8a8070', '#857c6d', '#8f8676', '#827a6c'].map((tint, i) => ({ ...M.mesh, tint: tint as Hex, rough: 0.55 + i * 0.05, wear: 0.12 + i * 0.06 }));
const CARPARK: HeroSurface = { ...coat('#4a4540', 0.9), glow: 0.06, glowColor: '#ffd8a8' };

/** One bay of the stainless mesh screen over the carpark. */
function bay(m: HeroMesh, v: number, closed: boolean) {
  const w = 2.6;
  return m.module(`mesh${v}${+closed}`, (q) => {
    const top = closed ? CP : OPEN0, e = 0.012;
    q.use(MESHES[v]); q.box(LOCAL, e, e, -0.12, w - e, top - e, 0, 1 | 16 | 32);
    q.use(M.frame);
    q.box(LOCAL, -0.04, 0, -0.15, 0.04, CP, 0.06, 13);
    q.box(LOCAL, 0, -0.05, -0.15, w, 0.05, 0.08, 49);
    if (!closed) {
      q.box(LOCAL, 0, OPEN0 - 0.05, -0.15, w, OPEN0 + 0.05, 0.08, 49);
    }
  });
}

const SLAT: HeroSurface = { ...coat('#8c8274', 0.55), metal: 0.4, wear: 0.1 };
/** Bay of gold horizontal slats near the south-west end. */
function slats(m: HeroMesh) {
  return m.module('slats', (q) => {
    q.use(SLAT);
    for (let y = 0.1; y < CP - 0.1; y += 0.38) q.box(LOCAL, 0, y, -0.25, 2.6, y + 0.16, 0.05, 49);
    q.use(M.frame); q.box(LOCAL, -0.04, 0, -0.3, 0.04, CP, -0.2, 13);
  });
}
const slatted = (ei: number, s: number, len: number) => (ei === 0 && s > len - 34) || ei === 1;

function carpark(k: K) {
  const { m, lod, g } = k, y0 = g + FASCIA, y1 = g + DECK;
  EDGES.forEach((f, ei) => {
    const rear = ei === 1 || ei === 2, len = f.len;
    // Fascia over the colonnade.
    m.use(M.mesh2); m.rect(f, 0, g + SOFFIT, len, y0);
    if (!lod) {
      m.use(M.frame);
      const n = Math.max(1, Math.round(len / 2.6));
      for (let i = 0; i < n; i++) { const s = (i * len) / n; m.box(f, s - 0.05, g + SOFFIT, 0, s + 0.05, y0, 0.1, 13); }
      for (const h of [0.8, 1.6]) m.box(f, 0, g + SOFFIT + h - 0.06, 0, len, g + SOFFIT + h + 0.06, 0.1, 49);
      m.box(f, 0, g + SOFFIT - 0.08, -0.4, len, g + SOFFIT + 0.06, 0.1, 49);
    }
    if (lod) {
      const cut = ei === 0 ? len - 34 : ei === 1 ? 0 : len;
      if (cut < len) { m.use({ mat: 'louvre', tint: '#7c7468', metal: 0.3 }); m.rect(f, cut, y0, len, y1); }
      if (cut > 0) for (let r = 0; r < 6; r++) {
        const y = y0 + r * CP;
        m.use(M.mesh); m.rect(f, 0, y, cut, y + OPEN0);
        m.use(CARPARK); m.rect(f, 0, y + OPEN0, cut, y + CP);
      }
      return;
    }
    // Deck edges and the dark interior behind the screen.
    const D = ei === 3 || ei === 4 ? 0.5 : INNER;
    m.use(CARPARK); m.rect(f, -0.2, y0, len + 0.2, y1, -(D > 1 ? D + 4 : D));
    const n = Math.max(1, Math.round(len / 2.6)), w = len / n;
    for (let r = 0; r < 6; r++) {
      const y = y0 + r * CP;
      m.use(coat('#6e6a64', 0.9));
      const deep = D > 1 ? D + 4 : D;
      m.quad(at(f, -0.3, y + OPEN0, -0.1), at(f, len + 0.3, y + OPEN0, -0.1), at(f, len + 0.3, y + OPEN0, -deep), at(f, -0.3, y + OPEN0, -deep));
      m.quad(at(f, -0.3, y + CP, -deep), at(f, len + 0.3, y + CP, -deep), at(f, len + 0.3, y + CP, -0.1), at(f, -0.3, y + CP, -0.1));
      for (let i = 0; i < n; i++) {
        const s = i * w, grp = Math.floor(i / 4);
        // Long faces alternate open strips with fully screened panels; the top row is closed.
        const closed = r === 5 || (ei < 3 && (grp + (r >> 1)) % 4 === 1) || ei === 3;
        const hv = hashStr(`m${ei}:${i}:${r}`) % 4;
        if (slatted(ei, s, len)) m.place(slats(m), f, s, y, 0, { scale: [w / 2.6, 1, 1] });
        else if (rear) {
          m.use(MESHES[hv]); m.rect(f, s, y, s + w, y + (closed ? CP : OPEN0));
          m.use(M.frame); m.rect(f, s - 0.06, y, s + 0.06, y + CP, 0.06);
        } else m.place(bay(m, hv, closed), f, s, y, 0, { scale: [w / 2.6, 1, 1] });
      }
      if (D > 1) for (let s = 4; s < len - 2; s += 8) {
        m.use(coat('#5e5a54', 0.9)); m.box(f, s - 0.4, y + OPEN0, -D - 1, s + 0.4, y + CP, -D - 0.2, 13);
        if (!rear && (Math.round(s) + r) % 3) { m.use(lamp('#ffe6c4', 0.8)); m.box(f, s + 2.5, y + CP - 0.1, -3.2, s + 4, y + CP, -3, 33); }
      }
    }
  });
}

/** Creeper over the north corner, thinning along the lower Shenton Way bays and leaving the carpark strips partly open. */
function creepers(k: K) {
  const { lod, g } = k, r = new Rng(2011);
  if (lod === 2) return;
  const step = lod ? 1.7 : 1.05;
  const noise = (s: number, y: number) => 0.5 + 0.25 * Math.sin(s * 0.45 + y * 0.3) + 0.25 * Math.sin(s * 0.21 - y * 0.8 + 1.3);
  const grow = (f: HeroFrame, s: number, u: number, cover: number, top: number) => {
    for (let y = FASCIA - 0.3; y < top; y += step * 0.85) {
      const row = ((y - FASCIA + CP) % CP), open = row > OPEN0 + 0.2;
      const edge = Math.min(1, (top - y) / 4);
      const p = cover * (0.45 + 0.9 * noise(u, y)) * (0.4 + 0.6 * edge) * (open ? 0.55 : 1);
      if (!r.chance(Math.min(0.95, p))) continue;
      ivy(k, f, s + r.range(-0.35, 0.35), g + y + r.range(-0.25, 0.25), 0.16 + r.range(0, 0.12), step * r.range(0.9, 1.25), r, 0.8);
    }
  };
  const f = EDGES[0];
  for (let s = 0; s < 56; s += step) {
    const fall = Math.max(0, (s - 16) / 40);
    grow(f, s, s, 0.95 - fall * 0.5, s < 16 ? DECK : FASCIA + 4 + 16.5 * (1 - fall) ** 1.3 + 2 * Math.sin(s * 0.5));
  }
  // Strands hanging over the fascia.
  for (let s = 0; s < 44; s += 1.6) if (r.chance(0.45)) ivy(k, f, s, g + FASCIA - r.range(0.6, 1.5), 0.2, 0.6, r, 1.7);
  let u = 0;
  for (let e = EDGES.length - 1; e > EDGES.length - 5; e--) {
    const q = EDGES[e];
    for (let s = 0.3; s < q.len; s += step) { const back = u + q.len - s; grow(q, s, -back, 0.9 - back * 0.05, DECK - back * 0.6); }
    u += q.len;
  }
}

/** Tall thin "ONE" letters over "SHENTON" on the Boon Tat end. */
export function logo(k: K, f: HeroFrame, c: number, y: number, h: number, d: number, glow: number) {
  const m = k.m, w = h * 0.36, gap = h * 0.42, t = h * 0.07, x0 = c - (3 * w + 2 * gap) / 2;
  const gold: HeroSurface = { mat: 'emissive', tint: '#c8a860', glow, glowColor: '#ffc860', rough: 0.5 };
  m.use(gold);
  const bar = (a: number, b: number, p: number, q: number) => m.box(f, a, y + b, d - 0.1, p, y + q, d, k.lod ? 1 : 61);
  // O
  bar(x0, t, x0 + t, h - t); bar(x0 + w - t, t, x0 + w, h - t); bar(x0 + t * 0.6, 0, x0 + w - t * 0.6, t); bar(x0 + t * 0.6, h - t, x0 + w - t * 0.6, h);
  // N
  const n = x0 + w + gap;
  bar(n, 0, n + t, h); bar(n + w - t, 0, n + w, h);
  m.quad(at(f, n + w - t * 1.2, y, d), at(f, n + w, y, d), at(f, n + t * 1.2, y + h, d), at(f, n, y + h, d));
  // E
  const e = n + w + gap;
  bar(e, 0, e + t, h); bar(e, 0, e + w, t); bar(e, h / 2 - t / 2, e + w * 0.85, h / 2 + t / 2); bar(e, h - t, e + w, h);
  const sw = 3 * w + 2 * gap;
  m.sign(f, c - sw / 2, y - h * 0.75, c + sw / 2, y - h * 0.4, d, { text: 'S H E N T O N', color: '#f0ece0', glow: glow * 0.8, weight: 500 });
}

function signage(k: K) {
  // Flat backing across the middle of the bowed end.
  const f = F([0.2, -20], [0.2, -6]);
  k.m.use(coat('#3a3630', 0.7));
  if (k.lod < 2) for (const y of [20.2, 23.4]) k.m.box(f, 4.5, k.g + y, -1.4, 11.5, k.g + y + 0.12, 0.35, 49);
  logo(k, f, 8, k.g + 19.6, 4.4, 0.45, 1.2);
}

function pool(k: K, pts: Vec2[], y: number) {
  const m = k.m, R = ring(pts);
  m.use(M.water); m.cap(R, y + 0.08);
  if (k.lod) return;
  pts.forEach((a, i) => {
    const f = F(a, pts[(i + 1) % pts.length]);
    m.use({ mat: 'granite', tint: '#5a5c5e', detail: 0.5 }); m.box(f, -0.2, y, 0, f.len + 0.2, y + 0.16, 0.45, 1 | 2 | 16);
  });
}

/** "one" laid into the floor of the lap pool. */
function poolLetters(k: K, y: number) {
  const m = k.m;
  if (k.lod === 2) return;
  m.use({ mat: 'spandrel', tint: '#9ccce0', rough: 0.16, glow: 0.3, glowColor: '#b0dcf0' });
  const h = 3.6, w = 1.7, t = 0.4, d0 = -7.6;
  const b = (s: number, v: number, s1: number, v1: number) => m.cap(box(s, d0 + v, s1, d0 + v1), y + 0.12);
  b(36, 0, 36 + t, h); b(36 + w - t, 0, 36 + w, h); b(36, 0, 36 + w, t); b(36, h - t, 36 + w, h);
  b(42, 0, 42 + t, h); b(42 + w - t, 0, 42 + w, h); b(42, h - t, 42 + w, h);
  b(48, 0, 48 + t, h); b(48, 0, 48 + w, t); b(48, h / 2, 48 + w, h / 2 + t); b(48, h - t, 48 + w, h); b(48 + w - t, h / 2, 48 + w, h);
}

function hedge(k: K, s0: number, d0: number, s1: number, d1: number, y: number, h: number, r: Rng) {
  const m = k.m;
  if (k.lod === 2) return;
  m.use(M.hedge); m.prism(box(s0, d0, s1, d1), y, y + h);
  if (k.lod) return;
  const along = s1 - s0 > d1 - d0, L = along ? s1 - s0 : d1 - d0;
  for (let u = 0.6; u < L; u += 1.6) { const p = along ? P(s0 + u, (d0 + d1) / 2) : P((s0 + s1) / 2, d0 + u); shrub(k, p[0], y + h - 0.35, p[1], 0.7, r); }
}

function lounger(m: HeroMesh) {
  return m.module('lounger', (q) => {
    q.use(coat('#4a4038', 0.8)); q.box(LOCAL, -0.35, 0.2, -1, 0.35, 0.3, 1, 31);
    q.use({ mat: 'fabric', tint: '#cfc8b8' }); q.box(LOCAL, -0.32, 0.3, -0.4, 0.32, 0.4, 0.98, 31);
    face(q, [[-0.32, 0.4, -0.4], [0.32, 0.4, -0.4], [0.32, 0.85, -0.95], [-0.32, 0.85, -0.95]], [0, 1, 1]);
  });
}

function roofDeck(k: K) {
  const { m, lod, g } = k, y = g + DECK, r = new Rng(88), R = ring(PODIUM);
  m.use(M.paving); m.cap(R, y);
  // Lap pool along Shenton Way and leisure pool on the far side.
  pool(k, [[17, -2.2], [66, -2.2], [66, -6.2], [57, -6.2], [56, -9.6], [33, -9.6], [31, -7.4], [17, -7.4]], y);
  poolLetters(k, y);
  pool(k, [[38, -19.5], [54, -19], [58, -22], [58, -26.5], [38, -26.5]], y);
  club(k, T1, -8.2, -26.5);
  club(k, T2, -7.2, -22);
  // Bridge lounge between the clubhouses.
  const [A, B] = lens(T1.s1 - 3, T2.s0 + 3, -15.5, 1.8, 2.6, lod ? 4 : 8);
  for (const line of [A, B]) for (let i = 0; i + 1 < line.length; i++) {
    const f = F(line[i], line[i + 1]);
    m.pane(f, 0, y, f.len, y + 3.6, 0, { room: 'lobby', tint: '#6a6048', lit: 0.8, kelvin: 2800, reflect: 0.3, seed: 600 + i, bars: [2, 1], frameColor: '#8a7a60' });
  }
  m.use(M.white); m.cap(ring([...A, ...B]), y + 3.6);
  // Lawn and cabanas at the south-west end.
  m.use({ mat: 'foliage', tint: '#56683a', ao: 1.4, detail: 0.6, rough: 0.9 }); m.cap(box(86, -23, 95.5, -10), y + 0.06);
  m.use(M.terrace); m.cap(box(78, -21, 84, -12), y + 0.06);
  hedge(k, 38, -19, 54, -18.4, y, 1.2, r);
  hedge(k, 33, -12.4, 56, -11.2, y, 1.0, r);
  hedge(k, 17, -1.6, 66, -0.8, y, 0.9, r);
  hedge(k, 96, -29, 97, -1.5, y, 1.4, r);
  hedge(k, 8, -29.6, 36, -28.8, y, 1.0, r);
  if (lod === 2) return;
  for (let i = 0; i < 4; i++) {
    const s = 83 + i * 3.4;
    m.use(M.white); m.box(G, s, y + 2.6, -28.5, s + 2.6, y + 2.8, -25.8, 63);
    if (!lod) {
      for (const [a, b] of [[0, -28.5], [2.5, -28.5], [0, -25.9], [2.5, -25.9]]) m.box(G, s + a, y, b, s + a + 0.1, y + 2.6, b + 0.1, 15);
      m.use({ mat: 'fabric', tint: '#b8b0a0' }); m.box(G, s + 0.4, y, -28.2, s + 2.2, y + 0.45, -26.4, 31);
    }
  }
  for (const [s, d] of [[4, -10], [4.5, -20], [40, -11.8], [50, -11.8], [70, -26], [76, -27], [94, -6], [68, -3]] as Vec2[]) { const p = P(s, d); shade(k, p[0], y, p[1], r.range(4, 5.5), r); }
  if (!lod) {
    for (let i = 0; i < 7; i++) m.place(lounger(m), G, 40 + i * 1.6 + r.range(-0.15, 0.15), y, -28 + r.range(-0.1, 0.1));
    for (let i = 0; i < 5; i++) if (i !== 3) m.place(lounger(m), G, 70.5 + i * 1.8, y, -3.6 + r.range(-0.1, 0.1));
  }
  // Pergola around the roof edge.
  EDGES.forEach((f, ei) => {
    if (ei === 3) return;
    const n = Math.max(1, Math.round(f.len / 3)), w = f.len / n;
    m.use(M.white);
    m.box(f, -0.1, y + 3, -0.5, f.len + 0.1, y + 3.25, -0.3, lod ? 1 : 63);
    if (!lod) m.box(f, -0.1, y + 3, -2.4, f.len + 0.1, y + 3.2, -2.25, 63);
    for (let i = 0; i < n; i++) {
      const s = i * w;
      m.box(f, s, y, -0.48, s + 0.14, y + 3, -0.34, lod ? 1 : 15);
      if (!lod) for (let j = 0; j < 4; j++) { const q = s + (j * w) / 4; m.box(f, q, y + 3.25, -2.5, q + 0.08, y + 3.4, -0.25, 61); }
    }
    if (!lod) { m.use({ mat: 'glass-clear', tint: '#9aa8ac', frost: 0.1 }); m.rect(f, 0, y, f.len, y + 1.2, -0.2); }
    else m.pane(f, 0, y, f.len, y + 1.1, -0.2, spandrel('#5a6468', ei, 0.4));
  });
  if (!lod) for (const s of [25, 45, 62]) m.light({ pos: W(s, -4, y + 1), color: '#a0c8d0', intensity: 0.4, range: 10, spill: false });
}

export function podium(k: K) { carpark(k); creepers(k); signage(k); roofDeck(k); }
