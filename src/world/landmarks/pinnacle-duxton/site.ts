import { ellipseRing, rng, type MeshBuilder, type Vec2 } from '../_kit/kit';
import { creeperBed, estateSign, lampPost, rail } from './fittings';
import { buildGarden } from './garden';
import { DRIVEWAY, wa } from './grounds';
import { BASE, CLAD, DROPOFF, FOOD, foodAt, ground, PARK_PATH, SIDE_PATHS, SOUTH, TOWERS, tp, type P2 } from './layout';
import { M } from './palette';
import { buildPark, PARK_LAMPS } from './park';
import { bedRing, edgeAt, edgeParts, EDGES, edgeTop, KERB_BEDS, openingH, openingY, SIGN, SOUTH_RING, strips, UPPER_CORNERS, type Edge, type Run } from './podium';
import { along, blk, cube, deck, flat, front, pier, quadUV, ribbon } from './shapes';

export interface Sign { i: number; x: number; y: number; z: number; heading: number; w: number }
export const SIGNS = ['THE PINNACLE @ DUXTON', 'CLINIC', 'DENTAL', 'LAUNDRY', 'HAIR SALON', 'CAFE', 'MINIMART', 'FOOD COURT', 'CAR PARK', 'NO ENTRY', 'BLK 1E', 'BLK 1F'];
const heading = (nx: number, nz: number) => Math.atan2(-nx, -nz);


/** Furnished room behind clear glass, in a wall frame. */
function room(b: MeshBuilder, x0: number, x1: number, y: number, z: number, H: number, D: number, seed: number, dim = false) {
  const r = rng(seed), wall = dim ? M.roomDim : M.roomWall;
  b.shade({ phase: r() }, () => {
    const zb = z - D;
    front(b, wall, x0, x1, y, y + H, zb);
    flat(b, M.roomFloor, x0, x1, zb, z, y + 0.02);
    flat(b, dim ? wall : M.roomCeil, x0, x1, zb, z, y + H, true);
    cube(b, wall, x0 - 0.2, y, zb, x0, y + H, z, 'fklbt');
    cube(b, wall, x1, y, zb, x1 + 0.2, y + H, z, 'fkrbt');
    for (let x = x0 + 1.2; x < x1 - 0.8; x += 2.4) for (const d of [1.5, D - 1.5]) flat(b, M.roomLamp, x - 0.5, x + 0.5, z - d - 0.15, z - d + 0.15, y + H - 0.03, true);
    const kind = Math.floor(r() * 3), w = x1 - x0;
    if (dim) for (let x = x0 + 1; x < x1 - 1; x += 2.2) blk(b, M.steel, x, y, zb + 0.05, 1.1, 2.3, 0.1, 'bk');
    else {
      blk(b, M.roomWood, x0 + w * (0.3 + r() * 0.4), y, zb + 1.6, Math.min(3, w * 0.5), 1.05, 0.7);
      blk(b, kind ? M.roomDark : M.roomProp, x0 + w / 2, y + 1.3, zb + 0.1, w * 0.6, 1.1, 0.15);
      for (let i = 0; i < Math.floor(w / 2); i++) {
        const x = x0 + 1 + i * 2, zz = z - 1.6 - r() * 1.2;
        if (kind === 0) { blk(b, M.roomWood, x, y + 0.7, zz, 0.9, 0.06, 0.9, ''); blk(b, M.roomDark, x, y, zz, 0.1, 0.7, 0.1); }
        else if (kind === 1) blk(b, M.roomProp, x, y, zz, 1.2, 1.2 + r() * 0.6, 0.5);
        else blk(b, i % 2 ? M.roomDark : M.roomProp, x, y, zz, 0.8, 0.8, 0.8);
    }
    }
  });
  front(b, dim ? M.tinted : M.clear, x0, x1, y, y + H, z);
  const n = Math.max(2, Math.round((x1 - x0) / 1.5));
  for (let i = 0; i <= n; i++) blk(b, M.post, x0 + ((x1 - x0) * i) / n, y, z, 0.08, H, 0.1, 'bt');
  cube(b, M.post, x0, y + 2.5, z - 0.05, x1, y + 2.58, z + 0.05, 'lr');
  cube(b, M.post, x0, y, z - 0.05, x1, y + 0.12, z + 0.05, 'blr');
}

