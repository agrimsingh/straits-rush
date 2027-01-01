import { clipRing, inset, orient, Rng } from '../../../core/geom';
import type { Hex, Vec2 } from '../../../core/types';
import { at, frameOn } from '../../api';
import type { HeroFrame, HeroRoom, HeroSurface } from '../../api';
import { ALL, band, coat, face, frames, lamp, ledge, lit, panels, pier, post, rectRing, S, shrub, tan, tree, walls, xz } from './kit';
import type { K } from './kit';
import { PODIUM } from './tower';

const P: Vec2[] = [[-105.7, -217.5], [-68.9, -215.2], [-73.5, -167.2], [-72.1, -166.9], [-68.6, -177.1], [-66.2, -178.4], [-53.4, -217.9], [-50.1, -218.1], [-47.5, -256.1], [-55.8, -257.3], [-104.1, -234.4]];
const MAIN: Vec2[] = orient([P[0], P[1], P[6], P[7], P[8], P[9], P[10]]);
const TAIL: Vec2[] = orient([P[1], P[2], P[3], P[4], P[5], P[6]]);
const fN = frameOn(P[9], P[10]), fNE = frameOn(P[8], P[9]), fE = frameOn(P[7], P[8]), fW = frameOn(P[10], P[0]);
const COLH = 5.6, REC = 4.6, NB = 5, BW = 8.6, WEST = NB * BW; // screened bays end at 43 m

function column(k: K, p: Vec2, y0: number, y1: number, r = 0.75) {
  const { m, lod } = k;
  m.use(S.col); m.cyl(p[0], p[1], r, y0, y1, [20, 10, 6][lod], r, false);
  if (lod) return;
  m.use(S.joint);
  for (let y = y0 + 1.6; y < y1 - 0.3; y += 1.6) m.cyl(p[0], p[1], r + 0.006, y, y + 0.018, 20, r + 0.006, false);
  // Vertical cladding joints.
  for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.4, c = Math.cos(a), s = Math.sin(a), f: HeroFrame = { o: [p[0] + c * (r + 0.005) - s * 0.01, p[1] + s * (r + 0.005) + c * 0.01], t: [s, -c], n: [c, s], len: 0.02 }; m.rect(f, 0, y0 + 0.15, 0.02, y1); }
  m.use(S.dark); m.cyl(p[0], p[1], r + 0.03, y0, y0 + 0.15, 20);
}

/** Mesh screen with staggered fins in a wave. */
function screen(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, seed: number) {
  const { m, lod } = k;
  if (lod === 2) { m.use(S.screen); m.rect(f, s0, y0, s1, y1, 0.05); return; }
  m.use(S.void); m.rect(f, s0, y0, s1, y1, -0.9);
  m.use(S.screen); m.box(f, s0, y0, -0.1, s1, y1, 0, lod ? 1 : 61);
  const n = 7, w = (s1 - s0) / n, H = y1 - y0, r = new Rng(seed * 31 + 5);
  if (!lod) {
    // Panel grid of the mesh cassettes.
    m.use(S.dark);
    for (let y = y0 + 1.5; y < y1 - 0.5; y += 1.5) m.box(f, s0, y, 0, s1, y + 0.04, 0.025, 49);
    for (let i = 0; i <= n; i++) m.box(f, s0 + i * w - 0.02, y0, 0, s0 + i * w + 0.02, y1, 0.025, 13);
  }
  m.use(S.fin);
  for (let i = 0; i < n; i++) {
    const s = s0 + (i + 0.5) * w, u = i / (n - 1);
    let y = y0 + 0.2 + 0.9 * (0.5 + 0.5 * Math.sin(u * 3.5 + seed));
    for (let j = 0; y < y1 - 1.2; j++) {
      const l = 1.6 + 1.8 * (0.5 + 0.5 * Math.sin(u * 4 + j * 1.7 + seed * 2)) + r.range(0, 0.6);
      const a = y, b = Math.min(y1 - 0.15, y + l);
      y = b + 0.7 + 1.3 * (0.5 + 0.5 * Math.sin(u * 5 + j * 2.3 + seed));
      if (lod) m.box(f, s - 0.08, a, 0, s + 0.08, b, 0.3, 13);
      else { post(m, f, a, b, [[s - 0.06, 0], [s - 0.06, 0.34], [s - 0.035, 0.38], [s + 0.035, 0.38], [s + 0.06, 0.34], [s + 0.06, 0]]); m.box(f, s - 0.06, a, 0, s + 0.06, b, 0.36, 48); }
    }
  }
}

