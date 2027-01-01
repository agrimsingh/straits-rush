// The 2015 additions: the glazed Riverfront Wing and the metal-clad Kwek Hong Png Wing.
import type { Vec2 } from '../_kit/kit';
import { along, archivolt, back, bx, cb, disc, fan, flat, front, intrados, mould, pierced, side, spandrel, type G, type Hole } from './geo';
import { M, pane } from './look';
import { hash, ISLAND, KWEK, KWEK_Y, PORCHES, PORTAL, PORTAL_CHEEKS, POSTS, SCREEN, SKY, SKYLIGHTS, WING, Y } from './plan';

const F = Y.terrace, C = Y.canopy, T = WING.slab, ROOF = C + T;
const { x0: X0, x1: X1, glass: g, core, split, c0, c1, front: fr, notch, back: bk, rear } = WING;

export const TABLES: Vec2[] = [
  ...Array.from({ length: 7 }, (_, i): Vec2 => [-24.5 + i * 3.8, 23.4]),
  ...Array.from({ length: 4 }, (_, i): Vec2 => [-17.5 + i * 4.2, 20.6]),
];
export const BAR = { x0: -27, x1: -21.8, z: 15 };

function table(b: G, x: number, z: number) {
  b.at(x, F, z, 0, () => {
    cb(b, M.inCloth, 0, 0.72, 0, 1.1, 0.06, 1.1, 'flrktb');
    cb(b, M.inWood, 0, 0, 0, 0.1, 0.72, 0.1, 'flrk');
    for (const [dx, dz] of [[-0.85, 0], [0.85, 0], [0, -0.85], [0, 0.85]]) {
      cb(b, M.inSeat, dx, 0.4, dz, 0.45, 0.08, 0.45, 'flrkt');
      cb(b, M.inWood, dx, 0, dz, 0.3, 0.4, 0.3, 'flrk');
      cb(b, M.inSeat, dx * 1.25, 0.45, dz * 1.25, dx ? 0.07 : 0.45, 0.5, dz ? 0.07 : 0.45);
    }
    // a loose cluster of small globe pendants over each table
    for (let i = 0; i < 4; i++) {
      const k = x * 1.7 + z + i * 5.3, dx = (hash(k) - 0.5) * 1.6, dz = (hash(k + 1) - 0.5) * 1.0, y = 2.1 + 1.1 * hash(k + 2);
      b.ellipsoid(M.globe, [dx, y, dz], [0.11, 0.11, 0.11], 6, 4);
      bx(b, M.inDark, dx - 0.008, dx + 0.008, y, C - F, dz, dz + 0.01, 'f');
    }
  });
}

/** Glazed run with slim mullions. */
function glaze(b: G, a: number, c: number, pitch: number, transom = 0) {
  front(b, M.wing, a, c, F, C, g, [a, F]);
  const n = Math.max(1, Math.round((c - a) / pitch));
  for (let i = 0; i <= n; i++) { const x = a + ((c - a) * i) / n; bx(b, M.post, x - 0.035, x + 0.035, F, C, g - 0.05, g + 0.1, 'flr'); }
  if (transom) bx(b, M.post, a, c, F + transom, F + transom + 0.07, g - 0.05, g + 0.08, 'ftb');
  bx(b, M.post, a, c, F, F + 0.08, g - 0.05, g + 0.08, 'ft');
}

/** Pair of entrance doors with a heavier frame. */
function doors(b: G, x: number, w = 2.2, h = 3.1) {
  for (const s of [-1, 0, 1]) bx(b, M.post, x + (s * w) / 2 - 0.06, x + (s * w) / 2 + 0.06, F, F + h, g - 0.05, g + 0.12, 'flr');
  bx(b, M.post, x - w / 2 - 0.06, x + w / 2 + 0.06, F + h, F + h + 0.12, g - 0.05, g + 0.12, 'ftb');
  for (const s of [-1, 1]) bx(b, M.steel, x + s * 0.18 - 0.02, x + s * 0.18 + 0.02, F + 0.8, F + 2.0, g + 0.05, g + 0.14, 'flr');
}

