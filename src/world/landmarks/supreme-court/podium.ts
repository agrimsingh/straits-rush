// Podium pavilions, the ground arcade and the entrance lobbies.
import type { MeshBuilder } from '../_kit/kit';
import { curtain } from './body';
import { back, blk, faces, front, glaze, hash, horiz, member, reveal, side } from './geo';
import { M } from './mats';
import { ARC, DECK, F0, FH, G, INSET, LOBBY, PAVS, PORCH, type Pav } from './plan';

const OVER = 1.6; // overhang of the pavilion roofs

/** One storey of banded cladding: stone, glass, stone, spandrel. */
function storey(b: MeshBuilder, x0: number, x1: number, y: number, z: number, seed: number) {
  const n = Math.max(1, Math.round((x1 - x0) / 1.6)), u = n * 1.6, o = Math.round(seed) * 4.8;
  const band = (s: typeof M.marble, a: number, e: number, v: number) => b.quad(s, [x0, y + a, z], [x1, y + a, z], [x1, y + e, z], [x0, y + e, z], [o, v, o + u, v + 1.15]);
  b.shade({ phase: seed }, () => { band(M.marble, 0, 1.15, 0); band(M.marble, 2.5, 3.65, 1.15); });
  band(M.spandrel, 3.65, FH, 0);
  const d = b.near ? 0.15 : 0;
  glaze(b, M.win, x0, x1, y + 1.15, y + 2.5, z - d, y, o, 1.15);
  if (b.near) {
    reveal(b, M.dark, x0, x1, y + 1.15, y + 2.5, z, d);
    for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; member(b, M.dark, x - 0.04, x + 0.04, y + 1.15, y + 2.5, z - d, 0.08); }
    // Sunshade over the glass.
    blk(b, M.alu, x0, x1, y + 2.5, y + 2.58, z, z + 0.7, 'tb');
  }
}

