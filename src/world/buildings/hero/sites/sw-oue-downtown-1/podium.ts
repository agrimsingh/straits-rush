// Downtown Gallery: the glazed podium under both OUE Downtown towers.
import type { HeroFrame, HeroWindow } from '../../api';
import { northFront, southFront, endWall, gallerySign } from './front';
import { ALL, at, blob, block, BOX, bulb, cyl, DEEP, extrude, F, flat, GOLD, GRID, H, hash, I, LEN, louvres, M, OUT, panel, ring, shrub, side, slabY, SPLIT } from './kit';
import type { K } from './kit';
import { LAY } from './regions';
import { interior, kelvinOf, roomOf, shopfront } from './rooms';
import type { Kind, Unit } from './rooms';

/** Tower 2's footprint in grid space. */
const T2 = { d0: -28.9 };

const far = (kind: Kind, seed: number, lit = 0.6, share?: number, cell?: [number, number]): HeroWindow => ({
  room: roomOf(kind), tint: '#8e989e', lit: +(lit * 0.75).toFixed(2), kelvin: kelvinOf(kind), reflect: kind === 'office' || kind === 'home' ? 0.4 : 0.2, depth: 7, seed, ...(cell ? { cell, litShare: share ?? 0.5 } : {}),
});

/** Strong fitting at the edge of the overhang that spills onto the pavement. */
function spill(k: K, f: HeroFrame, s: number, d = -0.3, live = false) {
  if (k.lod === 0) k.m.light({ pos: at(f, s, k.g + 4, d), color: '#ffdcb4', intensity: live ? 1.0 : 1.4, range: 14, ...(live ? { live: true } : {}) });
}

// ---------- rear ----------
interface Hole { s0: number; s1: number; h0: number; h1: number; kind: 'louvre' | 'park' | 'door' | 'entry' }