function roofDeck(b: G) {
  const I = ISLAND, near = b.lod === 0;
  b.shade({ glow: -0.02 }, () => {
    flat(b, M.deck, X0, -20.5, ROOF, rear, notch); flat(b, M.deck, X0, split, ROOF, notch, g);
    flat(b, M.boards, c0, c1, ROOF, g, fr);
    flat(b, M.boards, I.x0, I.x1, ROOF, I.z0, I.z1);
  });
  b.shade({ glow: 0.5 }, () => {
    flat(b, M.roofGlass, split, X1, ROOF, bk, I.z0);
    flat(b, M.roofGlass, split, I.x0, ROOF, I.z0, g); flat(b, M.roofGlass, I.x1, X1, ROOF, I.z0, g);
  });
  const n = b.pick(20, 10, 6);
  b.shade({ glow: 1 }, () => { for (const [x, z] of SKYLIGHTS) disc(b, M.skylight, x, ROOF + (near ? 0.04 : 0.08), z, SKY.r, n); });
  if (!near) return;
  for (const [x, z] of SKYLIGHTS) b.lathe(M.steel, [[SKY.r + 0.1, 0], [SKY.r + 0.08, 0.05], [SKY.r, 0.05]], x, ROOF, z, 20);
  // glazing bars of the perimeter rooflight
  for (let x = split + 1.5; x < X1; x += 1.5) bx(b, M.post, x - 0.04, x + 0.04, ROOF, ROOF + 0.06, bk, I.z0, 'lrt');
  for (let z = I.z0 + 1.4; z < g; z += 1.4) for (const [a, c] of [[split, I.x0], [I.x1, X1]]) bx(b, M.post, a, c, ROOF, ROOF + 0.06, z - 0.04, z + 0.04, 'fkt');
}

function restaurant(b: G) {
  const lost = (_x: number, _y: number, z: number) => 0.8 + 0.15 * Math.min(1, Math.max(0, (g - z) / 10));
  const pool = (x: number, _y: number, z: number) => 0.35 + 0.45 * (0.5 + 0.5 * Math.cos(x * 0.9 + z * 0.5));
  const rooms: [number, number, number, number][] = [[core, split, notch, g], [core, -20.5, rear, notch]];
  b.shade({ ao: 0.8, glow: pool, phase: lost }, () => {
    for (const [a, c, z0, z1] of rooms) {
      const nx = Math.ceil((c - a) / 5), nz = Math.ceil((z1 - z0) / 4);
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const p = a + ((c - a) * i) / nx, q = a + ((c - a) * (i + 1)) / nx, u = z0 + ((z1 - z0) * j) / nz, v = z0 + ((z1 - z0) * (j + 1)) / nz;
        flat(b, M.inFloor, p, q, F, u, v); flat(b, M.inCeil, p, q, C, u, v, false);
      }
    }
    front(b, M.inShelf, -20.5, split, F, C, notch + 0.1);
    front(b, M.inShelf, core, -20.5, F, C, rear + 0.1);
    side(b, M.inShelf, core, F, C, rear, g, 1);
    side(b, M.inShelf, -20.6, F, C, rear, notch, -1);
    side(b, M.inShelf, split, F, C, notch, g, -1);
    // slatted timber screens between the two rows of tables
    for (const x of [-18.8, -10.4, -2.8]) {
      for (let i = 0; i < 9; i++) bx(b, M.inWood, x + i * 0.22, x + i * 0.22 + 0.08, F, F + 3.2, 21.95, 22.05, 'flr');
      bx(b, M.inWood, x, x + 1.84, F + 3.2, F + 3.3, 21.93, 22.07, 'ftb');
    }
    // bar in the deeper bay behind the stair core
    const { x0, x1, z } = BAR;
    bx(b, M.inWood, x0, x1, F, F + 1.05, z - 0.4, z + 0.4, 'flrk');
    bx(b, M.inCase, x0 - 0.1, x1 + 0.1, F + 1.05, F + 1.11, z - 0.45, z + 0.45, 'flrktb');
    bx(b, M.inRed, x0, x1, F, F + 3.4, z - 3.4, z - 3.2, 'flrt');
    for (const y of [1.6, 2.2, 2.8]) bx(b, M.inWood, x0, x1, F + y, F + y + 0.06, z - 3.2, z - 2.8, 'ftb');
    for (let x = x0 + 0.5; x < x1; x += 1.4) { cb(b, M.inSeat, x, F + 0.7, z + 1, 0.4, 0.08, 0.4); cb(b, M.inDark, x, F, z + 1, 0.08, 0.7, 0.08, 'flrk'); }
    for (let x = -22; x < 0; x += 4.5) cb(b, M.inWood, x, C - 0.4, (notch + g) / 2, 0.3, 0.4, g - notch, 'lrb');
    b.shade({ glow: 0.75 }, () => { for (const [x, zz] of TABLES) table(b, x, zz); });
  });
}

