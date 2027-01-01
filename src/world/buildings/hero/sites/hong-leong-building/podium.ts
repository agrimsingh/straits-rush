import { Rng, shadeHex } from '../../../core/geom';
import type { Hex, Vec2, Vec3 } from '../../../core/types';
import { at } from '../../api';
import type { HeroFrame, HeroMesh, HeroSurface } from '../../api';
import { FIT } from './fit';
import { screen, soffit, stone } from './mats';
import { beam, coat, face, parapet, spandrel, sweep, tan } from './kit';
import type { K } from './kit';
import { AMBER, BAND, F, FACES, M, POD, PODIUM, RIB0, RIB1, ring, SCR0, SOFFIT, TL, TW } from './plan';

const END = 2.6, LEAN = FIT.lean, FOOT = -0.35;
const wash = (glow: number, tint: Hex = FIT.sheet): HeroSurface => ({ mat: 'emissive', tint, glow: +glow.toFixed(3), glowColor: AMBER, rough: 0.45, wear: 0 });
/** Wash from the uplights at the foot of each band. */
const level = (v: number) => FIT.wash * (FIT.even + (1 - FIT.even) * (1 - v) ** 3.5);
const depth = (v: number) => FOOT + LEAN * v;
/** Share of the band covered by fine mesh, which fills the lower half below the seam. */
const meshAt = (v: number) => (v < 0.5 ? 1 - 0.5 * (v / 0.5) ** 2 : Math.max(0, 0.5 - (v - 0.5) * 2.2));
/** Day tone: the mesh darkens the lower half and the band above shades the top. */
const dayTone = (v: number): Hex => shadeHex(FIT.sheet, (1 - (1 - FIT.mesh) * meshAt(v)) * (1 - 0.25 * Math.max(0, (v - 0.8) / 0.2)));
const UNDER: HeroSurface = { mat: 'paint', tint: '#4a4846', rough: 0.7, detail: 0.2, ao: 0.6 };
/** One leaning band of the perforated screen, carrying whole cassettes of the scanned tile. */
function band(m: HeroMesh, f: HeroFrame, s0: number, s1: number, y: number, o: number, i: number, sun: boolean) {
  const len = Math.max(1, Math.round((s1 - s0) / 1.7)) * 1.7, u = (i * 2) % 6 * 1.7;
  const n: Vec3 = [f.n[0], 0, f.n[1]];
  const P = (s: number, t: number) => at(f, s, y + t * BAND, depth(t) + o);
  m.use(screen(sun));
  m.raw([P(s0, 0), P(s1, 0), P(s1, 1), P(s0, 1)], [n, n, n, n], [[u, 0], [u + len, 0], [u + len, 1], [u, 1]], [0, 1, 2, 0, 2, 3]);
}

function screens(k: K, f: HeroFrame, a: number, b: number, sun: boolean, skip?: [number, number]) {
  const { m, lod, g } = k;
  for (let i = 0; i < 4; i++) {
    const y = g + SCR0 + i * BAND;
    const runs = skip && i > 0 ? [[a, skip[0]], [skip[1], b]] : [[a, b]];
    for (const [s0, s1] of runs) {
      if (!lod) {
        band(m, f, s0, s1, y, 0, i, sun);
        m.use(wash(level(0.5) * 0.7, shadeHex(FIT.sheet, 0.85)));
        sweep(m, f, s0, s1, [[depth(1), y + BAND], [FOOT - 0.05, y + BAND]]);
        if (!i) sweep(m, f, s0, s1, [[FOOT, y], [0, y]]);
        // the underside of each overhang, seen from the street
        m.use(UNDER); sweep(m, f, s0, s1, [[FOOT - 0.05, y + BAND - 0.02], [depth(1), y + BAND - 0.02]]);
      } else if (lod === 1) {
        band(m, f, s0, s1, y, -0.45, i, sun);
        m.use(wash(level(0.5) * 0.7, shadeHex(FIT.sheet, 0.85))); sweep(m, f, s0, s1, [[depth(1) - 0.45, y + BAND], [FOOT - 0.5, y + BAND]]);
      } else {
        const o = 0, rows = [0, 0.45, 1];
        for (let j = 0; j + 1 < rows.length; j++) {
          const p = rows[j], q = rows[j + 1], v = (p + q) / 2;
          m.use(wash(level(v) * 0.95, shadeHex(dayTone(v), 0.95)));
          sweep(m, f, s0, s1, [[depth(p) + o, y + p * BAND], [depth(q) + o, y + q * BAND]]);
        }
        m.use(wash(level(0.5) * 0.7, shadeHex(FIT.sheet, 0.85))); sweep(m, f, s0, s1, [[depth(1) + o, y + BAND], [FOOT + o - 0.05, y + BAND]]);
      }
      if (lod < 2) for (const [s, sg] of [[s0, -1], [s1, 1]]) {
        m.use(wash(level(0.5) * 0.6, shadeHex(FIT.sheet, 0.85)));
        face(m, [at(f, s, y, FOOT - 0.5), at(f, s, y, FOOT), at(f, s, y + BAND, depth(1)), at(f, s, y + BAND, FOOT - 0.5)], tan(f, sg));
      }
    }
  }
}