/** Room shell behind a shopfront. */
function shell(k: K, f: HeroFrame, s0: number, s1: number, y: number, h: number, d: number, depth: number, wall: HeroSurface, floor: HeroSurface, ceil: HeroSurface) {
  const m = k.m, b = d - depth;
  m.use(wall);
  m.rect(f, s0, y, s1, y + h, b);
  m.quad(at(f, s0, y, d), at(f, s0, y, b), at(f, s0, y + h, b), at(f, s0, y + h, d));
  m.quad(at(f, s1, y, b), at(f, s1, y, d), at(f, s1, y + h, d), at(f, s1, y + h, b));
  m.use(floor); m.cap(rectRing(f, s0, b, s1, d), y);
  m.use(ceil); m.cap(rectRing(f, s0, b, s1, d), y + h, true);
}
function downlights(k: K, f: HeroFrame, s0: number, s1: number, y: number, d0: number, d1: number, step: number, c: Hex, long = false, indoor = 0) {
  k.m.use(lamp(c, 1.6, indoor));
  const nx = Math.max(1, Math.round((s1 - s0) / step)), nz = Math.max(1, Math.round((d1 - d0) / step));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const s = s0 + ((i + 0.5) * (s1 - s0)) / nx, d = d0 + ((j + 0.5) * (d1 - d0)) / nz, a = long ? 0.7 : 0.12, b = long ? 0.08 : 0.12;
    k.m.box(f, s - a, y - 0.02, d - b, s + a, y, d + b, 32);
  }
}
/** Clear glazing with mullions and a pair of doors. */
function front(k: K, f: HeroFrame, s0: number, s1: number, y: number, h: number, d: number, door: number, frame: HeroSurface = S.steel) {
  const m = k.m, n = Math.max(2, Math.round((s1 - s0) / 1.8)), w = (s1 - s0) / n;
  m.use(S.glass); m.rect(f, s0, y, s1, y + h, d);
  m.use(frame);
  for (let i = 0; i <= n; i++) { const s = s0 + i * w; m.box(f, s - 0.03, Math.abs(s - door) < 1.15 ? y + 2.8 : y, d - 0.06, s + 0.03, y + h, d + 0.06, 15); }
  m.box(f, s0, y + 2.8, d - 0.06, s1, y + 2.9, d + 0.08, 49);
  m.box(f, s0, y, d - 0.05, s1, y + 0.1, d + 0.05, 17);
  // Doors.
  for (const o of [-1.1, 0, 1.1]) m.box(f, door + o - 0.04, y, d - 0.05, door + o + 0.04, y + 2.8, d + 0.1, 13);
  m.box(f, door - 1.1, y + 2.65, d - 0.05, door + 1.1, y + 2.8, d + 0.1, 49);
  m.box(f, door - 1.1, y, d - 0.05, door + 1.1, y + 0.18, d + 0.1, 17);
  for (const o of [-0.15, 0.15]) m.box(f, door + o - 0.02, y + 0.8, d + 0.14, door + o + 0.02, y + 1.8, d + 0.18, 63);
}

