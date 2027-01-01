// Members added by day to the street frontage of Towers 1 and 2, placed from street photographs along Straits View:
// the cable-stayed drop-off canopy on two masts, four lettered sign slabs, trussed glass canopies, red piers on
// Tower 1's north face, a colonnade of granite piers on Tower 2's west face and a deep canopy at its south corner.
import type { MeshBuilder, Surface, Vec2, Vec3 } from '../_kit/kit';
import { F1, F2, T1, T2, rect } from './layout';
import { frontSurface } from './mbfc-front-fit';
import { along, cheek, deck, face4, pane, sides, type Side } from './shape';

const LOBBY = 9;
type C3 = readonly [number, number, number];
let G = 0;
const cache = new Map<string, Surface>();
const S = (fin: number, c: C3, a = 1, b = 1) => {
  const k = `${fin}|${c}|${a}|${b}|${G}`;
  let s = cache.get(k);
  if (!s) cache.set(k, (s = frontSurface(fin, c, a, b, G)));
  return s;
};

const GRANITE: C3 = [0.034, 0.035, 0.042], CLAD: C3 = [0.085, 0.086, 0.092], DARK: C3 = [0.024, 0.025, 0.03];
const WHITE: C3 = [0.5, 0.53, 0.56];

/** Upright face centred on (x, z), `w` wide, looking along (nx, nz). */
function face(x: number, z: number, nx: number, nz: number, w: number): Side {
  const l = Math.hypot(nx, nz); nx /= l; nz /= l;
  // u runs to the right seen from outside; n = (-dz, dx).
  const dx = nz, dz = -nx;
  const a: Vec2 = [x - (dx * w) / 2, z - (dz * w) / 2], b: Vec2 = [x + (dx * w) / 2, z + (dz * w) / 2];
  return { a, b, a1: a, b1: b, y0a: 0, y0b: 0, y1a: LOBBY, y1b: LOBBY, n: [nx, nz], len: w, i: 0 };
}

/** Quad on a side with its own texture coordinates. */
function card(b: MeshBuilder, s: Surface, d: Side, u0: number, u1: number, y0: number, y1: number, o: number, uv: readonly [number, number, number, number] = [0, 0, 1, 1], width = 0) {
  const A = along(d);
  b.shade({ phase: width }, () => {
    b.begin(s);
    face4(b, A.at(u0, y0, o), A.at(u1, y0, o), A.at(u1, y1, o), A.at(u0, y1, o), [d.n[0], 0, d.n[1]], uv[0], uv[2], uv[1], uv[3]);
  });
}

/** Box on a wall with separate front, side and underside finishes. */
function block(b: MeshBuilder, d: Side, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, front: Surface, under?: Surface, top = false) {
  pane(b, front, d, u0, u1, y0, y1, o1);
  b.shade({ glow: 0.75 }, () => { cheek(b, front, d, u0, y0, y1, o0, o1, -1); cheek(b, front, d, u1, y0, y1, o0, o1, 1); });
  if (under) deck(b, under, d, u0, u1, y0, o0, o1, true);
  if (top) deck(b, front, d, u0, u1, y1, o0, o1);
}

/** Pier whose front carries its own across-face coordinate and whose returns sit in shade. */
function pier(b: MeshBuilder, d: Side, u0: number, u1: number, y0: number, y1: number, o0: number, o1: number, s: Surface) {
  card(b, s, d, u0, u1, y0, y1, o1, [0, y0, u1 - u0, y1], u1 - u0);
  b.shade({ glow: 0.65 }, () => { cheek(b, s, d, u0, y0, y1, o0, o1, -1); cheek(b, s, d, u1, y0, y1, o0, o1, 1); });
}

/** Free-standing board: printed front and back, plain edges. */
function board(b: MeshBuilder, d: Side, h: number, th: number, front: (d: Side) => void, edge: Surface, y0 = -0.3) {
  const m = along(d).at(d.len / 2, 0, -th);
  const back = face(m[0], m[2], -d.n[0], -d.n[1], d.len);
  front(d); front(back);
  b.shade({ glow: 0.6 }, () => { cheek(b, edge, d, 0, y0, h, -th, 0, -1); cheek(b, edge, d, d.len, y0, h, -th, 0, 1); });
  deck(b, edge, d, 0, d.len, h, -th, 0);
}

function totem(b: MeshBuilder, x: number, z: number, nx: number, nz: number, h = 4.2) {
  const d = face(x, z, nx, nz, 1.3), s = S(8, [0.8, 0.72, 0.66]);
  board(b, d, h, 0.35, (q) => card(b, s, q, 0, 1.3, -0.3, h, 0, [0, -0.07, 1, 1]), S(0, [0.45, 0.13, 0.01]));
}

