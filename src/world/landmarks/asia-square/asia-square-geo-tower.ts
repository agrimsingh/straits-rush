// Remodelled towers: bar colours assigned per face, long cascading spandrel bars, narrow slots with slab edges
// and a solid stepped crown on Tower 1.
import type { MeshBuilder, Surface } from '../_kit/kit';
import { G, PANE } from './asia-square-geo-mats';
import { bar, flat, front, hash } from './geom';
import { M } from './mats';
import { TOP, cellX, cellZ, type Tower } from './plan';

const BASE = TOP - 1;
/** Half width and depth of the slots between columns. */
export const GEO_GAP = 0.9;
const SLOT = 1.8;

// W white, G grey, D faint grey, P plain. Faces in order S, E, N, W; each string runs left to right seen from outside.
const FACES: Record<1 | 2, string[]> = {
  1: ['GGW', 'WGW', 'WWG', 'GWW'],
  2: ['WGW', 'WWG', 'GWG', 'WGD'],
};
/** Plant louvres: faces and columns that carry one. */
const VENTS: Record<1 | 2, string[]> = {
  1: ['110', '010', '001', '100'],
  2: ['100', '000', '000', '000'],
};

// Bar runs read off photographs, bottom to top, in fourteenths of a column.
const RUNS2 = [
  '3-8 0-4,7-14 5-11 11-14 4-7 0-4,9-14 7-14 0-4,11-14 3-8,11-14 0-8 8-13 7-13 0-6 8-13 6-13 0-6,11-14 8-13 0-7 0-4,8-13 3-9 0-6 6-12 1-8 8-13',
  '0-9 2-7 8-12 6-7 0-7,13-14 3-7 7-13 0-6 5-12 8-12 0-6 4-11 0-4 6-12 4-8 5-10 0-5 0-4 0-6 7-13 4-11 0-7 6-14 0-6',
  '0-6 7-12 3-10 9-14 0-5,8-12 4-11 0-7 6-13 2-8 8-14 0-8 5-10 9-14 1-8 6-12 0-5 3-11 8-14 0-6,10-14 4-10 7-13 0-7 5-12 2-7',
];
const RUNS1 = [
  '0-8 6-14 2-9 0-5,8-14 5-12 0-7 7-14 3-11 0-6 8-14 0-9 6-12 1-8 9-14 0-7,10-14 4-12 0-6 7-14 2-10 8-14 0-8 5-13',
  '0-7,10-14 5-14 0-6 4-11 0-4,7-14 2-10 8-14 0-9 6-14 0-5,8-13 3-11 7-14 0-8 9-14 0-6,9-14 4-12 0-10 7-14 1-7 6-14',
];
const parse = (s: string) => s.split(' ').map((r) => r.split(',').map((p) => p.split('-').map(Number) as [number, number]));
const R2 = RUNS2.map(parse), R1 = RUNS1.map(parse);

interface Face { w: number; y0: number; y1: number; kind: string; vent: boolean; seed: number; inner: boolean; lowVent: boolean }

function runs(t: Tower, f: Face, k: number, top: number): [number, number][] {
  const r = hash(f.seed, 3.1);
  let set: [number, number][][];
  if (t.id === 1) set = R1[k > top - 24 && f.kind === 'W' ? 1 : 0];
  else set = R2[Math.floor(r * 3)];
  const i = (k + Math.floor(hash(f.seed, 5.7) * set.length)) % set.length;
  const flip = hash(f.seed, 8.3) < 0.5;
  return set[i].map(([a, c]) => (flip ? [14 - c, 14 - a] : [a, c]));
}