function lobby(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number) {
  const m = k.m, h = 5.2, D = 13, c = (s0 + s1) / 2, warm = '#ffdcb0';
  shell(k, f, s0, s1, y, h, d, D, coat('#d8d0c2', 0.6, 1), lit('marble', '#cfc8ba'), coat('#e0dcd2', 0.8, 1));
  front(k, f, s0, s1, y, h, d, c);
  // Stainless portal.
  m.use(S.steel);
  pier(k, f, c - 3.2, y, d - 0.1, c - 2.9, y + 3.4, d + 0.5, 0.04); pier(k, f, c + 2.9, y, d - 0.1, c + 3.2, y + 3.4, d + 0.5, 0.04);
  ledge(k, f, c - 3.2, y + 3.2, d - 0.1, c + 3.2, y + 3.7, d + 0.6);
  m.sign(f, c - 2, y + 3.3, c + 2, y + 3.6, d + 0.62, { text: 'MYP CENTRE', color: '#2a2c2e', glow: 0.3, font: 'sans', weight: 700 });
  // Coffered ceiling with cove light.
  m.use(coat('#e6e2d8', 0.8, 1));
  for (let z = d - 1; z > d - D; z -= 3) m.box(f, s0, y + h - 0.4, z - 0.3, s1, y + h, z, 35);
  m.use(lamp(warm, 1.4, 1));
  for (let z = d - 2.6; z > d - D; z -= 3) m.box(f, s0 + 1.5, y + h - 0.03, z - 0.5, s1 - 1.5, y + h, z + 0.5, 32);
  // Feature wall and lift doors.
  m.use(lit('granite', '#8a8074')); m.box(f, s0 + 1, y, d - D, s1 - 1, y + h, d - D + 0.3, 13);
  m.use({ mat: 'emissive', tint: '#f0e6d6', glow: 0.5, glowColor: warm, indoor: 1 }); m.rect(f, c - 2.5, y + 3.1, c + 2.5, y + 4.6, d - D + 0.31);
  m.use(lit('granite-polished', '#3a3836')); m.cap(rectRing(f, c - 3, d - 5.5, c + 3, d - 0.5), y + 0.01);
  m.use(lit('steel-brushed', '#c8cacc'));
  for (let i = 0; i < 4; i++) { const s = s0 + 2.5 + i * ((s1 - s0 - 5) / 3); m.box(f, s - 0.7, y, d - D + 0.3, s + 0.7, y + 2.6, d - D + 0.36, 29); m.use(S.joint); m.rect(f, s - 0.01, y, s + 0.01, y + 2.6, d - D + 0.37); m.use(lit('steel-brushed', '#c8cacc')); }
  m.sign(f, c - 1.5, y + 3.4, c + 1.5, y + 4.4, d - D + 0.33, { text: 'MYP', color: '#3a3028', glow: 0.2, font: 'sans', weight: 800 });
  // Turnstiles.
  for (let i = -4; i <= 4; i++) {
    const s = c + i * 1.1;
    m.use(lit('steel-brushed', '#c8cacc')); m.box(f, s - 0.12, y, d - 7.6, s + 0.12, y + 1, d - 6.2, 31);
    m.use(lit('granite-polished', '#2e2f31')); m.box(f, s - 0.13, y + 1, d - 7.6, s + 0.13, y + 1.04, d - 6.2, 31);
    if (i < 4) { m.use(S.glass); m.rect(f, s + 0.12, y + 0.5, s + 0.98, y + 1.3, d - 6.9); }
  }
  // Reception desk.
  m.use(lit('timber', '#8a6444')); pier(k, f, s0 + 1.2, y, d - 4.6, s0 + 4.6, y + 1.05, d - 3.8, 0.1);
  m.use(lit('marble', '#d8d2c6')); m.box(f, s0 + 1.1, y + 1.05, d - 4.7, s0 + 4.7, y + 1.12, d - 3.7, ALL);
  m.use(lamp(warm, 1, 1)); m.rect(f, s0 + 1.3, y + 0.05, s0 + 4.5, y + 0.12, d - 3.79);
  // Lounge.
  for (const o of [0, 2.6]) {
    m.use(lit('fabric', '#5d6168')); m.box(f, s1 - 4.5, y, d - 2.2 - o, s1 - 2, y + 0.42, d - 1.4 - o, 31);
    m.box(f, s1 - 4.5, y + 0.42, d - (o ? 2.2 + o : 1.6), s1 - 2, y + 0.8, d - (o ? 2 + o : 1.4), 31);
  }
  m.use(lit('timber', '#8a6444')); m.box(f, s1 - 3.9, y, d - 3.7, s1 - 2.6, y + 0.4, d - 2.5, 31);
  // Timber slats on the side walls and planters.
  m.use(lit('timber', '#8a6444'));
  for (let z = d - 8; z > d - 12; z -= 0.25) { m.box(f, s0, y, z, s0 + 0.08, y + h - 0.4, z + 0.12, 11); m.box(f, s1 - 0.08, y, z, s1, y + h - 0.4, z + 0.12, 7); }
  const r = new Rng(5);
  for (const s of [s0 + 0.8, s1 - 0.8]) { const p = xz(f, s, d - 1.2); m.use(lit('granite-polished', '#2e2f31')); m.cyl(p[0], p[1], 0.4, y, y + 0.7, 12, 0.45); tree(k, p[0], y + 0.7, p[1], 2.6, r, 1); }
  for (const z of [3, 9]) for (const o of [-4, 4]) m.light({ pos: at(f, c + o, y + 4.3, d - z), color: warm, intensity: 1.0, range: 14 });
  m.light({ pos: at(f, c, y + 3, d + 2), color: warm, intensity: 1.0, range: 12, live: true });
}

