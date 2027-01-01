// OUE Downtown Tower 1: three stacked glass blocks on continuous paired piers, with a glazed plant crown.
import { LOCAL } from '../../api';
import type { HeroFrame, HeroMesh, HeroWindow } from '../../api';
import { ALL, at, BAR, back, beam, block, BOX, cyl, extrude, GLASS, GRID, H, hash, louvres, M, OUT, ring, slabY } from './kit';
import type { K } from './kit';

/** Tower plan in grid space. */
export const T = { s0: 70.5, s1: 99.5, d0: -28.6, d1: -0.8 };
const SIZE = T.s1 - T.s0, DEEP = T.d1 - T.d0;
const BASE = 34, BAND = 1.3, STOREY = 3.3, FLOORS = 12, BLOCK = BAND * 2 + STOREY * FLOORS, GAP = 5.5;
const CROWN = BASE + 3 * BLOCK + 2 * GAP, TOP = 185.5;
const PIER = 1.4, CORE = 4.6, SOFFIT = 1.8, REFL = 0.68;
const blockAt = (i: number) => BASE + i * (BLOCK + GAP);
/** Faces seen from the route and the junction: Shenton Way and Maxwell Road. */
const seen = (i: number) => i === 0 || i === 3;

function bays(len: number) {
  const w = (len - 3 * PIER) / 4;
  return { w, bays: [0, 1, 2, 3].map((i) => i * (w + PIER)), piers: [1, 2, 3].map((i) => i * (w + PIER) - PIER / 2) };
}

/** One floor of one bay, or half of one for a hotel room. The fine glazing grid is drawn by the shader so it filters with distance. */
function bayModule(m: HeroMesh, w: number, half: boolean) {
  const W = half ? w / 2 : w;
  return m.module(`bay-${W.toFixed(2)}`, (q) => {
    q.pane(LOCAL, 0, 0, W, STOREY, 0, { room: 'office', tint: GLASS, lit: 0, reflect: REFL, depth: 6, bars: [half ? 3 : 6, 2], frameColor: BAR });
  });
}

const KELVIN = [2700, 3000, 3300];
const TINTS = [GLASS, '#64738a', '#607288'] as const;
function room(fl: number, side: number, k: number, home: boolean, part: number): Partial<HeroWindow> {
  const id = side * 16 + k * 2 + part, r = hash(fl, id, 1), r2 = hash(fl, id, 2), seed = Math.floor(hash(fl, k * 2 + part, side + 3) * 60);
  if (home) {
    // Suites cluster loosely by floor.
    const on = r < (hash(fl, side, 4) < 0.5 ? 0.12 : 0.34);
    // Serviced apartments: living rooms and bedrooms.
    return { tint: TINTS[Math.floor(hash(fl >> 2, k, side + 11) * 3)], room: hash(fl, id, 8) < 0.45 ? 'home' : 'hotel', lit: on ? +(0.25 + r2 * 0.3).toFixed(1) : 0, kelvin: KELVIN[Math.floor(r2 * 3)], blind: on ? 0.3 : r2 > 0.88 ? 0.4 : 0, seed };
  }
  const occ = hash(fl, side, 5), share = occ < 0.6 ? 0 : occ < 0.85 ? 0.5 : 1;
  const on = (hash(fl, side, 6) < 0.5 ? k : 3 - k) / 4 < share;
  return {
    tint: TINTS[Math.floor(hash(fl >> 2, k, side + 11) * 3)], room: hash(fl, k, side + 7) < 0.7 ? 'office-open' : 'office', lit: on ? +(0.3 + hash(fl, side, 9) * 0.2).toFixed(1) : 0,
    kelvin: [3800, 4200, 4600][Math.floor(hash(fl, 3, 10) * 3)], blind: !on && r2 < 0.2 ? +(0.2 + r2 * 2).toFixed(1) : 0, seed,
  };
}