/** Striped cladding: deep fins over a dark backing, with occasional bays that back planted strips. */
function cladding(b: MeshBuilder, run: Run) {
  const { x0, x1, y0, y1 } = run;
  if (b.lod > 0) { front(b, M.stripes, x0, x1, y0, y1, 0); return; }
  front(b, M.shade, x0, x1, y0, y1, -0.3);
  for (const { x, w, tone, d } of strips(run)) {
    if (tone === 3) { cube(b, M.greenWall, x, y0, -0.3, x + w, y1, -0.15, 'kb'); creeperBed(b, x, x + w, Math.max(y0, 0) + (y0 > 0 ? 0.5 : 0), y1 - 0.1, -0.2); continue; }
    const s = [M.finWhite, M.finGrey, M.finDark][tone];
    if (w > 0.5) pier(b, s, s, x, x + w, y0, y1, -0.3, d, 0.03);
    else cube(b, s, x, y0, -0.3, x + w, y1, d, 'kb');
  }
}

function garage(b: MeshBuilder, x0: number, x1: number, y: number, H: number) {
  front(b, M.garageVoid, x0, x1, y, y + H, -8);
  flat(b, M.soffitDark, x0, x1, -8, 0, y + H, true);
  cube(b, M.garageWall, x0 - 0.3, y, -8, x0, y + H, 0, 'fklbt');
  cube(b, M.garageWall, x1, y, -8, x1 + 0.3, y + H, 0, 'fkrbt');
  const m = (x0 + x1) / 2;
  blk(b, M.yellow, m - 1.2, y, -3, 0.4, 1.1, 0.4);
  cube(b, M.railWhite, m - 1.2, y + 0.9, -3.05, x1 - 0.3, y + 1, -2.95, '');
  cube(b, M.kerb, x0, y, -8, x0 + 0.3, y + 0.15, 0.5);
  cube(b, M.kerb, x1 - 0.3, y, -8, x1, y + 0.15, 0.5);
  blk(b, M.red, x1 - 0.08, y + 1.1, -1, 0.12, 0.6, 0.2, '');
}