function face(b: MeshBuilder, t: Tower, f: Face) {
  const F = t.floor, hw = f.w / 2;
  const n = Math.max(2, Math.round(f.w / PANE)), pw = f.w / n;
  const u0 = f.seed * 37.5;
  const glz = (s: Surface, y0: number, y1: number, z = 0) => {
    if (y1 - y0 > 0.05) b.quad(s, [-hw, y0, z], [hw, y0, z], [hw, y1, z], [-hw, y1, z], [u0, y0, u0 + n * PANE, y1]);
  };
  const recess = (s: Surface, y0: number, y1: number) => {
    const d = b.near ? -0.4 : 0;
    glz(s, y0, y1, d);
    if (!d) return;
    flat(b, M.dark, -hw, hw, y1, d, 0, true); flat(b, M.dark, -hw, hw, y0, d, 0);
    b.quad(M.dark, [-hw, y0, d], [-hw, y0, 0], [-hw, y1, 0], [-hw, y1, d]);
    b.quad(M.dark, [hw, y0, 0], [hw, y0, d], [hw, y1, d], [hw, y1, 0]);
  };
  const main = t.id === 1 ? G.t1 : G.t2, upper = t.id === 2 ? G.hotel : main;
  const p0 = t.plant * F, p1 = p0 + F;
  const far = b.lod === 2;
  const vent = f.vent && !far && f.y0 < p0 && f.y1 > p1;
  let y = f.y0;
  const lowK = 6;
  if (f.lowVent && !far) { glz(main, y, lowK * F); recess(G.vent, lowK * F, lowK * F + F * 0.7); y = lowK * F + F * 0.7; }
  if (vent) { glz(main, y, p0 + F * 0.15); recess(G.vent, p0 + F * 0.15, p1 - F * 0.15); glz(upper, p1 - F * 0.15, f.y1); }
  else if (y < p1 && f.y1 > p1 && upper !== main) { glz(main, y, p1); glz(upper, p1, f.y1); }
  else glz(y >= p1 ? upper : main, y, f.y1);

  const white = f.kind === 'W';
  const top = Math.floor(f.y1 / F);
  const crown = t.id === 1 && white;
  const out = 0.18;
  const piece = (s: Surface, x0: number, x1: number, y0: number, y1: number, caps = true) => {
    if (y1 - y0 < 0.2 || x1 - x0 < 0.2) return;
    if (b.near) bar(b, s, x0, x1, y0, y1, 0, out, caps, true);
    else front(b, s, x0, x1, y0, y1, far ? 0.5 : 0.2);
  };
  const X = (a: number) => -hw + (Math.round((a / 14) * n) * pw);

  if (!(far && (!white || f.inner))) for (let k = Math.ceil(f.y0 / F); k <= top; k++) {
    if ((k === t.plant && vent) || (f.lowVent && k === lowK)) continue;
    const fromTop = top - k;
    const yc = k * F;
    if (crown && fromTop < 6) {
      // solid cap broken by stepped openings that widen downward
      const y0 = Math.max(f.y0, yc - F / 2), y1 = Math.min(f.y1 - 0.02, yc + F / 2);
      if (fromTop === 0) { piece(G.white, -hw, hw, y0, f.y1 - 0.02, false); continue; }
      const r = (i: number) => hash(f.seed + k * 1.7, i);
      const open = 1 + fromTop * 1.6;
      const a = Math.floor(r(1) * (14 - open)), c = a + open * (fromTop > 2 ? 0.6 : 1);
      const holes: [number, number][] = [[a, c]];
      if (fromTop > 2) { const e = (a + 7) % 10; if (e > c + 1 || e + open * 0.4 < a - 1) holes.push([e, e + open * 0.4]); }
      holes.sort((p, q) => p[0] - q[0]);
      let x = 0;
      for (const [h0, h1] of holes) { piece(G.white, X(x), X(h0), y0, y1, false); x = h1; }
      piece(G.white, X(x), hw, y0, y1, false);
      continue;
    }
    const hotel = t.id === 2 && k > t.plant;
    let list = runs(t, f, k, top);
    let s = white ? G.white : f.kind === 'D' ? G.greyDim : G.grey;
    let h = F * (t.id === 2 ? 0.3 : 0.32);
    if (hotel) {
      const up = (k - t.plant) / Math.max(1, top - t.plant);
      if (f.kind !== 'W' && hash(f.seed, k) < 0.3 + 0.5 * up) continue;
      if (hash(f.seed, k + 0.5) < up * 0.45) continue;
      h = F * 0.16; s = white ? G.hotelBar : G.greyDim;
      list = list.slice(0, 1).map(([a, c]) => [a, a + Math.max(2, (c - a) * (0.9 - 0.4 * up))]);
    } else if (t.id === 1 && white && fromTop < 12 && list.length === 1) {
      const [a, c] = list[0];
      if (c < 10) list = [...list, [Math.max(c + 2, 10), 14]]; else if (a > 4) list = [[0, Math.min(a - 2, 4)], ...list];
    }
    if (far) { if (hotel && k % 2) continue; h *= 1.15; list = list.slice(0, 1); }
    const y0 = Math.max(f.y0, yc - h / 2), y1 = Math.min(f.y1 - 0.05, yc + h / 2);
    for (const [a, c] of list) piece(s, X(a), X(c), y0, y1);
  }

  if (b.near && !f.inner) {
    for (const x of [-hw, hw - 0.14]) bar(b, crown || white ? G.slab : M.mullion, x, x + 0.14, f.y0, f.y1, 0, 0.12, false);
    bar(b, crown ? G.white : M.parapet, -hw, hw, f.y1 - 0.35, f.y1, 0, out + 0.03);
    const lim = 70;
    for (let i = 1; i < n; i++) { const x = -hw + i * pw; bar(b, M.mullion, x - 0.035, x + 0.035, f.y0, Math.min(f.y1, lim), 0, 0.07, false); }
  }
}