function band(k: K, f: HeroFrame, s0: number, s1: number, h0: number, h1: number) {
  const { m, lod } = k;
  m.use(M.fascia);
  if (lod > 0) { m.rect(f, s0, h0, s1, h1, -0.1); return; }
  extrude(m, f, s0, s1, [[-0.3, h0], [0.06, h0], [0.12, h0 + 0.06], [0.12, h1 - 0.06], [0.06, h1], [-0.3, h1]]);
  const w = (s1 - s0) / 5;
  for (let i = 0; i < 5; i++) {
    const r = hash(Math.round(s0 * 3) + i, Math.round(h0), 21);
    if (r > 0.6) continue;
    m.use(r < 0.3 ? M.fascia2 : M.fascia3); m.rect(f, s0 + i * w, h0 + 0.06, s0 + (i + 1) * w, h1 - 0.06, 0.13);
  }
}

/** Sloped timber-toned soffit under a block, mitred at the corners. */
function soffit(k: K, f: HeroFrame, h: number, drop: number, rich: boolean) {
  const { m, lod } = k, L = f.len;
  m.use(M.soffit);
  m.quad(at(f, CORE, h - drop, -CORE), at(f, L - CORE, h - drop, -CORE), at(f, L, h, 0), at(f, 0, h, 0));
  if (lod === 0 && rich) {
    m.use(M.soffitRib);
    for (let s = 1.2; s < L - 1; s += 1.2) {
      const t = Math.min(1, Math.min(s, L - s) / CORE), e = h - drop * t;
      if (t < 0.2) continue;
      beam(m, at(f, s, h - 0.05, -0.1), at(f, s, e - 0.05, -CORE * t), 0.08, 0.1);
    }
  }
}

function pier(k: K, f: HeroFrame, c: number, h0: number, h1: number) {
  const { m, lod, g } = k;
  if (lod > 0) { m.use(M.pier); m.box(f, c - PIER / 2, h0, lod === 1 ? -1.6 : -0.4, c + PIER / 2, h1, 0.2, lod === 1 ? OUT : 1); return; }
  // Plain full-height faces: thin chamfers this tall break into dashes from a distance.
  m.use(M.pierDark); m.rect(f, c - 0.15, h0, c + 0.15, h1, 0.22);
  m.use(M.pier);
  for (const [a, b] of [[c - PIER / 2, c - 0.15], [c + 0.15, c + PIER / 2]]) m.box(f, a, h0, -0.4, b, h1, 0.36, OUT | 16);
  // The piers run free through the open gaps.
  for (let i = 0; i < 3; i++) {
    const top = g + blockAt(i), bot = i ? top - GAP : g + H.deck - 0.6;
    m.use(M.pier); m.box(f, c - PIER / 2, bot, -1.8, c + PIER / 2, top, -0.4, 2 | 4 | 8);
    // Weathered course where the pier meets the deck or roof.
    m.use(M.foot); m.box(f, c - PIER / 2 - 0.02, bot, -1.82, c + PIER / 2 + 0.02, bot + 1.5, 0.38, 15);
  }
}