function noEntry(b: MeshBuilder, x: number, y: number, z: number) {
  const disc: [number, number, number][] = Array.from({ length: 12 }, (_, i) => [x + Math.cos((i / 12) * Math.PI * 2) * 0.24, y + Math.sin((i / 12) * Math.PI * 2) * 0.24, z]);
  b.poly(M.red, disc);
  cube(b, M.railWhite, x - 0.16, y - 0.04, z, x + 0.16, y + 0.04, z + 0.01, 'k');
}
function upArrow(b: MeshBuilder, x: number, y: number, z: number) {
  cube(b, M.railWhite, x - 0.03, y - 0.22, z, x + 0.03, y + 0.2, z + 0.01, 'k');
  for (const s of [-1, 1]) b.beam(M.railWhite, [x, y + 0.21, z + 0.005], [x + s * 0.17, y + 0.04, z + 0.005], 0.02, 0.05);
}
/** Painted arrow on the ground pointing toward the wall. */
function groundArrow(b: MeshBuilder, x: number, z: number, len: number) {
  flat(b, M.kerb, x - 0.1, x + 0.1, z + 1, z + len, 0.2);
  deck(b, M.kerb, [[x - 0.5, z + 1.2], [x + 0.5, z + 1.2], [x, z]], 0.2, (p) => p);
}
/** `open` edges carry an open storey under a thin slab; others end in a pale deck edge. */
function podiumEdge(b: MeshBuilder, e: Edge, signs: Sign[]) {
  const { a, c, seed, open } = e;
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]), ux = (c[0] - a[0]) / len, uz = (c[1] - a[1]) / len;
  const sign = (i: number, x: number, y: number, z: number, w: number) => { const p = edgeAt(e, x, z); signs.push({ i, x: p[0], y, z: p[1], heading: heading(-uz, ux), w }); };
  const { bays, runs } = edgeParts(e);
  along(b, a, c, (l) => {
    const top = edgeTop(e);
    for (const r of runs) cladding(b, r);
    for (const o of bays) {
      const { x0, x1 } = o, H = openingH(o), y = openingY(e, o);
      if (o.kind === 'sign') {
        if (b.lod === 0) { estateSign(b, o.at, y + 3.6, 0.2, o.w - 2.6); sign(SIGN.estate, o.at, y + 3.6, 0.24, o.w - 2.9); }
        continue;
      }
      cube(b, M.slabDark, x0, -3, -8, x1, y, 0, 'bklr');
      if (b.lod > 0) { front(b, o.kind === 'garage' || o.kind === 'portal' ? M.void : M.shop, x0, x1, y, y + H, 0, 0, x1 - x0, 0, H); continue; }
      if (o.kind === 'garage') {
        garage(b, x0, x1, y, H);
        cube(b, M.canopy, x0 - 0.4, y + H, -0.3, x1 + 0.4, y + H + 0.6, 0.5, 'k');
        const id = o.sign ?? SIGN.carpark;
        sign(id, o.at, y + H + 0.3, 0.54, o.w - 2.4);
        if (id === SIGN.noEntry) for (const f of [x0 + 0.3, x1 - 0.3]) noEntry(b, f, y + H + 0.3, 0.52);
        else if (id === SIGN.blk1e) { for (const f of [x0 + 0.3, x1 - 0.3]) upArrow(b, f, y + H + 0.3, 0.52); groundArrow(b, o.at, 1.5, 4.5); }
      } else if (o.kind === 'stair') {
        // Open flight rising between dark planters, with a chequered wall beside it.
        const D = 9, rise = 3.6, k = 22, tread = 0.3;
        front(b, M.garageVoid, x0, x1, y, y + H, -D);
        flat(b, M.soffitDark, x0, x1, -D, 0, y + H, true);
        cube(b, M.checker, x0 - 0.3, y, -D, x0, y + H, 0, 'fklbt');
        cube(b, M.checker, x1, y, -D, x1 + 0.3, y + H, 0, 'fkrbt');
        for (let i = 0; i < k; i++) cube(b, M.slab, x0, y, -D, x1, y + ((i + 1) * rise) / k, -0.3 - i * tread, 'bklr');
        for (const f of [x0 + 0.15, o.at, x1 - 0.15]) {
          b.beam(M.steel, [f, y + 1, -0.3], [f, y + rise + 1, -0.3 - k * tread], 0.06);
          for (let i = 0; i <= 4; i++) blk(b, M.steel, f, y + (rise * i) / 4, -0.3 - (k * tread * i) / 4, 0.06, 1, 0.06, 'bt');
        }
        cube(b, M.canopy, x0 - 0.4, y + H, -0.3, x1 + 0.4, y + H + 0.4, 0.8, 'k');
        cube(b, M.slabDark, x0 - 6, -1, 0, x0 - 0.2, y + 0.9, 1.4, 'bkt');
        flat(b, M.bed, x0 - 6, x0 - 0.2, 0, 1.4, y + 0.88);
      } else if (o.kind === 'portal') {
        // Car park portal: screened lobby beside the exit lane under one fascia.
        const m = x1 - 5.5;
        garage(b, m + 0.4, x1, y, H);
        cube(b, M.garageWall, m - 1.4, y, -8, m + 0.4, y + H, -0.6, 'bk');
        room(b, x0 + 0.3, m - 1.4, y, -2.2, H - 0.4, 5, seed * 10, true);
        flat(b, M.soffitDark, x0, m - 1.4, -2.2, 0, y + H, true);
        cube(b, M.garageWall, x0, y + H - 0.4, -2.4, m - 1.4, y + H, -2.1, 'k');
        cube(b, M.garageWall, x0 - 0.3, y, -2.4, x0 + 0.3, y + H, 0, 'bk');
        for (let f = x0 + 0.5; f < m - 1.6; f += 0.4) cube(b, M.finDark, f, y + 2.4, -0.8, f + 0.08, y + H, -0.6, 'bt');
        cube(b, M.finDark, x0, y + 2.35, -0.85, m - 1.4, y + 2.42, -0.6, '');
        cube(b, M.canopy, x0 - 0.4, y + H, -0.3, x1 + 0.4, y + H + 0.7, 0.6, 'k');
        cube(b, M.canopy, x1, y, -0.3, x1 + 0.5, y + H, 0.6, 'bk');
        sign(o.sign ?? SIGN.carpark, x0 + 3.4, y + H + 0.35, 0.64, 3);
        for (const f of [x0 + 0.6, m - 1.2]) upArrow(b, f, y + H + 0.35, 0.62);
        sign(SIGN.noEntry, m + 3, y + H + 0.35, 0.64, 3.6);
        for (const f of [m + 0.5, x1]) noEntry(b, f, y + H + 0.35, 0.62);
        groundArrow(b, x0 + 3.6, 3, 7);
      } else {
        const D = 1.8;
        flat(b, M.soffitDark, x0, x1, -D, 0, y + H, true);
        cube(b, M.slabDark, x0 - 0.3, y, -D, x0, y + H, 0, 'fklbt');
        cube(b, M.void, x1, y, -D, x1 + 0.3, y + H, 0, 'fkrbt');
        const n = Math.max(1, Math.round((x1 - x0) / 6.5)), w = (x1 - x0) / n;
        for (let i = 0; i < n; i++) {
          const s0 = x0 + i * w, s1 = s0 + w;
          room(b, s0 + 0.35, s1 - 0.35, y, -D, H - 0.3, 4.5, seed * 10 + i);
          cube(b, M.slabDark, s0, y, -D - 0.2, s0 + 0.35, y + H, -D + 0.1, 'bk');
          cube(b, M.slabDark, s1 - 0.35, y, -D - 0.2, s1, y + H, -D + 0.1, 'bk');
          cube(b, M.slabDark, s0, y + H - 0.3, -D - 0.2, s1, y + H, -D, 'k');
          if (o.kind === 'shops') {
            cube(b, M.signBoard, s0 + 0.15, y + H + 0.05, -0.3, s1 - 0.15, y + H + 0.8, 0.15, 'k');
            sign(1 + (i % 6), s0 + w / 2, y + H + 0.42, 0.19, w - 1.2);
          }
        }
        if (o.kind === 'shops') {
          // Light steel canopy on raking struts.
          const cy = y + H - 0.1;
          cube(b, M.canopy, x0 - 0.3, cy, 0, x1 + 0.3, cy + 0.12, 3.4, 'k');
          for (let i = 0; i <= n; i++) {
            const px = x0 + i * w;
            blk(b, M.post, px, y, 1.6, 0.14, cy - y, 0.14, 'bt');
            b.beam(M.post, [px, cy - 0.8, 1.6], [px, cy, 3.2], 0.1);
            b.beam(M.post, [px, cy - 0.8, 1.6], [px, cy, 0.2], 0.1);
          }
          cube(b, M.concrete, x0, -1, 0, x1, y, 3.6, 'bk');
          for (let k = 1; k < 3; k++) cube(b, M.concrete, x0, -1, 3.6, x1, y - k * 0.15, 3.6 + k * 0.4, 'bk');
        } else {
          cube(b, M.canopy, x0 - 0.4, y + H, -0.3, x1 + 0.4, y + H + 0.6, 1.2, 'k');
          cube(b, M.concrete, x0, -1, 0, x1, y, 1.5, 'bk');
        }
      }
    }
    if (open) {
      // Open storey between the cladding and the slab under the tower.
      const R = 3.2;
      front(b, M.shade, -0.5, l + 0.5, top, BASE, -R);
      flat(b, M.slabDark, 0, l, -R, 0.1, top);
      cube(b, M.slabDark, -0.3, BASE - 0.3, -R, l + 0.3, BASE, 1.3, 'b');
      flat(b, M.soffitDark, -0.3, l + 0.3, -R, 1.3, BASE - 0.3, true);
      if (b.lod < 2) {
        cube(b, M.slabDark, 0, top - 0.15, -0.3, l, top + 0.05, 0.12, 'klr');
        const n = Math.max(1, Math.round(l / 6.5));
        for (let i = 0; i < n; i++) {
          const px = ((i + 0.5) / n) * l;
          blk(b, M.post, px, top, -0.4, 0.3, BASE - top - 0.3, 0.3, 'bt');
          if (b.lod === 0 && i % 3 === 1) blk(b, M.slabDark, px + 2.5, top, -R + 1, 2.4, BASE - top - 0.3, 2, 'btk');
        }
      }
      if (b.lod === 0) {
        cube(b, M.post, 0, top + 1.05, -0.6, l, top + 1.1, -0.55, 'lr');
        front(b, M.barsDark, 0, l, top, top + 1.05, -0.58, 0, l, 0, 1);
      }
    } else {
      cube(b, M.deckEdge, -0.2, top, -0.6, l + 0.2, BASE + 0.1, 0.5, '');
      if (b.lod === 0) {
        cube(b, M.post, 0, BASE + 1.2, -0.25, l, BASE + 1.26, -0.19, 'lr');
        front(b, M.barsDark, 0, l, BASE + 0.1, BASE + 1.2, -0.22, 0, l, 0, 1);
        for (let i = 1; i < l; i += 8) blk(b, M.post, i, top - 1.2, -0.2, 0.4, 1.2, 0.5, 'bt');
      }
    }
  });
}

