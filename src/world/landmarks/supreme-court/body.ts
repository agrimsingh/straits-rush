// Upper court blocks, the atria between them and the roof.
import type { MeshBuilder, Surface } from '../_kit/kit';
import { blk, both, edge, faces, front, glaze, hash, horiz, member, reveal, side } from './geo';
import { M } from './mats';
import { AX, AZ, CORE, CX, CZ, DECK, GAP, INSET, PLANT, PZ, SLOT, TOP, UX0, UX1, UZ, edgeX } from './plan';

/** Slatted canopy over a rectangle, rafters running along x or z. */
export function canopy(b: MeshBuilder, x0: number, x1: number, z0: number, z1: number, y: number, alongX: boolean, pitch = 2.4) {
  const t = 0.35;
  if (b.lod > 0) {
    const s = alongX ? M.slatsU : M.slats;
    both(b, s, [[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], [x0, z1, x1, z0]);
    if (b.lod === 1) {
      blk(b, M.alu, x0, x1, y - t, y + 0.05, z1 - 0.3, z1); blk(b, M.alu, x0, x1, y - t, y + 0.05, z0, z0 + 0.3);
      blk(b, M.alu, x0, x0 + 0.3, y - t, y + 0.05, z0, z1); blk(b, M.alu, x1 - 0.3, x1, y - t, y + 0.05, z0, z1);
    }
    return;
  }
  const [L, Wd] = alongX ? [x1 - x0, z1 - z0] : [z1 - z0, x1 - x0];
  // Local x runs along the rafters.
  b.at(x0, 0, alongX ? z0 : z1, alongX ? 0 : Math.PI / 2, () => {
    const n = Math.max(2, Math.round(Wd / pitch));
    for (let i = 0; i <= n; i++) { const z = 0.12 + ((Wd - 0.24) * i) / n; blk(b, M.steel, 0, L, y - t - 0.1, y, z - 0.1, z + 0.1); }
    const m = Math.max(1, Math.round(L / 6));
    for (let i = 0; i <= m; i++) { const x = 0.15 + ((L - 0.3) * i) / m; blk(b, M.alu, x - 0.15, x + 0.15, y - t - 0.25, y + 0.02, 0, Wd); }
    for (let x = 0.5; x < L - 0.3; x += 0.5) {
      b.quad(M.alu, [x - 0.17, y + 0.12, Wd], [x + 0.17, y + 0.02, Wd], [x + 0.17, y + 0.02, 0], [x - 0.17, y + 0.12, 0], [0, 0, 0.35, Wd]);
      b.quad(M.alu, [x + 0.17, y + 0.02, Wd], [x - 0.17, y + 0.12, Wd], [x - 0.17, y + 0.12, 0], [x + 0.17, y + 0.02, 0], [0, 0, 0.35, Wd]);
    }
  });
}

/** Pale frame around recessed marble bays. */
function framed(b: MeshBuilder, x0: number, x1: number, bays: number, split: boolean) {
  const y0 = DECK, y1 = TOP, w = 0.8, d = b.lod === 2 ? 0 : 0.45;
  const lo = y0 + 0.9, hi = y1 - 0.9;
  if (b.lod === 2) { front(b, M.frame, x0, x1, y0, y1, 0); front(b, M.marbleUp, x0 + w, x1 - w, lo, hi, 0.4); return; }
  front(b, M.frame, x0, x1, hi, y1, 0); front(b, M.frame, x0, x1, y0, lo, 0);
  const bw = (x1 - x0 - w) / bays;
  for (let i = 0; i <= bays; i++) front(b, M.frame, x0 + i * bw, x0 + i * bw + w, lo, hi, 0);
  for (let i = 0; i < bays; i++) {
    const a = x0 + i * bw + w, e = x0 + (i + 1) * bw;
    const rows: [number, number][] = split ? [[lo, (lo + hi) / 2 - 0.6], [(lo + hi) / 2 + 0.6, hi]] : [[lo, hi]];
    if (split) front(b, M.frame, a, e, rows[0][1], rows[1][0], 0);
    for (const [p, q] of rows) {
      reveal(b, M.frame, a, e, p, q, 0, d);
      // Fit whole panels: 1.75 × 1.25 cells.
      const nx = Math.max(2, Math.round((e - a) / 3.4)), ny = Math.round((q - p) / 1.3);
      b.shade({ phase: i + Math.round(x0) }, () => b.quad(M.marbleUp, [a, p, -d], [e, p, -d], [e, q, -d], [a, q, -d], [0, 0, nx * 3.5, ny * 1.25]));
      if (b.near) {
        for (let k = 1; k < nx; k++) { const x = a + ((e - a) * k) / nx; member(b, M.alu, x - 0.05, x + 0.05, p, q, -d, 0.1); }
        for (let k = 1; k < ny; k++) { const y = p + ((q - p) * k) / ny; member(b, M.alu, a, e, y - 0.03, y + 0.03, -d, 0.05); }
      }
    }
  }
}

/** Curtain wall with modelled mullions up close. */
export function curtain(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, base: number) {
  const [cw, ch] = s.cell, nx = Math.max(1, Math.round((x1 - x0) / cw)), ny = Math.max(1, Math.round((y1 - y0) / ch));
  const off = Math.round(x0) * cw;
  b.shade({ phase: base }, () => b.quad(s, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], [off, 0, off + nx * cw, ny * ch]));
  if (!b.near) return;
  for (let i = 1; i < nx; i++) { const x = x0 + ((x1 - x0) * i) / nx; member(b, M.dark, x - 0.05, x + 0.05, y0, y1, z, 0.14); }
  for (let j = 1; j < ny; j++) { const y = y0 + ((y1 - y0) * j) / ny; member(b, M.dark, x0, x1, y - 0.04, y + 0.04, z, 0.06); }
}