export function tower(k: K) {
  const { m, lod, g } = k, faces = ring(T.s0, T.s1, T.d0, T.d1), inner = ring(T.s0 + CORE, T.s1 - CORE, T.d0 + CORE, T.d1 - CORE);

  // Recessed core, glazed at the Dao lobby level and dark in the gaps.
  inner.forEach((f, i) => {
    m.pane(f, 0, g + H.deck, f.len, g + BASE - 3, 0, { room: 'lobby', tint: '#8a9096', lit: 0.5, kelvin: 3100, depth: 8, reflect: 0.2, cell: [4.5, 5], litShare: 0.7, bars: [3, 1], frameColor: '#3a3c40' });
    for (let b = 1; b < 3; b++) {
      const h = g + blockAt(b);
      if (lod === 0 && seen(i)) { m.use(M.void); m.rect(f, 0, h - GAP, f.len, h, 0); m.use(M.louvre); louvres(m, f, 0, h - GAP + 0.3, f.len, h - SOFFIT, 0.25, 0.35, 0.2); }
      else { m.use(M.louvreTex); m.rect(f, 0, h - GAP, f.len, h, 0); }
    }
    if (lod === 0) {
      m.use(M.black); for (let s = 0; s <= f.len; s += 1.5) m.box(f, s - 0.05, g + H.deck, 0, s + 0.05, g + BASE - 3, 0.12, OUT);
      m.box(f, 0, g + H.deck + 3, 0, f.len, g + H.deck + 3.1, 0.1, 1 | 16 | 32);
      // Uplights wash the soffit above each gap.
      for (let b = 0; b < 3; b++) for (const t of [0.25, 0.75]) m.light({ pos: at(f, f.len * t, g + blockAt(b) - 4.5, 1.2), color: '#ffd2a4', intensity: 0.55, range: 9 });
    }
  });
  for (let b = 0; b < 3; b++) {
    const y0 = g + blockAt(b), y1 = y0 + BLOCK;
    if (b < 2) { m.use(M.roof); slabY(m, T.s0, T.s1, T.d0, T.d1, y1 - 0.5); }
    faces.forEach((f, i) => {
      const { w, bays: bs } = bays(f.len), rich = seen(i), home = b < 2;
      soffit(k, f, y0, b ? SOFFIT : 3, rich);
      if (lod === 0 && b < 2) { m.use(M.fascia); back(m, f, 0.3, y1 - 0.5, f.len - 0.3, y1, -0.3); }
      bs.forEach((s, j) => {
        const e = s + w;
        band(k, f, s, e, y0, y0 + BAND); band(k, f, s, e, y1 - BAND, y1);
        if (lod === 0 && (j === 0 || j === 3)) {
          // Corner post where two glass faces meet.
          const c = j === 0 ? 0 : f.len - 0.14;
          m.use(M.mullion); m.box(f, c, y0, -0.14, c + 0.14, y1, 0.04, 1 | 4 | 8);
        }
        if (lod > 0) {
          m.pane(f, s, y0 + BAND, e, y1 - BAND, -0.25, {
            room: home ? 'hotel' : 'office-open', tint: GLASS, lit: 0.5, kelvin: home ? 3000 : 4200, reflect: REFL,
            cell: [home ? w / 2 : w, STOREY], litShare: 0.22, bars: [home ? 3 : 6, 2], frameColor: BAR, seed: b * 40 + i * 4 + j,
          });
          return;
        }
        const mod = bayModule(m, w, home), parts = home ? 2 : 1;
        for (let fl = 0; fl < FLOORS; fl++) for (let p = 0; p < parts; p++) {
          m.place(mod, f, s + (p * w) / parts, y0 + BAND + fl * STOREY, 0, { win: room(b * FLOORS + fl, i, j, home, p) });
        }
      });
    });
  }
  faces.forEach((f, i) => {
    for (const c of bays(f.len).piers) pier(k, f, c, g + H.deck - 0.6, g + TOP);
    crown(k, f, i);
  });
  // Dao by Dorsett AMTD sign at the head of the middle block.
  const ef = faces[0], { w, bays: bs } = bays(ef.len), sy = g + blockAt(1) + BLOCK - BAND - 3.2;
  m.sign(ef, bs[1] + 0.4, sy, bs[1] + w - 0.4, sy + 2.8, 0.3, { text: 'dao', color: '#f4f4f0', glow: 1.0, weight: 400 });
  m.sign(ef, bs[2] + 0.4, sy + 0.5, bs[2] + w - 0.4, sy + 2.1, 0.3, { text: 'AMTD', color: '#f4f4f0', glow: 1.0, weight: 600 });
  roof(k);
}