function bench(b: MeshBuilder, p: Vec2, y: number, rot: number) {
  b.at(p[0], y, p[1], rot, () => {
    blk(b, M.timber, 0, 0.42, 0, 1.8, 0.07, 0.5, '');
    blk(b, M.timber, 0, 0.6, -0.25, 1.8, 0.3, 0.06, '');
    for (const x of [-0.7, 0.7]) blk(b, M.post, x, 0, 0, 0.08, 0.42, 0.45);
  });
}

/** One tall storey under a deep canopy, with a railed terrace on the roof. */
function foodCourt(b: MeshBuilder, signs: Sign[]) {
  const { x, z, rot, L, W, H } = FOOD, h = L / 2, w = W / 2, lod = b.lod, y0 = 0.3, over = 2.8, roofY = H + 0.6;
  b.at(x, 0, z, rot, () => {
    cube(b, M.concrete, -h - 3, -2, -w - 3, h + 3, y0, w + 3);
    const sides: [number, number, number, number][] = [[0, w, 0, h], [0, -w, Math.PI, h], [h, 0, Math.PI / 2, w], [-h, 0, -Math.PI / 2, w]];
    sides.forEach(([sx, sz, r, hw], i) => b.at(sx, 0, sz, r, () => {
      const n = hw > 10 ? 3 : 2, s = (hw * 2) / n;
      if (lod === 0) {
        for (let k = 0; k < n; k++) {
          const a = -hw + k * s + 0.4, e = a + s - 0.8;
          room(b, a, e, y0, -1.2, H - y0, 5, 300 + i * 5 + k);
          cube(b, M.post, a, 3.9, -1.26, e, 4.0, -1.14, 'lr');
        }
      } else front(b, M.shop, -hw, hw, y0, H, -1.2, 0, hw * 2, 0, H - y0);
      for (let k = 0; k <= n; k++) {
        const c = Math.max(-hw + 0.4, Math.min(hw - 0.4, -hw + k * s));
        cube(b, k % 2 ? M.slabDark : M.concrete, c - 0.4, y0, -1.4, c + 0.4, H, 0.2, 'bt');
      }
      if (lod === 0) {
        // Downstand beams and hanging lamps under the canopy.
        for (let k = 0; k <= n * 2; k++) { const c = -hw + (k * s) / 2; cube(b, M.post, c - 0.06, H - 0.25, 0, c + 0.06, H, over - 0.2, 'tk'); }
        for (let k = 0; k < n * 2; k++) blk(b, M.lamp, -hw + ((k + 0.5) * s) / 2, H - 0.7, 1.2, 0.12, 0.3, 0.12, '');
      }
    }));
    cube(b, M.slabDark, -h - over, H, -w - over, h + over, roofY, w + over, 'bt');
    flat(b, M.soffit, -h - over, h + over, -w - over, w + over, H, true);
    flat(b, M.roof, -h - over, h + over, -w - over, w + over, roofY);
    if (lod < 2) {
      flat(b, M.timber, -h + 1, h - 1, -w + 1, w - 1, roofY + 0.04);
      // Condensers along the canopy edge.
      for (let i = 0; i < 5; i++) blk(b, M.plant, -h + 1.5 + i * 1.7, roofY, w + 1.6, 1.4, 1.1, 0.6);
      blk(b, M.slabDark, h - 3, roofY, -w + 2.5, 4, 2.6, 3.5);
    }
    if (lod === 0) {
      for (const [sx, sz, r, hw] of sides) b.at(sx, 0, sz, r, () => rail(b, -hw, hw, roofY, 0, roofY, 1.2));
      cube(b, M.slabDark, -h + 7, y0, -w + 7, h - 7, H, w - 7, 'bt');
      cube(b, M.signDark, -3.2, 4.05, w - 1.15, 3.2, 5.05, w - 1.05, 'k');
      for (let i = -2; i <= 2; i++) for (const zz of [w + 1.5, 3]) {
        const yy = zz > w ? y0 : roofY, xx = i * 4 + (zz > w ? 0 : -1);
        blk(b, M.timber, xx, yy + 0.72, zz, 1.8, 0.08, 0.9, '');
        blk(b, M.post, xx, yy, zz, 0.12, 0.72, 0.12);
        for (const o of [-0.8, 0.8]) blk(b, M.timber, xx, yy, zz + o, 1.6, 0.45, 0.35);
      }
      for (const u of [-h + 1.5, h - 1.5]) { blk(b, M.slabDark, u, roofY, w - 1.5, 1.6, 0.6, 1.2, 'bt'); flat(b, M.bed, u - 0.8, u + 0.8, w - 2.1, w - 0.9, roofY + 0.58); }
    }
  });
  const p = foodAt(0, w - 1.0);
  signs.push({ i: 7, x: p[0], y: 4.55, z: p[1], heading: heading(Math.sin(rot), Math.cos(rot)), w: 5.6 });
}