const GOODS: Hex[] = ['#b84a3a', '#d8a23a', '#3f6f9a', '#5a8a4a', '#e0dcd0', '#7a4a6a'];
function shop(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, kind: 'shop' | 'cafe' | 'office', fascia: HeroSurface, name?: string) {
  const m = k.m, h = 3.6, D = 8, c: Hex = kind === 'cafe' ? '#ffc890' : kind === 'shop' ? '#eef4ff' : '#ffe6c8';
  shell(k, f, s0, s1, y, h, d, D, coat(kind === 'cafe' ? '#b8a48c' : '#d6d4ce', 0.7, 1), lit(kind === 'cafe' ? 'timber' : 'tile', kind === 'cafe' ? '#7a5a40' : '#c8c6c0'), coat('#e4e2dc', 0.8, 1));
  front(k, f, s0, s1, y, h, d, s0 + (s1 - s0) * 0.35, kind === 'office' ? S.steel : S.dark);
  downlights(k, f, s0, s1, y + h, d - D, d, 2, c, kind !== 'cafe', 1);
  m.use(fascia); ledge(k, f, s0, y + h, d - 0.1, s1, y + h + 0.9, d + 0.15);
  m.use(S.dark); m.rect(f, s0, y + h + 0.9, s1, y + COLH, d);
  if (name) m.sign(f, s0 + 1, y + h + 0.2, s1 - 1, y + h + 0.7, d + 0.17, { text: name, color: '#ffffff', glow: 1, font: 'sans', weight: 700 });
  const W = coat('#d0d0cc', 0.5, 1);
  if (kind === 'shop') {
    for (let i = 0; i < 3; i++) {
      const s = s0 + 3.6 + i * 1.6; if (s > s1 - 0.8) break;
      m.use(W); m.box(f, s - 0.3, y, d - 6.5, s + 0.3, y + 0.15, d - 2.5, 31); m.box(f, s - 0.04, y, d - 6.5, s + 0.04, y + 1.6, d - 2.5, 31);
      for (let l = 0; l < 4; l++) for (let z = 0; z < 6; z++) {
        m.use(coat(GOODS[(i * 3 + l + (z >> 1)) % 6], 0.5, 1));
        m.box(f, s - 0.28, y + 0.15 + l * 0.36, d - 6.4 + z * 0.65, s + 0.28, y + 0.42 + l * 0.36, d - 5.85 + z * 0.65, 31);
      }
    }
    // Fridges on the back wall.
    m.use(lamp('#e8f2ff', 0.6, 1)); m.rect(f, s0 + 0.5, y + 0.3, s1 - 0.5, y + 2.3, d - D + 0.05);
    m.use(lit('steel-dark', '#2a3036')); for (let s = s0 + 0.5; s <= s1 - 0.4; s += 0.9) m.box(f, s - 0.03, y + 0.3, d - D, s + 0.03, y + 2.3, d - D + 0.1, 13);
    m.use(W); m.box(f, s0 + 0.6, y, d - 4, s0 + 1.3, y + 1, d - 1.5, 31);
  } else if (kind === 'cafe') {
    m.use(lit('timber', '#6a4a34')); m.box(f, s0 + 1, y, d - 6.4, s1 - 1.5, y + 1.05, d - 5.7, 31);
    m.use(lit('marble', '#d8d2c6')); m.box(f, s0 + 0.95, y + 1.05, d - 6.45, s1 - 1.45, y + 1.1, d - 5.65, ALL);
    m.use(lit('steel-brushed', '#c8cacc')); m.box(f, s0 + 2, y + 1.1, d - 6.3, s0 + 2.9, y + 1.6, d - 5.9, 31);
    m.use(lamp(c, 0.5, 1)); for (let i = 0; i < 3; i++) m.rect(f, s0 + 1.5 + i * 1.5, y + 2.2, s0 + 2.7 + i * 1.5, y + 3, d - D + 0.05);
    for (let i = 0; i < 4; i++) {
      const p = xz(f, s0 + 4 + (i % 2) * 2, d - 1.8 - (i >> 1) * 2);
      m.use(lit('steel-dark', '#2a3036')); m.cyl(p[0], p[1], 0.04, y, y + 0.72, 6, 0.04, false);
      m.use(lit('timber', '#8a6444')); m.cyl(p[0], p[1], 0.4, y + 0.72, y + 0.76, 12);
      for (const o of [-0.65, 0.65]) { m.use(lit('fabric', '#5d6168')); m.cyl(p[0] + o * f.t[0], p[1] + o * f.t[1], 0.2, y, y + 0.45, 8); }
      m.use(lamp('#ffb870', 2, 1)); m.cyl(p[0], p[1], 0.15, y + 2.3, y + 2.5, 8, 0.05);
      m.use(lit('steel-dark', '#2a3036')); m.cyl(p[0], p[1], 0.01, y + 2.5, y + h, 4, 0.01, false);
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const s = s0 + 1.5 + (i % 2) * 3.4 + 1, z = d - 3 - (i >> 1) * 2.4; if (s + 1 > s1) continue;
      m.use(W); m.box(f, s - 0.8, y + 0.72, z - 0.4, s + 0.8, y + 0.76, z + 0.4, ALL);
      m.use(lit('steel-dark', '#2a3036')); m.box(f, s - 0.75, y, z - 0.35, s - 0.7, y + 0.72, z + 0.35, 15); m.box(f, s + 0.7, y, z - 0.35, s + 0.75, y + 0.72, z + 0.35, 15);
      m.box(f, s - 0.3, y + 0.85, z - 0.2, s + 0.3, y + 1.2, z - 0.17, ALL);
      m.use(lit('fabric', '#5d6168')); m.box(f, s - 0.25, y, z - 0.9, s + 0.25, y + 0.48, z - 0.45, 31); m.box(f, s - 0.25, y + 0.48, z - 0.95, s + 0.25, y + 1, z - 0.88, 31);
    }
    m.use(coat('#8a2428', 0.5, 1)); m.box(f, s0 + 1, y, d - D, s1 - 1, y + h, d - D + 0.1, 13);
    if (name) m.sign(f, (s0 + s1) / 2 - 1, y + 1.6, (s0 + s1) / 2 + 1, y + 2.8, d - D + 0.12, { text: name, color: '#ffffff', glow: 0.8, font: 'sans', weight: 700 });
  }
  for (const z of [2.2, 5.8]) m.light({ pos: at(f, (s0 + s1) / 2, y + 3.1, d - z), color: c, intensity: 1.1, range: 11 });
  m.light({ pos: at(f, (s0 + s1) / 2, y + 2.8, d + 1.5), color: c, intensity: 0.5, range: 9 });
}