const find = (ring: readonly Vec2[], test: (d: Side) => boolean) => sides(ring, ring, 0, LOBBY).find(test)!;

/** White truss along the edge of a glass canopy, hung on tie rods. `glass` adds the panes. */
function truss(b: MeshBuilder, d: Side, u0: number, u1: number, y: number, reach: number, glass: boolean) {
  const A = along(d), n = Math.max(1, Math.round((u1 - u0) / 3)), w = (u1 - u0) / n;
  const st = S(0, WHITE), o = reach - 0.25;
  b.beam(st, A.at(u0, y + 0.05, o), A.at(u1, y + 0.05, o), 0.12, 0.14);
  b.beam(st, A.at(u0, y + 0.5, o), A.at(u1, y + 0.5, o), 0.1, 0.1);
  for (let i = 0; i < n * 2; i++) {
    const a = u0 + (i * w) / 2, c = a + w / 2;
    b.beam(st, A.at(a, y + (i % 2 ? 0.5 : 0.05), o), A.at(c, y + (i % 2 ? 0.05 : 0.5), o), 0.07);
  }
  for (let i = 0; i <= n; i++) {
    const u = u0 + i * w;
    if (glass) b.beam(st, A.at(u, y - 0.08, -0.5), A.at(u, y - 0.08, reach), 0.1, 0.16, true);
    if (i % 2 === 0 || i === n) b.strut(st, A.at(u, y + 0.5, o), A.at(u, y + 2.2, 0.05), 0.05, 4);
  }
  if (glass) {
    const g = S(10, [0.13, 0.2, 0.21]);
    deck(b, g, d, u0, u1, y, -0.5, reach, true);
    deck(b, g, d, u0, u1, y + 0.02, -0.5, reach);
  }
}

/** Long drop-off canopy beside the road between the towers, stayed from two leaning masts. */
function dropOff(b: MeshBuilder) {
  const x0 = -8, x1 = 4, z0 = -39, z1 = -13.5, y = 7.2, th = 0.6;
  const ring = rect(x0, z0, x1, z1);
  const fascia = S(13, [0.16, 0.18, 0.22]), soffit = S(3, [0.11, 0.13, 0.17], x0, x1);
  for (const d of sides(ring, ring, y, y + th)) {
    pane(b, fascia, d, 0, d.len, y + 0.15, y + th, 0);
    // Chamfered lower edge.
    const A = along(d);
    b.shade({ glow: 0.7 }, () => b.quad(fascia, A.at(0.3, y, -0.3), A.at(d.len - 0.3, y, -0.3), A.at(d.len, y + 0.15, 0), A.at(0, y + 0.15, 0)));
  }
  b.cap(soffit, rect(x0 + 0.3, z0 + 0.3, x1 - 0.3, z1 - 0.3), y, true);
  b.cap(fascia, ring, y + th);
  const col = S(6, [0.2, 0.215, 0.23], y), mast = S(6, [0.6, 0.64, 0.68], 0), stay = S(0, [0.5, 0.54, 0.58]);
  // Clear of the planting bed under the north end.
  const mx = -4.2;
  for (const mz of [-32, -21]) {
    b.cylinder(col, mx, -0.5, mz, 0.6, y + 0.5, 16, { top: false });
    // The mast leans back from the road above the deck.
    const at = (h: number): Vec3 => [mx + h * 0.12, y + th + h, mz];
    const ringAt = (h: number, r: number) => Array.from({ length: 12 }, (_, i): Vec3 => { const a = (i / 12) * Math.PI * 2, c = at(h); return [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r]; });
    b.loft(mast, [ringAt(0, 0.5), ringAt(12, 0.34)], { capEnd: true, smooth: 60 });
    for (const dz of [-6, 6]) for (const x of [x0 + 1.2, x1 - 1.2]) {
      const z = Math.min(z1 - 0.8, Math.max(z0 + 0.8, mz + dz));
      b.strut(stay, at(11), [x, y + th, z], 0.07, 4);
      b.block(stay, x, y + th, z, 0.3, 0.3, 0.5);
    }
  }
}