/** One column-free gallery under the skylights. */
function gallery(b: G) {
  const I = ISLAND, ceil = C - 0.1;
  b.shade({ ao: 0.8, glow: 0.4, phase: 0.9 }, () => {
    flat(b, M.inStone, split, X1, F, bk, g);
    front(b, M.inGallery, split, X1, F, C, bk + 0.1);
    side(b, M.inGallery, split + 0.1, F, C, bk, notch, 1);
    side(b, M.inGallery, split, F, C, notch, g, 1);
    side(b, M.inGallery, X1 - 0.1, F, C, bk, g, -1);
    flat(b, M.inSoffit, I.x0, I.x1, ceil, I.z0, g, false);
    bx(b, M.inSoffit, I.x0, I.x1, ceil, C, I.z0, g, 'klr');
    // the dark screen that carries the museum's name
    bx(b, M.inScreen, SCREEN.x0, SCREEN.x1, F, F + SCREEN.h, SCREEN.z - 0.4, SCREEN.z, 'flrkt');
    // low display plinths deeper in the hall
    for (const [x, z, w] of [[8, 10, 3], [21, 11, 3], [14.5, 8, 4]]) {
      cb(b, M.inScreen, x, F, z, w, 0.8, 1.2);
      for (let i = 0; i < 4; i++) b.lathe(i % 2 ? M.inCase : M.inJade, [[0.08, 0], [0.16, 0.15], [0.12, 0.3], [0.07, 0.38]], x - w / 2 + 0.5 + (i * (w - 1)) / 3, F + 0.8, z, 8);
    }
  });
  b.shade({ glow: 1 }, () => {
    flat(b, M.inRoof, split, X1, C, bk, I.z0, false);
    flat(b, M.inRoof, split, I.x0, C, I.z0, g, false); flat(b, M.inRoof, I.x1, X1, C, I.z0, g, false);
    for (const [x, z] of SKYLIGHTS) disc(b, M.inSky, x, ceil - 0.02, z, SKY.r, 16, false);
  });
}