export function geoTower(b: MeshBuilder, t: Tower) {
  const far = b.lod === 2;
  const g = far ? 0 : GEO_GAP;
  const H = (i: number, j: number) => (i < 0 || j < 0 || i > 2 || j > 2 ? -1 : t.h[j][i]);
  const box = (i: number, j: number) => [cellX(i) + (i > 0 ? g : 0), cellZ(t, j) + (j > 0 ? g : 0), cellX(i + 1) - (i < 2 ? g : 0), cellZ(t, j + 1) - (j < 2 ? g : 0)];
  const DIRS: [number, number, number][] = [[0, 1, 0], [1, 0, Math.PI / 2], [0, -1, Math.PI], [-1, 0, -Math.PI / 2]];
  // position of a column along each face, left to right
  const along = (d: number, i: number, j: number) => (d === 0 ? i : d === 1 ? 2 - j : d === 2 ? 2 - i : j);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const [x0, z0, x1, z1] = box(i, j), h = H(i, j);
    DIRS.forEach(([di, dj, rot], d) => {
      const nb = H(i + di, j + dj);
      const y0 = nb < 0 ? BASE : nb;
      if (h - y0 < 0.5) return;
      const cx = di ? (di > 0 ? x1 : x0) : (x0 + x1) / 2, cz = dj ? (dj > 0 ? z1 : z0) : (z0 + z1) / 2;
      const a = along(d, i, j);
      const f: Face = {
        w: di ? z1 - z0 : x1 - x0, y0, y1: h, kind: FACES[t.id][d][a], vent: VENTS[t.id][d][a] === '1',
        seed: t.id * 50 + (j * 3 + i) * 4 + d, inner: nb >= 0, lowVent: t.id === 2 && d === 3 && j === 2 && nb < 0,
      };
      b.at(cx, 0, cz, rot, () => {
        face(b, t, f);
        if (far && nb < 0 && a < 2) front(b, G.slot, f.w / 2 - 1.2, f.w / 2 + 1.2, y0, Math.min(h, H(i + Math.round(Math.cos(rot)), j + Math.round(-Math.sin(rot)))), 0.6);
      });
    });
    roof(b, x0, z0, x1, z1, h, t.id * 10 + j * 3 + i);
  }
  if (!g) return;
  const slot = (x: number, z: number, rot: number, h: number) => b.at(x, 0, z, rot, () => {
    b.shade({ ao: 0.7 }, () => front(b, G.slot, -g, g, BASE, h, 0));
    for (let y = Math.ceil(BASE / t.floor) * t.floor; y < h - 1; y += t.floor) {
      if (b.near) b.shade({ ao: 0.8 }, () => bar(b, G.slab, -g, g, y - 0.25, y + 0.25, 0, 0.9, true, false));
      else if (y < 140) b.shade({ ao: 0.8 }, () => front(b, G.slab, -g, g, y - 0.25, y + 0.25, 0.9));
    }
  });
  const reveal = (x: number, z: number, rot: number, w: number, y0: number, y1: number) => {
    if (y1 - y0 < 0.1) return;
    b.at(x, 0, z, rot, () => b.shade({ ao: 0.8 }, () => front(b, G.reveal, -w / 2, w / 2, y0, y1, 0)));
  };
  for (let a = 0; a < 3; a++) for (let c = 1; c < 3; c++) {
    {
      const x = cellX(c), [, z0, , z1] = box(c, a), h = Math.min(H(c - 1, a), H(c, a));
      const za = a === 0 ? z0 + SLOT : z0, zb = a === 2 ? z1 - SLOT : z1;
      flat(b, M.roof, x - g, x + g, h, za, zb);
      if (a !== 1) {
        const zc = a === 0 ? z0 + SLOT / 2 : z1 - SLOT / 2;
        reveal(x - g, zc, Math.PI / 2, SLOT, BASE, h); reveal(x + g, zc, -Math.PI / 2, SLOT, BASE, h);
        slot(x, a === 0 ? za : zb, a === 0 ? Math.PI : 0, h);
      }
    }
    {
      const z = cellZ(t, c), [x0, , x1] = box(a, c), h = Math.min(H(a, c - 1), H(a, c));
      const xa = a === 0 ? x0 + SLOT : x0, xb = a === 2 ? x1 - SLOT : x1;
      flat(b, M.roof, xa, xb, h, z - g, z + g);
      if (a !== 1) {
        const xc = a === 0 ? x0 + SLOT / 2 : x1 - SLOT / 2;
        reveal(xc, z - g, 0, SLOT, BASE, h); reveal(xc, z + g, Math.PI, SLOT, BASE, h);
        slot(a === 0 ? xa : xb, z, a === 0 ? -Math.PI / 2 : Math.PI / 2, h);
      }
    }
  }
  for (const i of [1, 2]) for (const j of [1, 2]) {
    const x = cellX(i), z = cellZ(t, j);
    const A = H(i - 1, j - 1), B = H(i, j - 1), C = H(i, j), D = H(i - 1, j);
    const n = Math.min(A, B), e = Math.min(B, C), s = Math.min(C, D), w = Math.min(D, A);
    const lo = Math.min(n, e, s, w);
    flat(b, M.roof, x - g, x + g, lo, z - g, z + g);
    reveal(x, z - g, 0, 2 * g, lo, n); reveal(x + g, z, -Math.PI / 2, 2 * g, lo, e);
    reveal(x, z + g, Math.PI, 2 * g, lo, s); reveal(x - g, z, Math.PI / 2, 2 * g, lo, w);
  }
}