function pavilion(b: MeshBuilder, p: Pav, k: number) {
  const has = (f: string) => p.open.includes(f);
  const ext = (f: string, d: number) => (has(f) && f !== 'e' || has(f) && p.x1 < 50 ? d : 0);
  // Wall line sits inside the roof edge.
  const X0 = p.x0 + ext('w', OVER), X1 = p.x1 - ext('e', OVER), Z0 = p.z0 + ext('n', OVER), Z1 = p.z1 - ext('s', OVER);
  // Roof slab and terrace.
  horiz(b, M.deck, p.x0, p.x1, p.z0, p.z1, DECK);
  horiz(b, M.under, p.x0, p.x1, p.z0, p.z1, DECK - 0.45, false);
  faces(b, p.x0, p.x1, p.z0, p.z1, (l, f) => { if (has(f)) front(b, M.frame, 0, l, DECK - 0.45, DECK, 0); });

  if (b.lod === 2) {
    faces(b, X0, X1, Z0, Z1, (l, f) => {
      if (!has(f)) return;
      front(b, M.marbleG, 0, l, -3, F0, 0);
      for (let i = 0; i < 4; i++) {
        const y = F0 + i * FH;
        b.shade({ phase: k }, () => front(b, M.marble, 0, l, y, y + 1.15, 0));
        glaze(b, M.win, 0, l, y + 1.15, y + 2.5, 0, y);
        b.shade({ phase: k }, () => front(b, M.marble, 0, l, y + 2.5, y + FH, 0));
      }
    });
    return;
  }

  const A0 = p.x0 + ext('w', INSET), A1 = p.x1 - ext('e', INSET), B0 = p.z0 + ext('n', INSET), B1 = p.z1 - ext('s', INSET);
  horiz(b, M.under, X0 - ext('w', 0.5), X1 + ext('e', 0.5), Z0 - ext('n', 0.5), Z1 + ext('s', 0.5), ARC, false);
  // Fascia around the arcade.
  faces(b, X0 - ext('w', 0.5), X1 + ext('e', 0.5), Z0 - ext('n', 0.5), Z1 + ext('s', 0.5), (l, f) => {
    if (!has(f)) return;
    front(b, M.frit, 0, l, ARC, F0, 0);
    blk(b, M.dark, 0, l, F0 - 0.1, F0 + 0.05, -0.6, 0.25, 'tb');
    if (b.near) {
      member(b, M.dark, 0, l, ARC - 0.08, ARC + 0.06, 0, 0.05);
      for (let x = 2.4; x < l - 0.5; x += 2.4) member(b, M.dark, x - 0.03, x + 0.03, ARC, F0, 0, 0.04);
    }
  });
  // Ground wall.
  faces(b, A0, A1, B0, B1, (l, f) => {
    if (!has(f)) return;
    const n = Math.max(1, Math.round(l / 1.5));
    b.shade({ phase: k * 3 }, () => b.quad(M.marbleG, [0, G, 0], [l, G, 0], [l, ARC, 0], [0, ARC, 0], [0, 0, n * 1.5, 4.2]));
    if (!b.near) return;
    for (let i = 1; i < n; i++) { const x = (l * i) / n; member(b, M.dark, x - 0.04, x + 0.04, G, ARC, 0, i % 3 ? 0.04 : 0.1); }
    for (let j = 1; j < 4; j++) { const y = G + ((ARC - G) * j) / 4; member(b, M.dark, 0, l, y - 0.04, y + 0.04, 0, 0.05); }
    member(b, M.dark, 0, l, G, G + 0.15, 0, 0.08);
    for (let x = 1.5; x < l; x += 3) horiz(b, M.bulb, x - 0.15, x + 0.15, 0.9, 1.2, ARC - 0.02, false);
  });
  // Upper storeys.
  faces(b, X0, X1, Z0, Z1, (l, f) => {
    if (!has(f)) return;
    const outer = p.kind === 'end' ? f === 'w' || (f === 'n' && k === 0) || (f === 's' && k === 3) : f === 'n' || f === 's';
    const bays = Math.max(1, Math.round(l / (p.kind === 'end' ? 16 : 11.5))), bw = l / bays, w = 0.7;
    for (let i = 0; i < bays; i++) {
      const a = i * bw + (i || outer ? w : 0), e = (i + 1) * bw - (i < bays - 1 || outer ? w : 0);
      for (let j = 0; j < 4; j++) {
        const y = F0 + j * FH;
        if (p.kind === 'side' && outer && bays > 2 && i === 1 && j > 0 && j < 3) {
          front(b, M.louv, a, e, y, y + FH, -0.2); reveal(b, M.frame, a, e, y, y + FH, 0, 0.2);
          if (b.near) for (let t = 0.2; t < FH; t += 0.3) b.quad(M.dark, [a, y + t, 0], [e, y + t, 0], [e, y + t + 0.15, -0.2], [a, y + t + 0.15, -0.2]);
        } else storey(b, a, e, y, 0, k * 5 + i + (f === 'w' ? 2 : 0));
      }
      if (a > i * bw) blk(b, M.frame, i * bw, a, F0, DECK - 0.45, -0.7, 0.12, '');
      if (e < (i + 1) * bw) blk(b, M.frame, e, (i + 1) * bw, F0, DECK - 0.45, -0.7, 0.12, '');
      // Projecting shade at mid height.
      if (outer) blk(b, M.alu, i * bw, (i + 1) * bw, F0 + 2 * FH - 0.1, F0 + 2 * FH + 0.05, 0, 1.3, 'tb');
    }
    if (b.near && outer) for (let x = 1.6; x < l - 1; x += 3.2) b.beam(M.alu, [x, F0, 0.9], [x, DECK - 0.45, 0.9], 0.06);
    // Balustrade on the terrace edge.
    if (outer) {
      blk(b, M.alu, 0, l, DECK + 1.0, DECK + 1.08, 1.2, 1.3);
      if (b.near) {
        front(b, M.glass, 0, l, DECK, DECK + 1.0, 1.25);
        for (let x = 0; x <= l; x += l / Math.round(l / 2.4)) blk(b, M.alu, x - 0.03, x + 0.03, DECK, DECK + 1.0, 1.22, 1.28, 'k');
      }
    }
  });
  // Slim columns carrying the roof, and piers in the arcade.
  const col = (x: number, z: number) => b.cylinder(M.column, x, -0.5, z, 0.28, DECK + 0.1, b.pick(14, 6), { top: false });
  const c = 0.45;
  const xs: number[] = [], zs: number[] = [];
  if (ext('w', 1)) xs.push(p.x0 + c);
  if (ext('e', 1)) xs.push(p.x1 - c);
  if (ext('n', 1)) zs.push(p.z0 + c);
  if (ext('s', 1)) zs.push(p.z1 - c);
  for (const x of xs) for (const z of zs) col(x, z);
  for (const z of zs) {
    const n = Math.round((p.x1 - p.x0) / 9);
    for (let i = 1; i < n; i++) {
      const x = p.x0 + ((p.x1 - p.x0) * i) / n;
      col(x, z);
      const pz = z < 0 ? z + 1.4 : z - 1.4;
      blk(b, M.frame, x - 0.4, x + 0.4, G, ARC, pz - 0.4, pz + 0.4, 'k');
    }
  }
  for (const x of xs) if (p.z1 - p.z0 > 14) col(x, (p.z0 + p.z1) / 2);
}

export function podium(b: MeshBuilder) { PAVS.forEach((p, k) => pavilion(b, p, k)); }