function farFront(k: K, f: HeroFrame, s0: number, s1: number, y: number, d: number, room: HeroRoom, kelvin: number, seed: number) {
  k.m.pane(f, s0, y, s1, y + 4, d, { room, tint: '#6a7478', lit: 0.8, kelvin, seed, reflect: 0.2 });
  k.m.use(S.dark); k.m.rect(f, s0, y + 4, s1, y + COLH, d);
}

export function podium(k: K) {
  const { m, lod, g } = k, yc = g + COLH, yt = g + PODIUM, r = new Rng(21);
  const L = fN.len;

  // ---- upper podium, Battery Road ----
  // Backing wall behind the screens.
  m.use(S.clad); ledge(k, fN, 0, yc, -0.9, WEST, yc + 1.1, 0.15);
  m.use(S.clad); ledge(k, fN, 0, yt - 0.6, -0.9, WEST, yt + 0.9, 0.1);
  for (let i = 0; i < NB; i++) {
    const a = i * BW, b = a + BW;
    screen(k, fN, a + 0.95, b - 0.95, yc + 1.5, yt - 1.0, i);
    m.use(S.clad);
    m.rect(fN, a, yc + 1.1, b, yc + 1.5, -0.3); m.rect(fN, a, yt - 1.0, b, yt - 0.6, -0.3);
    m.rect(fN, a, yc + 1.5, a + 0.95, yt - 1.0, -0.3); m.rect(fN, b - 0.95, yc + 1.5, b, yt - 1.0, -0.3);
    if (!lod) { m.use(S.dark); m.reveal(fN, a + 0.95, yc + 1.5, b - 0.95, yt - 1.0, -0.9, -0.3); }
  }
  // Columns along the frontage.
  for (let i = 0; i <= NB; i++) column(k, xz(fN, Math.max(0.8, i * BW), -0.55), g, yt + 0.9);
  // West block, projecting past the screens.
  const wb = rectRing(fN, WEST + 0.6, -6, L - 0.2, 1.4);
  for (const f of frames(wb)) {
    if (f.n[0] * fN.n[0] + f.n[1] * fN.n[1] < -0.9) continue;
    if (f.n[0] < -0.8 && f.n[1] > -0.5) ribbons(k, f, yc, yt + 0.9, 1.2, f.len - 0.6);
    else panels(k, f, 0, yc, f.len, yt + 0.9, 0, 1.8, 1.3);
  }
  m.use(S.clad); m.cap(wb, yt + 0.9); m.use(S.podSoffit); m.cap(wb, yc - 0.06, true);
  m.use(S.clad); m.rect(fN, WEST, yc, WEST + 0.6, yt + 0.9, -0.3);

  // NE corner block.
  panels(k, fNE, 0, yc, fNE.len, yt + 0.9, 0.2);
  m.use(S.clad); m.box(fNE, 0, yc - 0.04, -1.2, fNE.len, yt + 0.9, 0.17, 4 | 8 | 16 | 32);
  m.box(fN, -0.4, yc, -0.9, 0.3, yt + 0.9, 0.2, 29);
  m.sign(fNE, 0.7, yc + 5.4, fNE.len - 1.5, yc + 6.2, 0.24, { text: 'RAJAH & TANN', color: '#5c5e62', glow: 0.15, font: 'sans', weight: 600 });
  column(k, xz(fNE, 1.0, -0.9), g, yc, 0.8);
  if (!lod) for (const [f, s, d] of [[fNE, 1.0, -0.1], [fN, 0.8, 0.2]] as [HeroFrame, number, number][]) { m.use(S.dark); m.box(f, s - 0.12, g + 3.5, d - 0.05, s + 0.12, g + 3.95, d + 0.08, 61); m.use(lamp('#ffe0b0', 1.2)); m.rect(f, s - 0.08, g + 3.58, s + 0.08, g + 3.87, d + 0.09); }

  // East lane wall: open car park decks behind a clad corner.
  decks(k, fE, 0, fE.len - 9, yc, yt + 0.9, 4, { mat: 'concrete', tint: '#6c6e71', wear: 0.2 }, 2.4);
  m.use(S.grey); m.rect(fE, 0, g - 0.5, 14, yc);
  panels(k, fE, fE.len - 9, yc, fE.len, yt + 0.9, 0.1);
  m.use(S.clad); m.box(fE, fE.len - 9, yc, -2, fE.len, yt + 0.9, 0.07, 4 | 16);
  if (!lod) for (let i = 0; i < 2; i++) { m.use(S.louvre); m.box(fE, 2 + i * 6, g, 0, 5 + i * 6, g + 3, 0.06, 29); }

  // West wall.
  ribbons(k, fW, yc, yt + 0.9, 7, fW.len - 2);

  // South and remaining walls.
  m.use({ mat: 'concrete', tint: '#8e8e8a', wear: 0.4 });
  for (const [a, b] of [[0, 1], [1, 6], [6, 7]]) { const f = frameOn(P[a], P[b]); m.rect(f, 0, g - 0.5, f.len, yt + 0.9); }

  // Roof and parapet.
  m.use(S.roof); m.cap(MAIN, yt);
  const inner = inset(MAIN, 0.4);
  m.use(S.clad); walls(m, inner, yt, yt + 0.9, true); band(m, MAIN, inner, yt + 0.9);
  if (lod < 2) {
    const f = frameOn([-104, -220], [-103, -231]);
    m.use(S.plant); m.box(f, 1, yt, -3.2, 6, yt + 2.5, -0.8, 31);
    m.use(S.louvre); m.rect(f, 1.4, yt + 0.4, 5.6, yt + 2.1, -0.78);
  }

  // ---- ground floor ----
  const back = -REC;
  m.use(S.podSoffit); m.cap(MAIN, yc - 0.04, true);
  m.use(S.paving); m.cap(MAIN, g + 0.12); walls(m, MAIN, g - 0.6, g + 0.12);
  const y = g + 0.12;

  // Drive-in under the NE corner.
  const drive = rectRing(fE, 14, -7, fE.len + 4, 0);
  m.use(S.asphalt); m.cap(clipRing(clipRing(drive, P[8][0], P[8][1], -fNE.n[0], -fNE.n[1]), P[9][0], P[9][1], -fN.n[0], -fN.n[1]), y + 0.02);
  m.use(S.dark); m.rect(fE, 14, y, 22, yc, -7);
  face(m, [at(fE, 14, y, -7), at(fE, 14, y, 0), at(fE, 14, yc, 0), at(fE, 14, yc, -7)], tan(fE));
  m.use(S.void); face(m, [at(fE, 14.05, y, -6), at(fE, 14.05, y, -1), at(fE, 14.05, y + 3.2, -1), at(fE, 14.05, y + 3.2, -6)], tan(fE));
  if (!lod) {
    m.use(S.white); m.box(fE, fE.len - 14, y, -4, fE.len - 13.6, y + 1, -3.6, 31);
    m.use(S.red); m.box(fE, fE.len - 13.85, y + 0.9, -6.8, fE.len - 13.75, y + 1, -4, ALL);
    downlights(k, fE, 16, fE.len - 3, yc - 0.04, -6.5, -0.5, 3, '#fff0dc', true);
    for (const s of [20, 28]) { m.use(S.col); pier(k, fE, s, y, -1.2, s + 0.8, yc, -0.4); }
  }

  // Frontage bays along fN.
  const s0 = 7, sA = 15.5, sB = 23.5, sC = 38.5, sD = 47;
  // Return wall from the frontage to the drive-in.
  const jn = frameOn(xz(fE, 22, -7), xz(fN, s0, back));
  m.use(S.clad); m.rect(jn, 0, y, jn.len, yc);
  m.pane(jn, 1, y, jn.len - 1, y + 4, 0.04, { room: 'lobby', tint: '#6a7478', lit: 0.8, kelvin: 3600, seed: 9 });
  if (!lod) {
    m.use(S.steel);
    const nb = Math.round((jn.len - 2) / 2);
    for (let i = 0; i <= nb; i++) { const s = 1 + (i * (jn.len - 2)) / nb; m.box(jn, s - 0.04, y, 0, s + 0.04, y + 4, 0.12, 13); }
    m.box(jn, 1, y + 2.8, 0, jn.len - 1, y + 2.9, 0.12, 49);
    m.use(S.dark); ledge(k, jn, 0.8, y + 4, 0, jn.len - 0.8, y + 4.6, 0.25);
    m.use({ mat: 'granite', tint: '#8a8a88' }); m.box(jn, 0, y, 0, jn.len, y + 0.15, 1.6, 29);
    for (let s = 2; s < jn.len - 1; s += 2) { const p = xz(jn, s, 1.4); m.use(S.steel); m.cyl(p[0], p[1], 0.08, y, y + 1, 10); }
  }
  if (lod) {
    farFront(k, fN, s0, sA, y, back, 'shop', 5000, 1); farFront(k, fN, sA, sB, y, back, 'cafe', 3000, 2);
    farFront(k, fN, sB, sC, y, back, 'lobby', 3400, 3); farFront(k, fN, sC, sD, y, back, 'office', 4000, 4);
    m.use(S.clad); m.rect(fN, sD, y, L - 1.2, yc, back);
  } else {
    shop(k, fN, s0 + 0.2, sA - 0.2, y + 0.01, back, 'shop', coat('#1f7a4a'), '7-ELEVEN');
    shop(k, fN, sA + 0.2, sB - 0.2, y + 0.01, back, 'cafe', { mat: 'timber', tint: '#5a4030' });
    lobby(k, fN, sB + 0.2, sC - 0.2, y + 0.01, back);
    m.use(S.dark); m.rect(fN, sB, y + 5.2, sC, yc, back);
    shop(k, fN, sC + 0.2, sD - 0.2, y + 0.01, back, 'office', S.red, 'IG');
    m.use(S.blackStone);
    for (const s of [s0 + 0.1, sA, sB, sC, sD]) pier(k, fN, s - 0.25, y, back - 0.3, s + 0.25, yc, back + 0.2, 0.04);
    downlights(k, fN, 1, L - 2, yc - 0.04, back + 0.3, -0.8, 2.4, '#ffe2bc');
    for (let s = 4; s < L; s += 9) m.light({ pos: at(fN, s, yc - 0.6, -2.4), color: '#ffe2bc', intensity: 0.45, range: 10 });
    m.light({ pos: at(fE, 26, yc - 0.8, -3.5), color: '#fff0dc', intensity: 0.8, range: 12 });
    // Soffit panel joints.
    m.use(S.joint); for (let s = 2; s < L; s += 2.15) m.box(fN, s, yc - 0.05, back, s + 0.03, yc, -0.9, 32);
    // West end: clad wall, then the ramp opening on the west face.
    panels(k, fN, sD + 0.25, y, L - 1.2, yc, back, 1.8, 1.4);
    m.use(S.steel); for (const s of [sD + 1.2, sD + 2.6]) { m.box(fN, s, y, back, s + 1, y + 2, back + 0.5, 29); m.use(S.void); m.rect(fN, s + 0.25, y + 1.1, s + 0.75, y + 1.5, back + 0.51); m.use(S.steel); }
    column(k, xz(fN, L - 1.6, -0.9), g, yc);
    // Bollards and a bench.
    m.use(S.steel); for (let s = sB + 1; s < sC; s += 1.6) { const p = xz(fN, s, 0.6); m.cyl(p[0], p[1], 0.08, g - 0.2, g + 0.9, 10); }
    // Kerb planters between columns.
    for (const i of [1, 4]) {
      const a = i * BW + 1.5, b = a + BW - 3;
      m.use({ mat: 'granite', tint: '#7c7c7a' }); m.box(fN, a, g - 0.2, 0.4, b, g + 0.5, 1.6, 15);
      m.use('soil'); m.cap(rectRing(fN, a, 0.4, b, 1.6), g + 0.45);
      for (let s = a + 0.5; s < b - 0.3; s += 0.8) { const p = xz(fN, s, 1); shrub(k, p[0], g + 0.4, p[1], r.range(0.45, 0.6), r, 30); }
    }
  }
  // West frontage under the overhang.
  const fw = frameOn(xz(fN, L - 1.2, back), [-103.5, -217.4]);
  m.use(S.clad); m.rect(fw, 0, y, 7.5, yc); m.rect(fw, 7.5, y + 4.2, fw.len, yc);
  m.pane(fw, 7.5, y, fw.len, y + 3.5, 0, { room: 'office', tint: '#6a7478', lit: 0.7, kelvin: 4500, seed: 12 });
  m.use(S.red); ledge(k, fw, 7.5, y + 3.5, 0, fw.len, y + 4.2, 0.15);
  if (!lod) { m.use(S.steel); for (let s = 7.5; s <= fw.len; s += (fw.len - 7.5) / 4) m.box(fw, s - 0.03, y, 0, s + 0.03, y + 3.5, 0.08, 13); m.box(fw, 2, y + 0.9, 1.5, 7, y + 0.95, 1.55, ALL); for (let s = 2; s <= 7; s += 1.25) m.box(fw, s, y, 1.5, s + 0.05, y + 0.9, 1.55, 15); }
  tail(k);
}