function riverfront(b: G) {
  const near = b.lod === 0;
  roofDeck(b);
  b.shade({ glow: -0.35, ao: 0.6 }, () => flat(b, M.canopy, c0, c1, C, g, fr, false));
  b.shade({ glow: -0.05 }, () => {
    bx(b, M.fascia, c0, c1, C, ROOF, g, fr, 'flr');
    front(b, M.fascia, X0, c0, C, ROOF, g); front(b, M.fascia, c1, X1, C, ROOF, g);
  });
  if (near) bx(b, M.post, c0, c1, C - 0.22, C, fr - 0.3, fr - 0.08, 'fkb');
  // triangular cheeks of the portal and the stair core
  b.shade({ glow: -0.15 }, () => {
    for (const r of PORTAL_CHEEKS) b.extrude(M.titanium, r, F, C, { top: false, smooth: 0 });
    front(b, M.titanium, X0, core, F, C, g);
    if (b.lod < 2) {
      front(b, M.slot, X0 + 2, X0 + 3.4, F, F + 2.6, g + 0.03);
      for (const x of POSTS) cb(b, M.post, x, F, fr - 0.19, 0.22, C - F, 0.22, 'flrk');
    }
  });
  const spans: [number, number][] = [[core, PORTAL.o0], [PORTAL.i0, PORTAL.i1], [PORTAL.o1, X1]];
  if (!near) {
    for (const [a, c] of spans) front(b, M.wingFar, a, c, F, C, g, [a, F]);
    if (b.lod === 1) bx(b, M.railCap, c0, c1, ROOF + 1.05, ROOF + 1.12, fr - 0.3, fr - 0.2, 'f');
    return;
  }
  // glass balustrade of the roof terrace
  const rail = (p: Vec2, q: Vec2) => along(b, p, q, (L) => {
    front(b, M.rail, 0, L, ROOF, ROOF + 1.1, 0, [0, ROOF]); back(b, M.rail, 0, L, ROOF, ROOF + 1.1, -0.01);
    bx(b, M.railCap, 0, L, ROOF + 1.1, ROOF + 1.14, -0.025, 0.025, 'ftk');
  });
  rail([c0 + 0.25, fr - 0.3], [c1 - 0.25, fr - 0.3]);
  rail([c0 + 0.25, g], [c0 + 0.25, fr - 0.3]); rail([c1 - 0.25, fr - 0.3], [c1 - 0.25, g]);

  glaze(b, core, PORTAL.o0, 1.6, 3.3);
  glaze(b, PORTAL.i0, PORTAL.i1, 2, 3.1);
  glaze(b, PORTAL.o1, X1, 1.7);
  doors(b, (PORTAL.i0 + PORTAL.i1) / 2, 2.4);
  doors(b, -13.7, 2);
  flat(b, M.dark, 13.2, 16, F + 0.01, g + 0.2, g + 1.4);
  b.shade({ glow: 1 }, () => {
    for (let x = c0 + 2.3; x < c1 - 1; x += 4.6) {
      if (x > PORTAL.o0 - 0.3 && x < PORTAL.i0 + 0.3 || x > PORTAL.i1 - 0.3) continue;
      for (const z of [g + 1.2, g + 2.8]) disc(b, M.down, x, C - 0.02, z, 0.09, 8, false);
    }
  });
  restaurant(b); gallery(b);
}

function kwek(b: G) {
  const { x0, x1, z0, z1 } = KWEK, { under, top } = KWEK_Y, near = b.lod === 0;
  b.shade({ glow: -0.08 }, () => {
    bx(b, M.clad, x0, x1, under, top, z0, z1, 'klr');
    flat(b, M.deck, x0, x1, top, z0, z1);
    // glazed links to the old walls
    bx(b, M.slot, -41.5, x0, 0, 15, z0 + 3, z1, 'kt'); bx(b, M.slot, x1, -20.5, 0, 15, -29, z1, 'kt');
    for (let i = 0; i < 5; i++) { const x = -34 + i * 1.3; back(b, M.slot, x, x + 0.3, under + 1.5, top - 2, z0 - 0.03); }
    side(b, M.slot, x1 + 0.03, under + 1.5, top - 1.5, z0 + 1.5, z0 + 2.1, 1);
  });
  b.shade({ glow: -0.25, ao: 0.6 }, () => flat(b, M.canopy, x0, x1, under, z0, z1, false));
  const g = z0 + 4;
  bx(b, M.dark, x0, x1, -0.5, 0.4, z0 - 0.5, g, 'klrt');
  if (!near) { b.at(x1, 0, g, Math.PI, () => front(b, M.wingFar, 0, x1 - x0, 0.4, under, 0, [0, 0.4])); return; }
  b.at(x1, 0, g, Math.PI, () => {
    const L = x1 - x0;
    front(b, M.wing, 0, L, 0.4, under, 0, [0, 0.4]);
    for (let i = 0; i <= 12; i++) bx(b, M.post, i * 1.5 - 0.04, i * 1.5 + 0.04, 0.4, under, -0.05, 0.08, 'flr');
    b.shade({ ao: 0.7, glow: 0.6, phase: (_x, _y, z) => Math.min(0.8, -z / 10) }, () => {
      flat(b, M.inTile, 0, L, 0.4, -10, 0); flat(b, M.inCeil, 0, L, under - 0.05, -10, 0, false);
      front(b, M.inWall, 0, L, 0.4, under, -10);
      side(b, M.inWall, 0, 0.4, under, -10, 0, 1); side(b, M.inWall, L, 0.4, under, -10, 0, -1);
      for (let i = 0; i < 5; i++) {
        cb(b, M.inCase, 2.5 + i * 3.2, 0.4, -4 - (i % 2) * 2, 0.8, 1, 0.8);
        b.ellipsoid(i % 2 ? M.inGold : M.inJade, [2.5 + i * 3.2, 1.75, -4 - (i % 2) * 2], [0.25, 0.38, 0.25], 8, 6);
      }
      for (let i = 0; i < 6; i++) b.at(1 + i * 3, 1.8, -9.95, 0, () => front(b, M.inArt, 0, 0.9, 0, 1.5));
    });
  });
  for (let i = 0; i < 3; i++) b.cylinder(M.kerb, -37 + i * 5.5, 0.4, z0 + 1.8, 1.1, 0.4, 12);
}