/** Sloped walkway or stair in a wall frame, from (x0, y0) to (x1, y1), between depths z0 and z1. */
function flight(b: MeshBuilder, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, steps = false) {
  const P = (x: number, y: number, z: number) => [x, y, z] as const;
  const l = x1 - x0, sl = (y1 - y0) / l, n = Math.hypot(1, sl), uv: Vec2[] = [[x0, -2], [x1, -2], [x1, y1], [x0, y0]];
  quadUV(b, M.stripes, [P(x0, -2, z1), P(x1, -2, z1), P(x1, y1, z1), P(x0, y0, z1)], [0, 0, 1], uv);
  quadUV(b, M.slabDark, [P(x0, y0 - 0.5, z1 + 0.08), P(x1, y1 - 0.5, z1 + 0.08), P(x1, y1 + 0.1, z1 + 0.08), P(x0, y0 + 0.1, z1 + 0.08)], [0, 0, 1], uv);
  quadUV(b, M.slabDark, [P(x0, y0 + 0.1, z1 + 0.08), P(x1, y1 + 0.1, z1 + 0.08), P(x1, y1 + 0.1, z1 - 0.3), P(x0, y0 + 0.1, z1 - 0.3)], [0, 1, 0], uv);
  if (steps && b.lod === 0) {
    const k = Math.ceil(Math.abs(y1 - y0) / 0.16);
    for (let i = 0; i < k; i++) {
      const a = x0 + (l * i) / k, e = x0 + (l * (i + 1)) / k, y = y0 + ((y1 - y0) * (i + 0.5)) / k;
      cube(b, M.slab, a, y - 0.3, z0, e, y, z1 - 0.3, 'bkf');
    }
  } else quadUV(b, M.slab, [P(x0, y0, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y0, z0)], [-sl / n, 1 / n, 0], [[x0, z1], [x1, z1], [x1, z0], [x0, z0]]);
  for (const [x, y, s] of [[x0, y0, -1], [x1, y1, 1]]) if (y > 0.3) quadUV(b, M.stripes, [P(x, -2, z0), P(x, -2, z1), P(x, y, z1), P(x, y, z0)], [s, 0, 0], [[z0, -2], [z1, -2], [z1, y], [z0, y]]);
  if (b.lod === 0) {
    b.beam(M.post, [x0, y0 + 1.15, z1 - 0.15], [x1, y1 + 1.15, z1 - 0.15], 0.06);
    quadUV(b, M.barsDark, [P(x0, y0 + 0.1, z1 - 0.15), P(x1, y1 + 0.1, z1 - 0.15), P(x1, y1 + 1.15, z1 - 0.15), P(x0, y0 + 1.15, z1 - 0.15)], [0, 0, 1], [[0, 0], [l, 0], [l, 1], [0, 1]]);
    quadUV(b, M.greenWall, [P(x0, y0 + 0.5, z1 - 0.35), P(x1, y1 + 0.5, z1 - 0.35), P(x1, y1 + 0.5, z1 - 0.9), P(x0, y0 + 0.5, z1 - 0.9)], [0, 1, 0], uv);
    quadUV(b, M.greenWall, [P(x0, y0, z1 - 0.35), P(x1, y1, z1 - 0.35), P(x1, y1 + 0.5, z1 - 0.35), P(x0, y0 + 0.5, z1 - 0.35)], [0, 0, 1], uv);
  }
}