/** Clad wall with two recessed ribbon windows. */
function ribbons(k: K, f: HeroFrame, y0: number, y1: number, s0: number, s1: number) {
  const { m, lod } = k, rows = [y0 + 4.5, y0 + 9.5], h = 1.5;
  let y = y0;
  for (const a of rows) {
    panels(k, f, 0, y, f.len, a, 0, 1.8, 1.5);
    panels(k, f, 0, a, s0, a + h, 0, 1.8, 1.5); panels(k, f, s1, a, f.len, a + h, 0, 1.8, 1.5);
    const d = lod ? 0.02 : -0.4;
    if (!lod) { m.use(S.clad); m.reveal(f, s0, a, s1, a + h, d, 0); }
    m.pane(f, s0, a, s1, a + h, d, { room: 'plant', tint: '#3a444c', lit: 0.25, kelvin: 4500, cell: [3, h], litShare: 0.4, seed: Math.round(a) });
    if (!lod) { m.use(S.mullion); for (let s = s0 + 1.2; s < s1 - 0.3; s += 1.2) m.box(f, s - 0.03, a, d, s + 0.03, a + h, d + 0.08, 13); }
    y = a + h;
  }
  panels(k, f, 0, y, f.len, y1, 0, 1.8, 1.5);
}

/** Open car park decks. */
function decks(k: K, f: HeroFrame, s0: number, s1: number, y0: number, y1: number, n: number, wall: HeroSurface = S.grey, sill = 1.5) {
  const { m, lod } = k, h = (y1 - y0) / n;
  if (lod === 2 || s1 - s0 < 3) { m.use(wall); m.rect(f, s0, y0, s1, y1); return; }
  const d = lod ? 0 : -2.5, nb = Math.max(1, Math.round((s1 - s0) / 7.5)), w = (s1 - s0) / nb;
  if (!lod) { m.use(S.void); m.rect(f, s0, y0, s1, y1, d); m.use(wall); m.reveal(f, s0, y0, s1, y1, d, 0); }
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    m.use(wall);
    if (lod) { m.rect(f, s0, y, s1, y + sill); m.use(S.void); m.rect(f, s0, y + sill, s1, y + h); continue; }
    m.box(f, s0, y, d, s1, y + 0.35, 0, 49); ledge(k, f, s0, y + 0.35, -0.25, s1, y + sill, 0.03);
    m.box(f, s0, y + 0.35, -0.25, s1, y + sill, -0.25, 2);
    m.use(lamp('#e6f0ff', 0.8)); for (let s = s0 + 2; s < s1 - 1; s += 5) m.box(f, s, y + h - 0.05, -1.6, s + 1.2, y + h, -1.45, 32);
    m.use(S.dark); for (let s = s0 + 1.6; s < s1 - 0.5; s += 1.6) m.box(f, s - 0.03, y + sill, -0.2, s + 0.03, y + h, -0.1, 13);
  }
  m.use(wall);
  for (let i = 0; i <= nb; i++) { const s = Math.min(s1 - 0.5, Math.max(s0 + 0.5, s0 + i * w)); pier(k, f, s - 0.5, y0, -0.8, s + 0.5, y1, lod ? 0.05 : 0.12, 0.05); }
  if (!lod) m.box(f, s0, y1 - 0.5, -0.4, s1, y1, 0, 51);
}

function tail(k: K) {
  const { m, lod, g } = k, yt = g + 16;
  for (const f of frames(TAIL)) {
    if (f.n[1] < -0.8) continue;
    const open = f.n[0] > 0.5;
    m.use(S.grey);
    if (!open || lod === 2 || f.len < 8) { m.rect(f, 0, g - 0.5, f.len, yt); continue; }
    decks(k, f, 0, f.len, g + 4.4, yt, 3);
    const n = Math.max(1, Math.round(f.len / 7.5)), w = f.len / n;
    for (let i = 0; i < n; i++) {
      const a = i * w;
      m.use(S.grey); pier(k, f, a, g - 0.5, -1.5, a + 0.9, g + 4.4, 0, 0.05);
      m.use(S.podSoffit); m.box(f, a, g + 4.4, -1.5, a + w, g + 4.4, 0, 32);
      m.use(i % 3 === 1 ? S.void : S.louvre); m.rect(f, a + 0.9, g, a + w, g + 4.4, -1.5);
    }
    m.use(S.paving); m.cap(rectRing(f, 0, -1.5, f.len, 0), g + 0.05);
  }
  m.use(S.roof); m.cap(TAIL, yt);
}