/** Adds the frontage to the day shell's builder, so it shares that mesh and its program. */
export function frontage(m: MeshBuilder) {
  if (m.lod !== 0 || !m.atLeast('medium')) return;
  m.shade({ glow: 1, phase: 0 }, () => {
    m.at(F1.x, 0, F1.z, F1.rot, () => {
      // Tower 1, north face of the annex: red piers under a blue band.
      G = 1;
      const d = find(T1.annex(0), (s) => s.n[1] < -0.7);
      const red = S(5, [0.5, 0.04, 0.035]), blue = S(0, [0.03, 0.07, 0.36]), dark = S(0, DARK);
      for (const u of [6, 15, 26, 36]) pier(m, d, u - 0.9, u + 0.9, 0, 6.6, -0.5, 0.5, red);
      block(m, d, 4, 39, 6.6, 7.5, -0.5, 0.3, blue, dark);
      card(m, S(12, [1, 1, 1]), d, 18, 24, 6.6, 7.5, 0.32);

      // Truss over the glass canopy on the west face.
      G = 2;
      const w = find(T1.core, (s) => s.n[0] < -0.7);
      truss(m, w, 0.5, w.len - 0.5, 5.4, 2.1, false);

      // Four lettered slabs beside the old leaning fins, turned toward oncoming traffic.
      G = 3;
      const widths = [1.25, 0.75, 1.25, 1.25], edge = S(0, [0.3, 0.3, 0.31]);
      widths.forEach((wd, i) => {
        const q = face(-6.2 - i * 0.9, 25 + i * 3.2, -0.75, -0.65, wd), h = 5.2;
        const s = S(7, [0.5, 0.49, 0.48], i, h);
        board(m, q, h, 0.4, (f) => card(m, s, f, 0, wd, -0.3, h, 0, [0, -0.3, wd, h], wd), edge);
      });
    });

    m.at(F2.x, 0, F2.z, F2.rot, () => {
      G = 4;
      dropOff(m);
      totem(m, -6.2, -17, -0.6, -0.8, 3.8);

      // Tower 2 entrance: trussed glass canopy under the slab and round the glazed corner.
      G = 5;
      const n = find(T2.upper(0), (s) => s.n[1] < -0.7);
      truss(m, n, 22, n.len - 0.5, 5.4, 2.8, true);
      const w0 = find(T2.upper(0), (s) => s.n[0] < -0.7);
      truss(m, w0, 0.5, 7, 5.4, 3.2, false);

      // West face of the low wrap: a colonnade of granite piers between recessed glazed bays.
      G = 6;
      const granite = S(2, GRANITE, 1.2, 1.5), dark = S(0, DARK), soffit = S(4, [0.04, 0.042, 0.05]);
      const bay = (d: Side, a: number, c: number, style: number, off: number) =>
        card(m, S(9, [0.03, 0.03, 0.03], style, off), d, a, c, -0.3, LOBBY, -0.4, [0, -0.3, c - a, LOBBY], c - a);
      const w = find(T2.lower(0), (s) => s.n[0] < -0.7);
      const nr = find(T2.lower(0), (s) => s.n[1] < -0.7);
      const out = 1.1;
      pier(m, nr, nr.len - 2.2, nr.len + out, -0.5, LOBBY - 0.05, -0.5, 0.6, granite);
      const piers: [number, number][] = [[-0.6, 2.0], [10.2, 12.6], [22.4, 24.8]];
      for (const [a, c] of piers) pier(m, w, a, c, -0.5, LOBBY - 0.05, -0.5, out, granite);
      [1.5, 9].forEach((off, i) => {
        const a = piers[i][1], c = piers[i + 1][0];
        bay(w, a, c, 0, off);
        block(m, w, a, c, 5.0, 5.5, -0.5, 0.0, dark, dark);
        block(m, w, a, c, 8.2, LOBBY - 0.05, -0.5, out - 0.1, dark, soffit);
      });

      // South-west corner: a deep solid canopy over grey cladding and glazing, on round columns.
      G = 7;
      const s = find(T2.lower(0), (q) => q.n[1] > 0.7);
      const clad = S(14, CLAD, 1.5, 1.2), fascia = S(0, [0.075, 0.077, 0.085]);
      const col = S(6, [0.09, 0.092, 0.1], 6.4), from = piers[2][1], top = 6.4;
      bay(w, from, w.len - 4, 0, 0.5);
      block(m, w, w.len - 4, w.len + 0.2, -0.5, top, -0.5, 0.2, clad);
      block(m, s, -0.2, 4.5, -0.5, top, -0.5, 0.2, clad);
      bay(s, 4.5, 14.9, 1, 6);
      // Band between the canopy and the tower above.
      block(m, w, from, w.len + 0.5, 7.4, LOBBY - 0.05, -0.5, 0.5, dark);
      block(m, s, -0.5, 15, 7.4, LOBBY - 0.05, -0.5, 0.5, dark);
      block(m, w, from, w.len + 6, top, 7.4, -0.5, 2.0, fascia, soffit, true);
      block(m, s, 0.5, 15, top, 7.4, 0.5, 6, fascia, soffit, true);
      for (const p of [along(w).at(w.len + 5, 0, 1.3), along(s).at(12, 0, 5)]) m.cylinder(col, p[0], -0.5, p[2], 0.4, 6.9, 14, { top: false });
      totem(m, -10.2, 40.5, -0.7, -0.7, 3.8);
    });
  });
}