const PLAIN: HeroSurface = { mat: 'granite', tint: FIT.granite, wear: 0.05, scale: 0.5, detail: 0.35 };
const STONE = stone();
const TRIM: HeroSurface = { mat: 'granite', tint: FIT.course, wear: 0.05, detail: 0.3, bounce: FIT.glift };

/** Granite cladding with the pale string courses. */
function clad(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number, courses: number[], d = 0) {
  const { m, lod, g } = k, o = lod === 1 ? -0.1 : 0;
  m.use(lod === 2 ? PLAIN : STONE); m.rect(f, s0, g + h0, s1, g + h1, d + o);
  if (lod === 2) return;
  m.use(TRIM);
  for (const c of courses) if (c >= h0 - 0.01 && c + 0.3 <= h1 + 0.01) m.box(f, s0, g + c, d + o - 0.05, s1, g + c + 0.3, d + o + 0.03, lod ? 1 : 49);
}
const COURSES = [SOFFIT, RIB1, ...Array.from({ length: 5 }, (_, i) => SCR0 - 0.3 + i * BAND)];

const FIN: HeroSurface = { mat: 'paint', tint: '#5e5a52', rough: 0.6, detail: 0, bounce: 0.2 };
function ribbon(k: K, f: HeroFrame, a: number, b: number, seed: number) {
  const { m, lod, g } = k, y0 = g + RIB0, y1 = g + RIB1, r = new Rng(seed), d = lod ? -0.5 : -0.4;
  if (lod === 2) { m.pane(f, a, y0, b, y1, 0, { room: 'office', tint: '#2e3a42', lit: 0.4, kelvin: 3500, cell: [6, 1.4], litShare: 0.3, reflect: 0.3 }); return; }
  m.use(STONE); m.reveal(f, a, y0, b, y1, d, lod ? -0.1 : -0.015);
  const n = Math.round((b - a) / 6), w = (b - a) / n;
  for (let i = 0; i < n; i++) m.pane(f, a + i * w, y0, a + (i + 1) * w, y1, d, { room: 'office', tint: '#2e3a42', lit: r.chance(0.35) ? r.range(0.3, 0.6) : 0, kelvin: r.pick([3000, 3500, 4500]), blind: r.chance(0.3) ? 0.4 : 0, reflect: 0.3, seed: seed + i, grade: { gain: FIT.rgrade, chroma: 0.2, steady: 0.5 } });
  if (lod) return;
  // dark mullions every few metres with slender curved fins between them
  const nb = Math.round((b - a) / 4.5), w2 = (b - a) / nb, h = y1 - y0;
  for (let i = 0; i < nb; i++) {
    const s = a + i * w2;
    if (i) { m.use(M.bar); m.box(f, s - 0.12, y0, d, s + 0.12, y1, d + 0.1, 13); }
    m.use(FIN);
    for (let j = 1; j < 5; j++) {
      const c = s + (j * w2) / 5, bow = (j % 2 ? 1 : -1) * 0.16, X = (t: number) => c + bow * Math.sin(t * Math.PI);
      for (let q = 0; q < 4; q++) {
        const t0 = q / 4, t1 = (q + 1) / 4;
        m.quad(at(f, X(t0) - 0.025, y0 + h * t0, d + 0.06), at(f, X(t0) + 0.025, y0 + h * t0, d + 0.06), at(f, X(t1) + 0.025, y0 + h * t1, d + 0.06), at(f, X(t1) - 0.025, y0 + h * t1, d + 0.06));
      }
    }
  }
}