/** Recessed glazed atrium between two blocks. */
function atrium(b: MeshBuilder, x0: number, x1: number, y0: number, y1: number, d: number) {
  if (b.lod === 2) { glaze(b, M.atrium, x0, x1, y0, y1, 0, 1.4); return; }
  side(b, M.frame, x0, y0, y1, -d, 0, 1); side(b, M.frame, x1, y0, y1, -d, 0, -1);
  curtain(b, M.atrium, x0, x1, y0, y1, -d, 1.4);
}

export function upper(b: MeshBuilder) {
  const z0 = CZ - UZ, z1 = CZ + UZ, cut = b.lod === 2 ? 0 : 2.5, L = UX1 - UX0 - cut, mid = CX - UX0 - cut;
  const long = (flip: boolean) => {
    const m = flip ? L - mid : mid;
    framed(b, 0, m - AX, 3, false); framed(b, m + AX, L, 3, false);
    atrium(b, m - AX, m + AX, DECK, TOP, 1.2);
  };
  edge(b, [UX0 + cut, z1], [UX1, z1], () => long(false));
  edge(b, [UX1, z0], [UX0 + cut, z0], () => long(true));
  edge(b, [UX0, z0], [UX0, z1], (l) => {
    const d = cut;
    for (const [a, e] of [[0, SLOT], [l - SLOT, l]]) {
      curtain(b, M.slot, a, e, DECK, TOP, -d, DECK);
      if (d) { side(b, M.frame, a === 0 ? e : a, DECK, TOP, -d, 0, a === 0 ? -1 : 1); }
    }
    framed(b, SLOT, UZ - AZ, 1, true); framed(b, UZ + AZ, l - SLOT, 1, true);
    atrium(b, UZ - AZ, UZ + AZ, DECK, TOP, 1.2);
  });
  edge(b, [UX1, z1], [UX1, z0], (l) => curtain(b, M.slot, 0, l, DECK, TOP, 0, DECK));

  // Roof.
  for (const s of [-1, 1]) {
    const zi = CZ + s * AZ, zo = CZ + s * (UZ - SLOT), ze = CZ + s * UZ;
    const [a, e] = s < 0 ? [zo, zi] : [zi, zo], [c, f] = s < 0 ? [ze, zo] : [zo, ze];
    for (const [p, q] of [[UX0, CX - AX], [CX + AX, UX1]]) {
      horiz(b, M.roof, p, q, a, e, TOP);
      horiz(b, M.skylight, Math.max(p, UX0 + cut), q, c, f, TOP);
      if (b.lod < 2) {
        // Raised kerbs around the roof decks.
        const k = 0.4;
        blk(b, M.frame, p, q, TOP, TOP + 0.7, zo - k, zo + k, 'tk');
        blk(b, M.frame, p, q, TOP, TOP + 0.5, zi - k, zi + k, 'tk');
        blk(b, M.frame, p, p + 0.6, TOP, TOP + 0.5, a, e, 'tk');
        blk(b, M.frame, q - 0.6, q, TOP, TOP + 0.5, a, e, 'tk');
        blk(b, M.frame, Math.max(p, UX0 + cut), q, TOP, TOP + 0.3, Math.min(ze, ze - s * 0.6), Math.max(ze, ze - s * 0.6), 'tk');
      }
      if (b.near) for (let x = p + 4; x < q - 1; x += 3) blk(b, M.alu, x - 0.08, x + 0.08, TOP, TOP + 0.15, c, f, 't');
    }
    horiz(b, M.skylight, CX - AX, CX + AX, Math.min(zi, ze), Math.max(zi, ze), TOP);
    canopy(b, CX - AX - 0.6, CX + AX + 0.6, s < 0 ? ze - 5 : ze - 6, s < 0 ? ze + 6 : ze + 5, TOP + 2.4, false, 2.3);
    if (b.lod < 2) for (const k of [-1, 1]) b.beam(M.steel, [CX + k * (AX + 0.3), TOP, ze - s * 1], [CX + k * (AX + 0.3), TOP + 2.1, ze - s * 1], 0.4);
  }
  horiz(b, M.skylight, UX0, UX1, CZ - AZ, CZ + AZ, TOP);
  canopy(b, UX0 - 5, UX0 + 8, CZ - AZ - 0.6, CZ + AZ + 0.6, TOP + 2.4, true, 2.6);
  if (b.lod < 2) for (const k of [-1, 1]) b.beam(M.steel, [UX0 + 1, TOP, CZ + k * (AZ + 0.3)], [UX0 + 1, TOP + 2.1, CZ + k * (AZ + 0.3)], 0.4);

  // Louvred plant enclosure at the Adelphi end.
  const P = PLANT, pz0 = CZ - P.hz, pz1 = CZ + P.hz;
  horiz(b, M.gutter, P.x0, P.x1, pz0, pz1, TOP + 0.8);
  faces(b, P.x0, P.x1, pz0, pz1, (l) => {
    if (b.lod === 2) { front(b, M.louv, 0, l, TOP, P.y1, 0); return; }
    front(b, M.louv, 0, l, TOP, P.y1, -0.3);
    b.quad(M.louv, [l, TOP, -0.6], [0, TOP, -0.6], [0, P.y1, -0.6], [l, P.y1, -0.6]);
    blk(b, M.frame, 0, l, P.y1 - 0.9, P.y1, -0.7, 0);
    const n = Math.round(l / 7.5);
    for (let i = 0; i <= n; i++) { const x = Math.min(l - 0.6, Math.max(0, (l * i) / n - 0.3)); blk(b, M.frame, x, x + 0.6, TOP, P.y1 - 0.9, -0.7, 0, 'k'); }
  });
  if (b.lod < 2) {
    for (let z = pz0 + 3; z < pz1; z += 3.75) blk(b, M.alu, P.x0, P.x1, P.y1 - 0.4, P.y1 - 0.1, z - 0.12, z + 0.12);
    for (let i = 0; i < 9; i++) {
      const z = pz0 + 3 + i * 4.8, h = 1.6 + hash(i) * 1.2;
      blk(b, i % 3 ? M.plant : M.louv, P.x0 + 2 + hash(i + 9) * 2, P.x1 - 1.5, TOP + 0.8, TOP + 0.8 + h, z - 1.5, z + 1.5, 'tk');
      if (b.near) b.cylinder(M.dark, P.x0 + 5.5, TOP + 0.8 + h, z, 0.9, 0.2, 12);
    }
  }
}