/** Entrance in the current frame, centred on m. `reach` is how far the porch canopy projects. */
export function entrance(b: MeshBuilder, m: number, hw: number, reach: number) {
  const x0 = m - hw, x1 = m + hw, top = PORCH + 0.5, z = b.lod === 2 ? 0 : -0.8;
  curtain(b, M.atrium, x0, x1, top, DECK, z, 1.4);
  if (z) { side(b, M.frame, x0, -1, DECK, z, 0, 1); side(b, M.frame, x1, -1, DECK, z, 0, -1); }
  // Porch canopy.
  const c0 = x0 - 0.8, c1 = x1 + 0.8;
  blk(b, M.steel, c0, c1, PORCH, top, z, reach, 't');
  horiz(b, M.under, c0, c1, z, reach, PORCH, false);
  if (b.lod < 2) for (const x of [c0 + 0.6, c1 - 0.6]) b.cylinder(M.column, x, G, reach - 0.6, 0.2, PORCH - G, b.pick(12, 6), { top: false });
  if (!b.near) { glaze(b, M.atrium, x0, x1, -1, PORCH + 0.5, z, G); return; }

  for (let x = c0 + 1.5; x < c1 - 1; x += 2.2) for (let t = 1.5; t < reach - 0.5; t += 2.5) horiz(b, M.bulb, x - 0.15, x + 0.15, t - 0.15, t + 0.15, PORCH - 0.02, false);
  // Glazed screen and doors.
  front(b, M.glass, x0, x1, G, 5.4, z);
  front(b, M.dark, x0, x1, 5.4, top, z);
  const n = 8;
  for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; blk(b, M.dark, x - 0.05, x + 0.05, G, top, z - 0.08, z + 0.08, 'k'); }
  blk(b, M.dark, x0, x1, 3.1, 3.3, z - 0.1, z + 0.1);
  for (const k of [-1.5, -0.5, 0.5, 1.5]) {
    const x = m + (k * (x1 - x0)) / n, w = (x1 - x0) / n / 2 - 0.08;
    blk(b, M.alu, x - w, x + w, G, G + 0.2, z - 0.04, z + 0.04, 'tk');
    blk(b, M.alu, x - w, x + w, 2.95, 3.1, z - 0.04, z + 0.04, 'bk');
    for (const s of [-1, 1]) b.cylinder(M.alu, x + s * 0.12, 0.9, z + 0.1, 0.02, 1.0, 6);
  }
  horiz(b, M.band, m - 3.5, m + 3.5, z, z + 2.5, G + 0.015);

  // Lobby.
  const zb = z - LOBBY, ceil = 5.4, lx0 = x0 - 1.5, lx1 = x1 + 1.5;
  b.shade({ glow: (_x, _y, q) => 1 - (0.7 * (z - q)) / LOBBY, phase: (x, _y, q) => 0.45 + 0.55 * Math.max(0, Math.cos((x - m) * 1.1) * Math.cos((q - z) * 1.05)) }, () => {
    const N = 6;
    for (let i = 0; i < N; i++) for (let j = 0; j < 4; j++) {
      const a = lx0 + ((lx1 - lx0) * i) / N, e = lx0 + ((lx1 - lx0) * (i + 1)) / N, p = zb + (LOBBY * j) / 4, q = zb + (LOBBY * (j + 1)) / 4;
      horiz(b, M.inFloor, a, e, p, q, G + 0.01); horiz(b, M.inCeil, a, e, p, q, ceil, false);
      if (j === 0) { front(b, M.inWall, a, e, G, 2.7, zb); front(b, M.inWall, a, e, 2.7, ceil, zb); }
      if (i === 0) { side(b, M.inWall, lx0, G, ceil, p, q, 1); side(b, M.inWall, lx1, G, ceil, p, q, -1); }
    }
    back(b, M.inWall, lx0, x0, G, ceil, z); back(b, M.inWall, x1, lx1, G, ceil, z);
    // Timber feature wall and reception desk.
    blk(b, M.inWood, m - 3.5, m + 3.5, G, 4.2, zb, zb + 0.15, 't');
    blk(b, M.inWood, lx0 + 1.5, lx0 + 5.5, G, 1.05, zb + 2.2, zb + 3.0);
    blk(b, M.inCeil, lx0 + 1.4, lx0 + 5.6, 1.05, 1.12, zb + 2.1, zb + 3.1);
    // Security screening lanes.
    for (let i = -1; i <= 2; i++) {
      const x = m + i * 1.8;
      for (const s of [-0.5, 0.5]) blk(b, M.inSteel, x + s - 0.06, x + s + 0.06, G, 2.3, z - 4.6, z - 4.0, 'k');
      blk(b, M.inSteel, x - 0.56, x + 0.56, 2.3, 2.5, z - 4.6, z - 4.0);
      if (i < 2) blk(b, M.inDark, x + 0.65, x + 1.15, G, 1.2, z - 5.4, z - 3.4, 'tk');
    }
    for (const s of [-1, 1]) blk(b, M.inWall, m + s * (hw - 0.5) - 0.35, m + s * (hw - 0.5) + 0.35, G, ceil, z - 2.6, z - 1.9, 'k');
    for (let i = 0; i < 3; i++) blk(b, M.inDark, lx1 - 1.2, lx1 - 0.5, G, 0.5 + hash(i) * 0.05, z - 7.5 + i * 1.8, z - 6.1 + i * 1.8, 'tk');
  });
  for (let x = lx0 + 1.5; x < lx1 - 1; x += 2.6) for (let q = zb + 1.5; q < z - 0.5; q += 2.8) horiz(b, M.bulbIn, x - 0.5, x + 0.5, q - 0.12, q + 0.12, ceil - 0.03, false);
}