/** Stepped gold figure on the granite panel over Raffles Quay. */
function figure(m: HeroMesh, f: HeroFrame, c: number, y: number, d: number) {
  const q = FIT.fig;
  const B = (a: number, b: number, e: number, h: number, t = 0.14) => m.box(f, c + a * q, y + b * q, d, c + e * q, y + h * q, d + t, 61);
  m.use({ ...M.gold, tint: FIT.gold, glow: 0.1, glowColor: '#ffb040' });
  B(-0.36, 3.0, -0.08, 3.6); B(0.02, 3.0, 0.26, 3.6);
  B(-0.5, 2.4, 0.42, 3.0); B(-0.8, 2.45, -0.5, 2.9); B(-0.72, 0.9, 0.72, 2.4); B(0.42, 2.0, 0.72, 2.6);
  B(-0.72, 0, -0.2, 0.9); B(0.2, 0, 0.72, 0.9);
  // dark inlay of the folded robe
  m.use({ mat: 'paint', tint: '#3a2c1c', rough: 0.6, detail: 0 });
  const I = (a: number, b: number, e: number, h: number) => m.rect(f, c + a * q, y + b * q, c + e * q, y + h * q, d + 0.15);
  I(-0.56, 1.02, -0.42, 2.24); I(-0.56, 2.1, -0.08, 2.24); I(-0.56, 1.02, 0.42, 1.16); I(-0.2, 1.38, -0.06, 2.7); I(-0.2, 1.38, 0.3, 1.52);
  I(0.28, 1.02, 0.42, 1.52); I(0.1, 1.72, 0.24, 2.4); I(0.1, 1.72, 0.66, 1.86); I(0.42, 1.72, 0.56, 2.2); I(-0.1, 3.0, 0.04, 3.4);
}

/** Glass pavilion wrapped around three sides of the tower. */
function pavilion(k: K) {
  const { m, lod, g } = k, y0 = g + POD - 1, y1 = g + POD + 5.2;
  const path: Vec2[] = [[TW, -TL], [TW + 0.2, -56], [29.2, -58.9], [29.2, -61.1], [-15.3, -61.1], [-15.4, -59], [-18.9, -55.5], [-21.1, -55.5], [-21.1, 0.1], [-19.2, 0.1], [-15.4, 3.8], [-15.3, 5.8], [28.7, 5.8], [28.6, 3.7], [TW, 0]];
  const r = new Rng(77);
  for (let i = 0; i + 1 < path.length; i++) {
    const f = F(path[i], path[i + 1]), n = Math.max(1, Math.round(f.len / 6)), w = f.len / n, d = lod === 1 ? -0.15 : 0;
    // Dark mirrored glass. On the Cross Street side one long lit run shows through, brightest to the right.
    const glass = '#2e4a5c', refl = 0.2, run = i === 11, grade = { grade: { gain: FIT.pgrade, chroma: 0.35, steady: 0.7 } };
    const dark = (seed: number) => ({ ...spandrel(glass, seed, refl), ...grade });
    for (let j = 0; j < n; j++) {
      const a = j * w, b = a + w, u = (j + 0.5) / n, stray = r.chance(0.08);
      const lv = run ? (u < 0.25 ? 0 : u < 0.5 ? 0.45 : 1) : i === 13 ? 0.6 : (i === 7 && j > n - 3) || stray ? 0.7 : 0;
      const win = { room: 'office-open' as const, tint: glass, lit: +(FIT.pav * lv).toFixed(2), kelvin: 3000, reflect: refl, seed: 900 + i * 20 + j, ...grade };
      if (lod === 2) { m.pane(f, a, y0, b, y1, 0, { ...win, lit: win.lit * 0.5, bars: [Math.max(1, Math.round(w / 2.2)), 6], frameColor: '#1e262c' }); continue; }
      const h0 = y0 + 2.6, h1 = y1 - 1.4, bars = lod ? { bars: [3, 1] as [number, number], frameColor: '#1e262c' } : {};
      m.pane(f, a, y0, b, h0, d, dark(i * 20 + j));
      if (lv) {
        m.pane(f, a, h0, b, h0 + 0.8, d, { ...win, ...bars, lit: +(win.lit * 0.7).toFixed(2) });
        m.pane(f, a, h0 + 0.8, b, h1, d, { ...win, ...bars, lit: +(win.lit * 1.15).toFixed(2) });
      } else m.pane(f, a, h0, b, h1, d, { ...dark(i * 20 + j + 250), ...(lod ? { bars: [3, 2] as [number, number], frameColor: '#1e262c' } : {}) });
      m.pane(f, a, h1, b, y1, d, dark(i * 20 + j + 500));
    }
    if (!lod) {
      m.use({ ...M.bar, tint: '#1e262c' });
      const nb = Math.max(1, Math.round(f.len / 2.2));
      for (let j = 0; j <= nb; j++) { const s = (j * f.len) / nb; m.box(f, s - 0.05, y0, 0, s + 0.05, y1, 0.1, 13); }
      for (let h = y0 + 1.2; h < y1; h += 1) m.box(f, 0, h - 0.05, 0, f.len, h + 0.05, 0.08, 49);
    }
  }
  m.use(M.roof); m.cap(ring([...path, [0, 0], [0, -TL]]), y1);
}