function rearWall(k: K, f: HeroFrame, s0: number, s1: number, holes: Hole[], shallow = false) {
  const { m, lod, g } = k, top = g + H.parapet;
  if (lod > 0) {
    m.use(M.clad); m.rect(f, s0, g - 0.3, s1, top, shallow ? 0 : -0.15);
    for (const o of holes) {
      if (lod === 2 && o.kind !== 'park') continue;
      m.use(o.kind === 'louvre' ? M.louvreTex : M.void); m.rect(f, o.s0, g + o.h0, o.s1, g + o.h1, shallow ? 0.1 : -0.05);
    }
    return;
  }
  const dep = shallow ? 0.2 : 0.4, cw = 3, ch = 2.4;
  const ns = Math.ceil((s1 - s0) / cw), w = (s1 - s0) / ns;
  for (let i = 0; i < ns; i++) for (let j = 0; j * ch < H.parapet; j++) {
    let cells: number[][] = [[s0 + i * w, j * ch, s0 + (i + 1) * w, Math.min(H.parapet, (j + 1) * ch)]];
    for (const o of holes) cells = cells.flatMap(([a, b, c, e]) => {
      if (o.s1 <= a || o.s0 >= c || o.h1 <= b || o.h0 >= e) return [[a, b, c, e]];
      const r: number[][] = [], A = Math.max(a, o.s0), C = Math.min(c, o.s1);
      if (o.s0 > a) r.push([a, b, o.s0, e]); if (o.s1 < c) r.push([o.s1, b, c, e]);
      if (o.h0 > b) r.push([A, b, C, o.h0]); if (o.h1 < e) r.push([A, o.h1, C, e]);
      return r;
    });
    for (const [a, b, c, e] of cells) {
      if (c - a < 0.05 || e - b < 0.05) continue;
      m.use(M.joint); m.rect(f, a, g + b, c, g + e, -0.06);
      // Heavier weathering at the foot of the wall and below openings.
      const under = holes.some((o) => o.h0 > 0 && c > o.s0 && a < o.s1 && e <= o.h0 + 0.01 && e > o.h0 - 3);
      const base = [M.clad, M.clad2, M.clad3][Math.floor(hash(i, j, s0) * 3)];
      m.use(j === 0 ? { ...base, wear: 0.7 } : under ? { ...base, wear: 0.6 } : base); panel(m, f, a + 0.015, g + b + 0.015, c - 0.015, g + e - 0.015, -0.06, 0, 0.02);
    }
  }
  m.use(M.graniteFoot); m.rect(f, s0, g - 0.5, s1, g, 0);
  m.use(M.frame); m.box(f, s0, top, -0.4, s1, top + 0.15, 0.05, 1 | 16 | 32);
  for (const o of holes) {
    const a = g + o.h0, b = g + o.h1, c = (o.s0 + o.s1) / 2;
    m.use(M.clad2);
    if (o.kind === 'louvre') {
      m.reveal(f, o.s0, a, o.s1, b, -dep, 0); m.use(M.void); m.rect(f, o.s0, a, o.s1, b, -dep);
      m.use(M.louvre); louvres(m, f, o.s0, a, o.s1, b, -0.05, 0.2, Math.min(0.15, dep - 0.08));
      m.box(f, o.s0 - 0.05, a - 0.06, -dep, o.s1 + 0.05, a, 0.08, BOX);
      for (let s = o.s0 + 1.5; s < o.s1 - 0.5; s += 1.5) m.box(f, s - 0.04, a, -dep, s + 0.04, b, -0.02, OUT);
    } else if (o.kind === 'door') {
      m.reveal(f, o.s0, a, o.s1, b, -dep, 0); m.use(M.black); m.rect(f, o.s0, a, o.s1, b, -dep);
      m.use(M.steel); m.box(f, c + 0.1, a + 1, -dep, c + 0.14, a + 1.3, -dep + 0.06, BOX);
    } else if (o.kind === 'park') {
      const D = 9;
      m.use(I('concrete', '#8a8884', 0.1)); m.reveal(f, o.s0, a, o.s1, b, -D, 0);
      m.use(I('concrete', '#5a5a58', 0.1)); m.rect(f, o.s0, a, o.s1, b, -D);
      m.use(bulb('#f0f4ff', 1.5)); for (let q = -2; q > -D; q -= 3) flat(m, f, c - 1.5, c + 1.5, q - 0.1, q + 0.1, b - 0.05, true);
      m.light({ pos: at(f, c, b - 0.8, -3), color: '#eef2ff', intensity: 0.9, range: 10, spill: false });
      m.use(M.black); m.box(f, o.s0, b - 1.1, -0.3, o.s1, b, -0.1, 1 | 32);
      m.use(M.yellow); m.box(f, o.s0, b - 1.25, -0.32, o.s1, b - 1.1, -0.08, 1 | 32);
      m.sign(f, o.s0 + 0.5, b - 0.95, o.s1 - 0.5, b - 0.2, -0.07, { text: 'OUE DOWNTOWN CAR PARK', color: '#dcb83a', glow: 0.7, font: 'condensed', weight: 600 });
      m.use(M.yellow); m.box(f, c - 0.2, a, -6, c + 0.2, a + 1.1, -5.6, 31);
      m.use({ mat: 'paint', tint: '#d8d8d8' }); m.box(f, o.s0 + 0.4, a + 0.9, -5.85, o.s1 - 0.4, a + 1.0, -5.75, ALL);
    } else {
      const u: Unit = { kind: 'lobby', name: 'Downtown Gallery', sign: GOLD };
      m.reveal(f, o.s0, a, o.s1, b, -1.5, 0);
      const door = interior(m, f, o.s0, o.s1, a, b, -1.5, 6, u, 77);
      shopfront(m, f, o.s0, o.s1, a, b, -1.5, door, u);
      // Shallow sheet canopy over the back entrance, eave on the outer edge.
      m.use(M.sheetPainted); extrude(m, f, o.s0 - 0.4, o.s1 + 0.4, [[1.0, b + 0.15], [0, b + 0.4]]); extrude(m, f, o.s0 - 0.4, o.s1 + 0.4, [[0, b + 0.36], [1.0, b + 0.11], [1.0, b + 0.15]]);
      spill(k, f, c, 0.6);
    }
  }
}