export function buildSite(b: MeshBuilder, signs: Sign[]) {
  const lod = b.lod;
  const [A, , , D, E, F, G] = TOWERS;
  const corners = (ring: readonly Vec2[]) => { if (lod === 0) for (const p of ring) blk(b, M.finDark, p[0], -3, p[1], 0.7, CLAD + 3, 0.7); };
  for (const e of EDGES) podiumEdge(b, e, signs);
  corners(UPPER_CORNERS);
  buildGarden(b, (i, p, y, nx, nz, w) => signs.push({ i, x: p[0], y, z: p[1], heading: heading(nx, nz), w }));
  buildPark(b);

  // Southern podium under 1F and 1G.
  b.cap(M.paving, SOUTH_RING, BASE);
  corners(SOUTH_RING);
  if (lod < 2) {
    along(b, SOUTH[1], SOUTH[2], (l) => {
      cube(b, M.stripes, 6, -2, -0.3, 9, 4.6, 3, 'bkt'); flat(b, M.slab, 6, 9, -0.3, 3, 4.6);
      flight(b, 9, 4.6, l - 3, 0.15, -0.3, 3, true);
    });
    // Stair down from the overhead bridge landing.
    along(b, SOUTH[2], SOUTH[3], (l) => {
      const x = l - 6;
      cube(b, M.concrete, x, 5.6, 0, x + 3.5, 6, 6, '');
      for (const z of [2.5, 5.6]) blk(b, M.concrete, x + 3, 0, z, 0.45, 5.6, 0.45);
      const k = lod === 0 ? 34 : 1;
      if (lod === 0) for (let i = 0; i < k; i++) { const e = x - i * 0.4, y = 6 - (i + 1) * (5.9 / k); cube(b, M.concrete, e - 0.4, y - 0.4, 3.6, e, y, 6, ''); }
      else b.beam(M.concrete, [x - 13.6, 0, 4.8], [x, 5.8, 4.8], 2.4, 0.4, true);
      b.beam(M.deckEdge, [x - 13.6, 3, 4.8], [x, 8.9, 4.8], 2.8, 0.12, true);
      cube(b, M.deckEdge, x, 8.9, 0, x + 3.5, 9.02, 6.2, '');
      if (lod === 0) for (const z of [3.65, 5.95]) {
        b.beam(M.post, [x - 13.6, 1.2, z], [x, 7.1, z], 0.06);
        quadUV(b, M.barsDark, [[x - 13.6, 0.1, z], [x, 6, z], [x, 7.1, z], [x - 13.6, 1.2, z]], [0, 0, 1], [[0, 0], [13.6, 0], [13.6, 1], [0, 1]]);
        for (let i = 0; i <= 4; i++) blk(b, M.post, x - 13.6 + i * 3.4, 0.1 + i * 1.475, z, 0.12, 2.9, 0.12, 'bt');
      }
    });
  }

  foodCourt(b, signs);
  if (lod === 2) return;

  // Drop-off court.
  const court: P2[] = [[-45, 35], [-41, 64], tp(F, -F.L / 2, F.W / 2 + 2), tp(F, -F.L / 2, -F.W / 2), [-11, 42], tp(E, E.L / 2, -E.W / 2), tp(E, E.L / 2, E.W / 2), [-42, 21]];
  b.cap(M.paving, court, 0.16);
  b.extrude(M.kerb, ellipseRing(DROPOFF[0], DROPOFF[1], 5.6, 5.6, 24), -0.5, 0.36, { top: M.bed });
  for (const k of KERB_BEDS) b.extrude(M.kerb, bedRing(k, lod === 0 ? 10 : 4), -0.5, 0.34, { top: M.bed });
  ribbon(b, M.asphalt, [[-18, -172], [-15, -158], [-11, -148]], 7, 0.14);
  ribbon(b, M.asphalt, DRIVEWAY, 6.4, 0.14, 0, 3);
  ribbon(b, M.path, [wa(-68, -1.6), wa(-5, -1.6)], 3.4, 0.12);
  ribbon(b, M.path, [wa(5, -1.6), wa(62, -1.6)], 3.4, 0.12);
  // Aprons.
  ribbon(b, M.paving, [tp(F, -F.L / 2, F.W / 2 + 4.5), tp(F, F.L / 2, F.W / 2 + 5), tp(G, G.L / 2 + 3, G.W / 2 + 6)], 11, 0.12, 0);
  ribbon(b, M.paving, [[-44, 14], [-40, 24], [-36, 32]], 9, 0.12, 0);
  ribbon(b, M.path, [tp(A, -A.L / 2, -A.W / 2 - 3), tp(A, A.L / 2, -A.W / 2 - 3)], 4, 0.12);
  ribbon(b, M.path, [tp(D, -D.L / 2, -D.W / 2 - 3), tp(D, D.L / 2, -D.W / 2 - 3)], 4, 0.12);
  ribbon(b, M.path, [tp(TOWERS[1], -TOWERS[1].L / 2, -TOWERS[1].W / 2 - 3), tp(TOWERS[1], TOWERS[1].L / 2, -TOWERS[1].W / 2 - 3)], 4, 0.12);
  ribbon(b, M.path, [[50, -40], foodAt(-FOOD.L / 2, 0)], 4, 0.12);
  deck(b, M.path, [foodAt(-18, -13), foodAt(18, -13), foodAt(18, 13), foodAt(-18, 13)], 0.15, (p) => p);

  // Park.
  ribbon(b, M.promenade, PARK_PATH, 6, 0.16);
  for (const p of SIDE_PATHS) ribbon(b, M.path, p, 2.8, 0.14);
  if (lod === 0) {
    PARK_LAMPS.forEach((p, i) => {
      lampPost(b, p, ground(p[0], p[1]));
      if (i % 2 === 0 && (i === 0 || i > 5)) bench(b, [p[0] + 1.8, p[1] + 2.5], ground(p[0] + 1.8, p[1] + 2.5), -1.07);
      if (i % 3 === 1) b.cylinder(M.post, p[0] - 0.8, ground(p[0], p[1]), p[1] - 1.4, 0.3, 0.9, 8);
    });
    // Low edge walls along the park path.
    for (let i = 1; i < 2; i++) along(b, PARK_PATH[i - 1], PARK_PATH[i], (l) => {
      const a = PARK_PATH[i - 1], c = PARK_PATH[i];
      for (let x = 4; x < l - 10; x += 16) {
        const t = (x + 4) / l, g = ground(a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t);
        cube(b, M.concrete, x, g - 0.5, -4.2, x + 8, g + 0.45, -3.7);
      }
    });
    for (const p of [[-38, 48], [-14, 44], [-12, 60]] as P2[]) lampPost(b, p, 0.1, 4.5);
    for (let i = 0; i < 8; i++) { const p = tp(G, -16 + i * 4, G.W / 2 + 10); b.cylinder(M.concrete, p[0], 0, p[1], 0.13, 0.9, 8); b.cylinder(M.red, p[0], 0.7, p[1], 0.14, 0.12, 8); }
    for (const p of [[-47, 22], tp(F, -4, F.W / 2 + 8)] as P2[]) { b.cylinder(M.red, p[0], 0, p[1], 0.16, 0.8, 8, { rTop: 0.12 }); blk(b, M.red, p[0], 0.5, p[1], 0.6, 0.14, 0.14, ''); }
    for (const u of [-12, 0, 12]) { const p = tp(F, u, F.W / 2 + 6.5); b.cylinder(M.post, p[0], 0, p[1], 0.3, 0.9, 8); }
  }
}