/** Faces of the core seen through the podium gaps. */
export function core(b: MeshBuilder, door: (len: number, hw: number) => void) {
  const C = CORE;
  faces(b, C.x0, C.x1, C.z0, C.z1, (l, f) => {
    if (f === 'e') {
      // Blank party wall toward The Adelphi.
      front(b, M.frameJ, 0, l, -3, DECK, 0);
      return;
    }
    const m = f === 's' ? CX - C.x0 : f === 'n' ? C.x1 - CX : l / 2, hw = f === 'w' ? AZ : AX;
    // Run on behind the recessed pavilion walls.
    const o = GAP + INSET;
    front(b, M.frameJ, m - o, m - hw, -3, DECK, 0); front(b, M.frameJ, m + hw, m + o, -3, DECK, 0);
    door(m, hw);
    if (f === 'w') for (const g of [CZ - 24, CZ + 25.5]) curtain(b, M.slot, g - C.z0 - 1.5 - INSET, g - C.z0 + 1.5 + INSET, -3, DECK, 0, 1.4);
  });
}

/** Canopies spanning the podium gaps at terrace level. */
export function gapCanopies(b: MeshBuilder) {
  canopy(b, CX - GAP - 0.8, CX + GAP + 0.8, CORE.z1 - 1, PZ + 1.5, DECK + 2.2, false, 2.8);
  canopy(b, CX - GAP - 0.8, CX + GAP + 0.8, -PZ - 1.5, CORE.z0 + 1, DECK + 2.2, false, 2.8);
  canopy(b, edgeX(CZ) - 0.5, UX0 + 1, CZ - GAP - 0.8, CZ + GAP + 0.8, DECK + 2.2, true, 2.8);
  if (b.lod === 2) return;
  for (const k of [-1, 1]) {
    for (const z of [PZ - 1, -PZ + 1]) b.beam(M.steel, [CX + k * (GAP + 0.5), DECK, z], [CX + k * (GAP + 0.5), DECK + 1.8, z], 0.35);
    b.beam(M.steel, [edgeX(CZ) + 3, DECK, CZ + k * (GAP + 0.5)], [edgeX(CZ) + 3, DECK + 1.8, CZ + k * (GAP + 0.5)], 0.35);
  }
}