function vents(s0: number, s1: number, seed: number, avoid: [number, number][] = []): Hole[] {
  const out: Hole[] = [];
  for (let s = s0 + 4, i = 0; s < s1 - 8; s += 9 + hash(seed, i) * 8, i++) {
    const w = 1.5 * (1 + Math.floor(hash(seed, i, 2) * 4)), h = 7.2 + Math.floor(hash(seed, i, 3) * 4) * 2.4;
    out.push({ s0: s, s1: s + w, h0: h, h1: h + (hash(seed, i, 4) < 0.5 ? 1.4 : 2.4), kind: 'louvre' });
    if (i % 2 && !avoid.some(([a, b]) => s + 4 > a && s < b)) out.push({ s0: s + 1, s1: s + 3, h0: 0, h1: 2.6, kind: 'door' });
  }
  return out;
}

// ---------- roof ----------
function hedge(k: K, s0: number, s1: number, d0: number, d1: number, y: number, seed: number) {
  const { m, lod } = k;
  if (lod === 2) return;
  m.use(M.graniteFoot); block(m, s0, s1, d0, d1, y, y + 0.6);
  if (lod === 1) { m.use(M.leaf); block(m, s0 + 0.1, s1 - 0.1, d0 + 0.1, d1 - 0.1, y + 0.6, y + 1.3); return; }
  m.use(M.leaf3); block(m, s0 + 0.15, s1 - 0.15, d0 + 0.15, d1 - 0.15, y + 0.6, y + 1.0);
  const along = s1 - s0 > d1 - d0, n = Math.floor(Math.max(s1 - s0, d1 - d0) / 1.1);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, s = along ? s0 + (s1 - s0) * t : (s0 + s1) / 2, d = along ? (d0 + d1) / 2 : d0 + (d1 - d0) * t;
    shrub(m, at(GRID, s, y + 0.8, d), 0.9, 7, seed + i);
  }
}
function tree(k: K, s: number, d: number, y: number, hgt: number, seed: number) {
  const { m, lod } = k;
  if (lod === 2) return;
  m.use(M.deckWood); cyl(m, GRID, s, d, 0.16, y, y + hgt * 0.6, lod ? 4 : 6, 0.1, false);
  const n = lod ? 1 : 4;
  for (let i = 0; i < n; i++) {
    m.use([M.leaf, M.leaf2, M.leaf3][i % 3]);
    const o = lod ? 0 : 0.9;
    blob(m, at(GRID, s + (hash(seed, i) - 0.5) * 2 * o, y + hgt * (0.7 + hash(seed, i, 2) * 0.2), d + (hash(seed, i, 3) - 0.5) * 2 * o), lod ? hgt * 0.3 : hgt * 0.22, seed + i);
  }
}
/** Dark set-back upper storey with vertical fins. */
function setback(k: K, s0: number, s1: number, d0: number, d1: number, top: number) {
  const { m, lod, g } = k, y0 = g + H.roof - 0.3, y1 = g + top;
  m.use(M.roof); slabY(m, s0, s1, d0, d1, y1 - (lod ? 0 : 0.6));
  ring(s0, s1, d0, d1).forEach((f, i) => {
    const glazed = i === 0 || i === 3;
    if (lod > 0 || !glazed) {
      m.use(M.clad); m.rect(f, 0, y0, f.len, y1, lod === 1 ? -0.3 : 0);
      if (lod === 0) {
        m.use(M.louvreTex); for (let s = 3; s < f.len - 8; s += 12) m.box(f, s, y0 + 2, 0, s + 6, y0 + 4.4, 0.06, OUT);
        m.use(M.joint); m.rect(f, 0, y1 - 1.25, f.len, y1 - 1.15, 0.03);
      }
      if (glazed && lod === 1) m.pane(f, 1, y0 + 1.5, f.len - 1, y1 - 1.2, -0.2, { ...far('office', s0 + i, 0.6, 0.3, [4, 4]), bars: [4, 1], frame: [0.3, 0], frameColor: '#4a4d51' });
      return;
    }
    m.use(M.clad); m.box(f, 0, y0, -0.5, f.len, y0 + 1.5, 0, 1 | 16); m.box(f, 0, y1 - 1.2, -0.5, f.len, y1, 0.05, 1 | 2 | 16 | 32);
    m.pane(f, 0, y0 + 1.5, f.len, y1 - 1.2, -0.5, { room: 'office-open', tint: '#5c6670', lit: 0.4, kelvin: 3600, reflect: 0.5, cell: [4, y1 - y0 - 2.7], litShare: 0.3, seed: s0 + i });
    m.use(M.clad2); for (let s = 0; s <= f.len - 0.1; s += 1.0) m.box(f, s, y0 + 1.5, -0.5, s + 0.12, y1 - 1.2, 0.05, OUT);
  });
}