function antennas(k: K) {
  if (k.lod === 2) return;
  const m = k.m, y = k.g + POD;
  for (const [fi, s] of [[0, 1.2], [0, 6], [0, 14], [0, 30], [0, 44], [0, 46.5], [1, 1.3], [1, 9], [1, 22], [1, 35], [1, 50], [2, 20], [3, 30]]) {
    const f = FACES[fi], d = -0.9;
    m.use(coat('#4a4c4e')); beam(m, at(f, s, y - 1, d), at(f, s, y + 1.6, d), 0.08);
    m.use(coat('#c8c6c0', 0.6)); m.box(f, s - 0.2, y + 0.7, d, s + 0.2, y + 2.1, d + 0.15, 63);
  }
}

export function podium(k: K) {
  const { m, lod, g } = k, R = ring(PODIUM), GRANITE = lod === 2 ? PLAIN : STONE;
  FACES.forEach((f, fi) => {
    const a = END, b = f.len - END;
    clad(k, f, 0, a, SOFFIT, POD, COURSES); clad(k, f, b, f.len, SOFFIT, POD, COURSES);
    clad(k, f, a, b, SOFFIT, RIB0, COURSES); clad(k, f, a, b, RIB1, SCR0, COURSES);
    ribbon(k, f, a, b, 60 + fi * 20);
    if (!lod) {
      m.use(GRANITE);
      face(m, [at(f, a, g + SCR0, 0), at(f, a, g + SCR0, -0.5), at(f, a, g + POD, -0.5), at(f, a, g + POD, 0)], tan(f));
      face(m, [at(f, b, g + SCR0, 0), at(f, b, g + SCR0, -0.5), at(f, b, g + POD, -0.5), at(f, b, g + POD, 0)], tan(f, -1));
    }
    if (fi === 1) {
      const p0 = a + 8.4, p1 = p0 + 6.4, h0 = SCR0 + 1.0, d = lod === 1 ? 0.2 : 0.55;
      screens(k, f, a, b, false, [p0, p1]);
      clad(k, f, p0, p1, h0, POD, [], d);
      m.use(GRANITE); m.box(f, p0, g + h0, -0.9, p1, g + POD, d, 60);
      if (lod < 2) figure(m, f, (p0 + p1) / 2, g + 17.2, d);
    } else screens(k, f, a, b, fi === 0);
    if (fi === 0) {
      const c = b - 2.6;
      m.sign(f, c - 1.6, g + 11.2, c + 1.6, g + 12.3, 0.08, { text: 'Just', color: '#f4f4f4', glow: 1.4, weight: 500 });
      m.sign(f, c - 1.0, g + 10.1, c + 1.0, g + 11.1, 0.08, { text: 'CO', color: '#f4f4f4', glow: 1.4, weight: 500 });
      if (lod < 2) { m.use({ mat: 'emissive', tint: '#2a7ad0', glow: 1, glowColor: '#3a90ff' }); m.rect(f, c - 1.0, g + 11.12, c + 1.0, g + 11.22, 0.06); }
    }
  });
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 0) continue;
    const f = F(PODIUM[i], PODIUM[(i + 1) % 16]);
    clad(k, f, 0, f.len, SOFFIT, POD, COURSES);
    if (i === 2) {
      m.sign(f, 0.6, g + 8.9, f.len - 0.6, g + 9.35, 0.06, { text: 'HONG LEONG', color: '#4a4b4e', glow: 0.3, weight: 600 });
      m.sign(f, 0.95, g + 8.35, f.len - 0.95, g + 8.8, 0.06, { text: 'BUILDING', color: '#4a4b4e', glow: 0.3, weight: 600 });
    }
    if (i === 6 && lod < 2) ['豐', '隆', '大', '廈'].forEach((ch, j) => m.sign(f, f.len / 2 - 0.5, g + 13 - j * 1.3, f.len / 2 + 0.5, g + 14 - j * 1.3, 0.06, { text: ch, color: '#3a3a3c', glow: 0.1 }));
  }
  m.use(lod ? M.soffit : soffit); m.cap(R, g + SOFFIT, true);
  m.use(M.roof); m.cap(R, g + POD - 1);
  parapet(k, R, g + POD - 1, 1, GRANITE, 0.9, false);
  pavilion(k); antennas(k);
}