/** Carriage porches with balustraded roofs. */
function carriage(b: G, r: (typeof PORCHES)[number]) {
  const w = r.x1 - r.x0, d = r.z1 - r.z0, top = Y.ledge, near = b.lod === 0;
  b.shade({ glow: -0.3 }, () => {
    flat(b, M.deck, r.x0, r.x1, top, r.z0, r.z1);
    flat(b, M.inner, r.x0, r.x1, 5.4, r.z0, r.z1, false);
    const sides: [number, number, number, number][] = [[r.x1, r.z0, Math.PI, w], [r.x1, r.z1, Math.PI / 2, d], [r.x0, r.z0, -Math.PI / 2, d]];
    for (const [x, z, rot, L] of sides) b.at(x, 0, z, rot, () => {
      const c = L / 2, rx = Math.min(1.7, L / 2 - 1), sp = 3.4;
      mould(b, M.trim, 0, L, [[0, 5.6], [0.3, 5.9], [0.3, top], [0, top]], 1, 1);
      bx(b, M.trim, 0, L, top, top + 0.9, -0.3, 0, near ? 'ftk' : 'ft');
      if (!near) { front(b, M.base, 0, L, 0, 5.7); front(b, M.vent, c - rx, c + rx, 0, 4.6, 0.03); return; }
      const h: Hole = { x0: c - rx, x1: c + rx, y0: 0, y1: sp + rx };
      pierced(b, M.base, 0, L, -0.5, 5.7, [h]);
      spandrel(b, M.base, c, sp, rx, rx, sp + rx, 0, 10);
      archivolt(b, M.baseTrim, c, sp, rx, rx, 0.3, 0, 0.08, 10);
      pierced(b, M.inner, 0, L, 0, 5.5, [h], -0.8, back);
      spandrel(b, M.inner, c, sp, rx, rx, sp + rx, -0.8, 10, true);
      intrados(b, M.inner, c, sp, rx, rx, -0.8, 0, 10);
      side(b, M.inner, c - rx, 0, sp, -0.8, 0, 1); side(b, M.inner, c + rx, 0, sp, -0.8, 0, -1);
      for (let s = 0.8; s < L - 0.8; s += 0.35) front(b, M.vent, s, s + 0.14, top + 0.25, top + 0.7, 0.01);
    });
  });
  if (near) {
    const c = (r.x0 + r.x1) / 2;
    b.at(c, 0, r.z1 - 0.05, Math.PI, () => b.shade({ glow: 0.8, phase: 0.4 }, () => {
      front(b, pane(2, 3, 0.2, 4, 5, true), -1, 1, 0.2, 3.2, 0, [-1, 0.2]);
      fan(b, pane(2, 1, 3.2, 3, 1, true), 0, 3.2, 1, 1, 0, 8);
    }));
  }
}

export function wings(b: G) {
  riverfront(b); kwek(b);
  for (const p of PORCHES) carriage(b, p);
}