export function south(k: K) {
  const { m, lod, g } = k, f = GRID, end = F(0, -DEEP, 0, 0), rear = F(SPLIT, -DEEP, 0, -DEEP);
  southFront(k);

  // Maxwell Road end.
  endWall(k, end, 0, DEEP, 30);
  gallerySign(k, end, 14, g + LAY.south[1] - 0.3);

  // Maxwell Link.
  const holes: Hole[] = [{ s0: 80, s1: 88, h0: 0, h1: 4.4, kind: 'park' }, { s0: 66, s1: 73, h0: 0, h1: 4.2, kind: 'entry' }, ...vents(0, SPLIT, 5, [[64, 90]])];
  rearWall(k, rear, 0, SPLIT, holes);

  // Roof gardens and the serviced-apartment pool deck.
  m.use(M.paving); slabY(m, 0.3, SPLIT, -DEEP, -0.3, g + H.roof - (lod ? 0 : 0.3));
  hedge(k, 4, 108, -2.2, -0.8, g + H.roof - 0.3, 1);
  hedge(k, 0.8, 2.2, -26, -3, g + H.roof - 0.3, 200);
  setback(k, 14, 104, -28.8, -5, H.deck);
  const y = g + H.deck - (lod ? 0 : 0.6);
  m.use(M.deckWood); slabY(m, 16, 66, -25, -7, y + 0.05);
  m.use(M.water); slabY(m, 34, 60, -19, -11, y + 0.1);
  if (lod < 2) {
    m.use({ mat: 'limestone', tint: '#c8c2b6', wear: 0.3 });
    block(m, 33.6, 60.4, -19.4, -19, y, y + 0.25); block(m, 33.6, 60.4, -11, -10.6, y, y + 0.25); block(m, 33.6, 34, -19, -11, y, y + 0.25); block(m, 60, 60.4, -19, -11, y, y + 0.25);
    for (let s = 36; s < 60; s += 5) {
      m.use(M.canvas); block(m, s, s + 3.2, -24, -20.8, y + 2.6, y + 2.8, 63);
      if (lod === 0) {
        m.use(M.black); for (const a of [s, s + 3.1]) for (const b of [-24, -20.9]) block(m, a, a + 0.1, b, b + 0.1, y, y + 2.6, 15);
        m.use({ mat: 'fabric', tint: '#b8a888' }); block(m, s + 0.5, s + 2.7, -23.5, -21.3, y, y + 0.45);
        m.use(M.canvas); block(m, s + 0.5, s + 1.3, -10, -8, y + 0.1, y + 0.4); block(m, s + 1.8, s + 2.6, -10, -8, y + 0.1, y + 0.4);
      }
    }
    m.use(M.glass); if (lod === 0) { m.rect(f, 14.2, y, 103.8, y + 1.6, -5.5); side(m, f, 14.5, y, y + 1.6, -26.8, -5.5, -1); }
  }
  for (let i = 0; i < 6; i++) tree(k, 18 + i * 8.5, -25.8, y, 4 + hash(i, 9) * 2, 40 + i * 5);
  for (let i = 0; i < 4; i++) tree(k, 6 + (i % 2) * 4, -22 + i * 5, g + H.roof - 0.3, 5 + hash(i, 8) * 2, 90 + i * 5);
  // Edible garden beds.
  if (lod < 2) for (let i = 0; i < 4; i++) hedge(k, 18 + i * 3.5, 19.6 + i * 3.5, -22, -10, y, 300 + i * 20);
}

export function north(k: K) {
  const { m, g } = k, rear = F(LEN, -DEEP, SPLIT, -DEEP), R = LEN - LAY.t1;
  northFront(k);
  rearWall(k, rear, 0, R, [{ s0: 30, s1: 38, h0: 0, h1: 4.4, kind: 'park' }, ...vents(0, R, 9, [[28, 40]])]);
  rearWall(k, rear, R, LEN - SPLIT, vents(R, LEN - SPLIT, 12).filter((o) => o.kind === 'louvre'), true);
  m.use(M.frame); slabY(m, SPLIT, LAY.t1, -DEEP, T2.d0 - 0.15, g + H.parapet);
}