function crown(k: K, f: HeroFrame, i: number) {
  const { m, lod, g } = k, y0 = g + CROWN, y1 = g + TOP, top = y1 - 0.5, { w, bays: bs } = bays(f.len);
  m.use(M.fascia); m.box(f, 0, top, -0.4, f.len, y1, 0.08, lod === 2 ? 1 : BOX);
  if (lod < 2) { m.use(M.clad); back(m, f, 0.4, y1 - 4, f.len - 0.4, y1, -0.4); }
  bs.forEach((s, j) => {
    // The crown glazing matches the tower's, slightly more reflective.
    const win: HeroWindow = { room: 'plant', tint: '#6e7e94', lit: 0.06, kelvin: 4500, reflect: 0.8, seed: 900 + i * 4 + j, bars: [6, 8], frameColor: BAR, depth: 5 };
    const vent = i === 0 && j < 3, lo = vent ? y0 + 4 : y0;
    if (vent) {
      // Louvre strip at the foot of the crown on the Shenton Way face.
      if (lod === 0) { m.use(M.void); m.rect(f, s, y0, s + w, lo, -0.35); m.use(M.louvre); louvres(m, f, s, y0, s + w, lo, 0, 0.3, 0.25); m.reveal(f, s, y0, s + w, lo, -0.35, 0); }
      else { m.use(M.louvreTex); m.rect(f, s, y0, s + w, lo, -0.25); }
    }
    m.pane(f, s, lo, s + w, top, lod ? -0.25 : 0, vent ? { ...win, bars: [6, 6] } : win);
  });
}

function roof(k: K) {
  const { m, lod, g } = k, y = g + TOP - 3.5, cs = T.s0 + SIZE / 2, cd = T.d0 + DEEP / 2;
  m.use(M.roof); slabY(m, T.s0 + 0.4, T.s1 - 0.4, T.d0 + 0.4, T.d1 - 0.4, y);
  m.use(M.sheetPainted); block(m, cs - 6, cs + 6, cd - 5, cd + 5, y, y + 2.6, 15);
  // Shallow pitched sheet roof, eave along the first edge of each slope.
  m.use(M.sheet);
  const eave = y + 2.6, ridge = y + 3.3;
  m.quad(at(GRID, cs - 6.2, eave, cd + 5.2), at(GRID, cs + 6.2, eave, cd + 5.2), at(GRID, cs + 6.2, ridge, cd), at(GRID, cs - 6.2, ridge, cd));
  m.quad(at(GRID, cs + 6.2, eave, cd - 5.2), at(GRID, cs - 6.2, eave, cd - 5.2), at(GRID, cs - 6.2, ridge, cd), at(GRID, cs + 6.2, ridge, cd));
  m.use(M.sheetPainted);
  m.poly([at(GRID, cs + 6, eave, cd + 5), at(GRID, cs + 6, eave, cd - 5), at(GRID, cs + 6, ridge, cd)]);
  m.poly([at(GRID, cs - 6, eave, cd - 5), at(GRID, cs - 6, eave, cd + 5), at(GRID, cs - 6, ridge, cd)]);
  if (lod === 2) return;
  m.use(M.louvreTex); block(m, cs - 6.05, cs + 6.05, cd - 3, cd + 3, y + 0.6, y + 2.2, 12);
  for (const o of [-9, 9]) {
    m.use(M.plant); block(m, cs + o - 1.8, cs + o + 1.8, cd - 6, cd + 2, y, y + 2.2);
    if (lod === 0) for (let q = -4.5; q < 2; q += 2.8) { m.use(M.black); cyl(m, GRID, cs + o, cd + q, 1, y + 2.2, y + 2.6, 12); }
  }
  if (lod === 0) {
    m.use(M.steel);
    for (const q of [-3.5, -2.5]) block(m, T.s0 + 2, T.s1 - 2, T.d1 + q - 0.1, T.d1 + q + 0.1, y, y + 0.3);
    m.use(M.plant); block(m, cs - 4, cs - 1, T.d1 - 4.2, T.d1 - 1.8, y + 0.3, y + 2.4);
    block(m, cs - 3, cs + 6, T.d1 - 3.3, T.d1 - 2.7, y + 2.4, y + 3);
    m.use(M.sheet); block(m, cs - 7, cs + 7, T.d0 + 3, T.d0 + 4, y + 0.4, y + 1.4, ALL);
  }
  m.use(M.red);
  for (const s of [T.s0 + 0.2, T.s1 - 0.2]) for (const d of [T.d0 + 0.2, T.d1 - 0.2]) block(m, s - 0.2, s + 0.2, d - 0.2, d + 0.2, g + TOP, g + TOP + 0.4);
}