function roof(b: MeshBuilder, x0: number, z0: number, x1: number, z1: number, h: number, seed: number) {
  if (b.lod === 2) { flat(b, M.roof, x0, x1, h, z0, z1); return; }
  const d = h - 1.2, t = 0.4;
  flat(b, M.roof, x0, x1, d, z0, z1);
  b.extrude(M.parapet, [[x0 + 0.1, z0 + 0.1], [x1 - 0.1, z0 + 0.1], [x1 - 0.1, z1 - 0.1], [x0 + 0.1, z1 - 0.1]], d, h - 0.05,
    { holes: [[[x0 + t, z0 + t], [x1 - t, z0 + t], [x1 - t, z1 - t], [x0 + t, z1 - t]]] });
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  if (hash(seed, 1) < 0.6) {
    for (let k = -2; k <= 2; k++) b.box(M.plant, [cx - 7, d, cz + k * 2.8 - 1], [cx + 7, d + 0.5, cz + k * 2.8 + 1], { top: M.pv });
  } else {
    b.block(M.vent, cx - 3, d, cz, 7, 2.6, 6, { top: M.plant });
    b.block(M.plant, cx + 4.5, d, cz + 2, 3.5, 1.8, 4);
  }
  if (h > 220) for (const [x, z] of [[x0 + 0.5, z0 + 0.5], [x1 - 0.5, z1 - 0.5]]) b.block(M.red, x, h, z, 0.5, 0.5, 0.5);
}
