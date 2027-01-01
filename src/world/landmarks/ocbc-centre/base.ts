// Street level and annexes of OCBC Centre: banking hall, terrace, car park, Centre East and Centre South.
import { offsetRing, ringEdges, type Edge, type MeshBuilder, type Ring, type SignAtlas, type Surface } from '../_kit/kit';
import { faceTo, faces, ledge, type FaceOpts } from './facade';
import { bar, flat, front, hash, onEdge, side } from './geom';
import type { Mats } from './mats';
import { portal, portalSigns } from './ocbc-front';
import { APRON, BAR, BAR_H, BED_TOP, BEDS, BOW, EAST, GLAZE, HALL, ISLANDS, LINK, PARK, PARK_F, PARK_H, PLINTH, R, SOUTH, TERRACE, eastRing, rect, stadium } from './plan';

const dim = (b: MeshBuilder, k: number, fn: () => void) => b.shade({ ao: k, tint: 0.5 + 0.5 * k }, fn);
const room = (b: MeshBuilder, k: number, top: number, fn: () => void) => b.shade({ glow: k, phase: top }, fn);

function doors(b: MeshBuilder, m: Mats, x: number, y: number, z: number, w = 2.4) {
  const h = 3.0, hw = w / 2;
  for (const s of [-1, 1]) bar(b, m.metal, x + s * hw - 0.08, x + s * hw + 0.08, y, y + h, z, z + 0.25, false);
  bar(b, m.metal, x - hw - 0.08, x + hw + 0.08, y + h, y + h + 0.25, z, z + 0.4);
  for (const s of [-1, 1]) bar(b, m.darkMetal, x + s * (hw + 0.14) - 0.06, x + s * (hw + 0.14) + 0.06, y, y + h + 0.25, z, z + 0.38, false);
  if (!b.near) return;
  bar(b, m.metal, x - 0.04, x + 0.04, y, y + h, z + 0.05, z + 0.15, false);
  for (const s of [-1, 1]) {
    bar(b, m.metal, x + s * 0.22 - 0.025, x + s * 0.22 + 0.025, y + 0.8, y + 2.0, z + 0.2, z + 0.25);
    bar(b, m.metal, Math.min(x, x + s * hw), Math.max(x, x + s * hw), y, y + 0.2, z + 0.05, z + 0.14);
  }
}

/** Banking hall behind the deep portal on the river side (kartaview-1877589929-f204, mapillary-8334547563324355-right). */
export function hall(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const { hw, top, glass: gz, floor: y } = HALL, back = -HALL.back, gw = GLAZE.hw;
  b.at(0, 0, 0, Math.PI, () => {
    if (b.lod === 2) { front(b, m.lobbyFar, -hw, hw, 0, top, R + 0.1); return; }
    portal(b, m);
    doors(b, m, 0, y, gz, 6);

    // interior: steel-lined walls, coffered ceiling, mezzanine and two round stairs
    const iw = 17;
    room(b, 1, top, () => {
      flat(b, m.inFloor, -iw, iw, y, back, gz);
      flat(b, m.inCeil, -iw, iw, top, back, gz, true);
      front(b, m.inSteel, -iw, iw, y, top, back);
      side(b, m.inSteel, -iw, y, top, back, gz, 1); side(b, m.inSteel, iw, y, top, back, gz, -1);
      for (const s of [-1, 1]) b.quad(m.inSteel, [s * (s > 0 ? iw : gw), y, gz], [s * (s > 0 ? gw : iw), y, gz], [s * (s > 0 ? gw : iw), top, gz], [s * (s > 0 ? iw : gw), top, gz]);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
        const x = -12.5 + i * 5, z = back + 2.8 + j * 4.5;
        flat(b, m.bulb, x - 0.5, x + 0.5, top - 0.04, z - 0.5, z + 0.5, true);
        bar(b, m.inWall, x - 2.5, x + 2.5, top - 0.7, top, z + 2.4, z + 2.6, true, false);
        b.box(m.inWall, [x - 2.6, top - 0.7, z - 2.6], [x - 2.4, top, z + 2.6], { top: false, bottom: true });
      }
      // mezzanine 3.6 m up
      const my = y + 3.6, mz = back + 6;
      b.box(m.inWall, [-iw, my - 0.6, back], [iw, my, mz], { bottom: m.inCeil });
      bar(b, m.inSteel, -iw, iw, my, my + 1.0, mz - 0.1, mz, true, false);
      bar(b, m.inBronze, -iw, iw, my + 1.0, my + 1.1, mz - 0.15, mz + 0.08, true, false);
      room(b, 0.5, top, () => flat(b, m.inCeil, -iw, iw, my - 0.62, back, mz - 1.6, true));
      // columns carrying the mezzanine
      for (const x of [-15, -5, 5, 15]) b.box(m.inSteel, [x - 0.35, y, mz - 0.9], [x + 0.35, my - 0.6, mz - 0.2], { top: false });
      flat(b, m.bulb, -iw + 1, iw - 1, my - 0.63, mz - 1.4, mz - 1.1, true);
      for (const x of [-9, 9]) {
        b.cylinder(m.inSteel, x, y, mz + 2.2, 0.5, 4.6, b.pick(10, 6));
        const k = b.pick(14, 5);
        for (let i = 0; i < k; i++) b.at(x, y + ((i + 1) / k) * 3.6, mz + 2.2, (i / k) * 4.2 + (x > 0 ? 2 : -1), () => b.box(m.inFloor, [0.4, -0.3, -0.45], [2.3, 0, 0.45], { bottom: true }));
      }
      // counters and a reception desk
      for (const x of [-12, -6, 0, 6, 12]) {
        b.box(m.inWood, [x - 2.4, y, back + 1.5], [x + 2.4, y + 1.05, back + 2.3]);
        b.box(m.inFloor, [x - 2.5, y + 1.05, back + 1.4], [x + 2.5, y + 1.12, back + 2.4]);
        front(b, m.inWarm, x - 2.2, x + 2.2, y + 1.5, y + 2.7, back + 0.05);
        bar(b, m.inBronze, x + 2.6, x + 3.4, y, my - 0.6, back, back + 0.6, false);
      }
      b.box(m.inDark, [-2.5, y, 1.0], [2.5, y + 1.0, 1.9], { top: false });
      b.box(m.inFloor, [-2.6, y + 1.0, 0.9], [2.6, y + 1.1, 2.0], { bottom: true });
      // lift lobby and offices behind the mezzanine
      // lift doors recessed between red piers
      for (const [a, c] of [[-3, -2.2], [-0.8, 0.8], [2.2, 3]]) bar(b, m.inRed, a, c, my, my + 3.0, back, back + 0.45, false);
      bar(b, m.inRed, -3, 3, my + 3.0, my + 4.2, back, back + 0.45);
      for (const x of [-1.5, 1.5]) front(b, m.inDark, x - 0.7, x + 0.7, my, my + 3.0, back + 0.1);
      // offices set back between projecting fins
      for (const x of [-14, -10.5, -7, 7, 10.5, 14]) {
        room(b, 0.45 + 0.8 * hash(x, 3), top, () => front(b, m.inWarm, x - 1.5, x + 1.5, my + 1.2, my + 4.4, back + 0.05));
        front(b, m.inDark, x - 0.06, x + 0.06, my + 1.2, my + 4.4, back + 0.1);
        front(b, m.inDark, x - 1.5, x + 1.5, my + 3.5, my + 3.6, back + 0.1);
        for (const s of [-1, 1]) bar(b, m.inSteel, x + s * 1.62 - 0.13, x + s * 1.62 + 0.13, my, top - 0.7, back, back + 0.7, false);
        bar(b, m.inBronze, x - 1.5, x + 1.5, my + 1.05, my + 1.2, back, back + 0.5, true, false);
        bar(b, m.inWall, x - 1.5, x + 1.5, my + 4.4, my + 4.8, back, back + 0.6, true, false);
      }
      bar(b, m.inBronze, -iw, iw, top - 1.6, top - 1.2, back, back + 0.4, true, false);
      // steel fins down the side walls
      if (b.near) for (const s of [-1, 1]) for (let z = back + 7; z < gz - 1; z += 2.4) b.box(m.inWall, [s * iw - 0.3, y, z - 0.2], [s * iw + 0.3, top, z + 0.2], { top: false });
      if (b.near) for (const x of [-14.5, 14.5]) for (const z of [0, 3.5]) b.box(m.inDark, [x - 0.4, y, z - 1.2], [x + 0.4, y + 0.5, z + 1.2]);
    });
    b.detail('high', (d) => room(d, 1, top, () => {
      for (let x = -6; x <= 6; x += 1.5) d.box(m.inSteel, [x - 0.12, y, -1.6], [x + 0.12, y + 1.0, -0.4]);
      for (const x of [-16, 16]) for (let z = back + 8; z < gz - 2; z += 3) d.box(m.inDark, [x - 0.5, y, z - 0.5], [x + 0.5, y + 1.8, z + 0.5]);
      for (let x = -15; x <= 15; x += 3) d.box(m.inDark, [x - 0.05, y + 4.6, back], [x + 0.05, top - 0.5, back + 0.12], { top: false });
    }));
  });
  portalSigns(b, m, signs);
  // address beside the portal
  signs?.place(3, -hw - 2.4, y + 4.4, -R - 0.08, 0, 3.4);
  signs?.place(4, -hw - 2.4, y + 3.7, -R - 0.08, 0, 3.4);
}

function bed(b: MeshBuilder, m: Mats, x: number, z: number, w: number, d: number, h = BED_TOP) {
  b.block(m.plinth, x, -0.5, z, w, h + 0.5, d, { bevel: b.near ? 0.04 : 0 });
  b.cap(m.soil, rect(x - w / 2 + 0.15, z - d / 2 + 0.15, x + w / 2 - 0.15, z + d / 2 - 0.15), h + 0.02);
}

/** Granite terrace and broad steps along Chulia Street. */
export function forecourt(b: MeshBuilder, m: Mats) {
  if (b.lod === 2) return;
  const { x0, x1, z } = TERRACE, y = HALL.floor;
  const apron = rect(-64, APRON, 60, 17);
  b.cap(m.pave, apron, 0.12);
  b.extrude(m.plinth, apron, -2, 0.12, { top: false });
  b.extrude(m.step, rect(x0, z, x1, 17), -1, y, { top: m.pave, smooth: 0 });
  b.at((x0 + x1) / 2, 0, z, Math.PI, () => {
    const w = (x1 - x0) / 2, n = 6;
    front(b, m.stair, -w, w, y - 0.12, y, 0.01);
    for (let i = 0; i < n; i++) bar(b, m.stair, -w, w, -0.3, y - ((y - 0.12) * (i + 1)) / (n + 1), (i * 2.6) / n - 0.01, ((i + 1) * 2.6) / n);
    if (b.near) for (const x of [-8, 0, 8]) {
      const px = x - (x0 + x1) / 2;
      b.strut(m.metal, [px, y + 0.9, -0.2], [px, 1.05, 2.7], 0.025, 5);
      b.strut(m.metal, [px, y, -0.2], [px, y + 0.9, -0.2], 0.022, 5);
      b.strut(m.metal, [px, 0.12, 2.7], [px, 1.05, 2.7], 0.022, 5);
    }
  });
  // broad dark plinth of the sculpture beside the west end of the steps (kartaview-1880690905-f216)
  {
    const P = PLINTH, bev = b.near ? 0.05 : 0;
    const cx = (P.x0 + P.x1) / 2, cz = (P.z0 + P.z1) / 2, w = P.x1 - P.x0, d = P.z1 - P.z0;
    // body over a recessed foot, under an overhanging coping
    dim(b, 0.3, () => b.block(m.darkStone, cx, -0.5, cz, w - 0.5, 0.85, d - 0.5, { top: false }));
    b.block(m.darkStone, cx, 0.35, cz, w - 0.2, P.h - 0.55, d - 0.2, { top: false, bottom: true });
    b.block(m.darkStone, cx, P.h - 0.2, cz, w, 0.2, d, { bevel: bev, bottom: true });
    dim(b, 0.4, () => b.block(m.darkStone, cx, P.h, cz, 7.7, 0.1, 3.7, { top: false }));
    b.block(m.darkStone, cx, P.h + 0.1, cz, 8, 0.25, 4, { bevel: bev, bottom: true });
  }
  for (const [bx, bz, w, d] of BEDS) bed(b, m, bx, bz, w, d);
  for (const [ix, iz, r] of ISLANDS) b.cylinder(m.darkStone, ix, y, iz, r, 0.2, b.pick(16, 8));
  if (!b.near) return;
  // lamp posts along the lane to the car park
  for (const [lx, lz] of [[-42, 4]] as const) {
    const y0 = 0.12;
    b.cylinder(m.darkMetal, lx, y0, lz, 0.07, 5, 6);
    b.box(m.darkMetal, [lx - 0.2, y0 + 5, lz - 0.4], [lx + 0.2, y0 + 5.15, lz + 0.4]);
    b.cap(m.lamp, rect(lx - 0.15, lz - 0.35, lx + 0.15, lz + 0.35), y0 + 4.98, true);
  }
  b.detail('high', (d) => {
    d.cap(m.darkMetal, rect(x0, z - 2.85, x1, z - 2.7), 0.135);
    for (let x = -20; x <= 18; x += 6) d.cap(m.darkMetal, rect(x, z + 0.3, x + 0.6, z + 0.9), y + 0.012);
  });
}

/** Modelled slab edges over a facade run. */
function bands(b: MeshBuilder, s: Surface, ring: Ring, y0: number, y1: number, f: number, out: number, h: number, keep: (e: Edge) => boolean = () => true) {
  for (const e of ringEdges(ring)) if (keep(e)) onEdge(b, e, () => {
    for (let y = y0; y < y1 - 0.1; y += f) bar(b, s, -e.len / 2 - out * 0.3, e.len / 2 + out * 0.3, y, y + h, -0.05, out, true, false);
  });
}

/** Open decks of the car park: slabs, parapets and columns in front of a lit interior. */
function decks(b: MeshBuilder, m: Mats, e: Edge) {
  const w = e.len / 2, D = 5;
  const n = Math.round(e.len / 8);
  onEdge(b, e, () => {
    room(b, 0.8, 3.6, () => {
      front(b, m.deck, -w, w, -1, PARK_H, -D);
      side(b, m.deck, -w, -1, PARK_H, -D, 0, 1); side(b, m.deck, w, -1, PARK_H, -D, 0, -1);
    });
    for (let k = 0; k < 6; k++) {
      const y = k * PARK_F, c = y + PARK_F - 0.4;
      bar(b, m.deckEdge, -w, w, k ? y - 0.4 : -1, y + 1.2, -0.3, 0, true, false);
      room(b, 0.7 + 0.5 * hash(k, e.len), 3.6, () => {
        flat(b, m.deck, -w, w, c, -D, -0.3, true);
        flat(b, m.deck, -w, w, y + 0.05, -D, -0.3);
        for (let i = 0; i < n * 2; i++) {
          const x = -w + ((i + 0.5) / (n * 2)) * e.len;
          flat(b, m.deckTube, x - 0.9, x + 0.9, c - 0.3, -3.0, -2.7, true);
          front(b, m.deckTube, x - 0.9, x + 0.9, c - 0.5, c - 0.3, -2.7);
        }
      });
    }
    bar(b, m.deckEdge, -w, w, PARK_H - 0.4, PARK_H, -0.3, 0, false, false);
    for (let i = 0; i <= n; i++) { const x = Math.max(-w + 0.35, Math.min(w - 0.35, -w + (i / n) * e.len)); bar(b, m.deckEdge, x - 0.35, x + 0.35, -0.5, PARK_H, -0.9, -0.2, false); }
    b.detail('high', (d) => room(d, 0.6, 3.6, () => {
      for (let k = 1; k < 6; k++) for (let i = 0; i < n * 3; i++) if (hash(i, k + e.len) > 0.55) {
        const x = -w + ((i + 0.5) / (n * 3)) * e.len, y = k * PARK_F;
        d.box(m.inDark, [x - 0.9, y + 0.2, -4.8], [x + 0.9, y + 1.0, -0.8]);
        d.box(m.inDark, [x - 0.75, y + 1.0, -3.8], [x + 0.75, y + 1.5, -1.8]);
      }
    }));
  });
}

function carPark(b: MeshBuilder, m: Mats) {
  if (b.lod === 2) { faces(b, m.park, PARK, 0, PARK_H); b.cap(m.roof, PARK, PARK_H); return; }
  const open = (e: Edge) => b.near && e.len > 10 && (e.n[1] < -0.9 || e.n[0] < -0.9);
  const o: FaceOpts = { face: (e) => (open(e) ? null : e.len < 6 ? m.concrete : m.park), crease: 0.4 };
  faces(b, m.park, PARK, -1, PARK_H, o);
  for (const e of ringEdges(PARK)) if (open(e)) decks(b, m, e);
  b.cap(m.roof, PARK, PARK_H);
  ledge(b, m.concrete, PARK, PARK_H, 0.05, 1.1, 0.35);
  // link from the tower into the car park
  b.box(m.clad, [-14, -1, R - 0.2], [14, 12, 22.5], { top: m.roof });
  if (b.near) {
    // vehicle entrance on Synagogue Street
    b.box(m.darkMetal, [-63, -0.5, 30], [-62.5, 3.2, 38]);
    b.box(m.concrete, [-64.5, 3.2, 29], [-62.5, 3.7, 39], { bottom: true });
    b.cap(m.deckTube, rect(-64, 31, -63.7, 37), 3.17, true);
    for (let x = -58; x < -28; x += 2.6) b.cap(m.white, rect(x, 22, x + 0.12, 27), PARK_H + 0.02);
  }
  b.block(m.concrete, -40, PARK_H, 40, 8, 3.5, 6, { top: m.roof });
  b.block(m.plant, 10, PARK_H, 36, 14, 3, 8, { top: m.roof });
}

function south(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  const { cx, cz, half, r, h } = SOUTH, n = b.pick(14, 8, 4);
  const ring = stadium(n, r, half, cx, cz);
  if (b.lod === 2) { faces(b, m.south, ring, 0, h); b.cap(m.roof, ring, h); return; }
  const inner = stadium(n, r - 1.5, half, cx, cz);
  faces(b, m.shop, inner, -1, 7.2);
  b.cap(m.soffit, ring, 7.2, true);
  faces(b, m.south, ring, 7.2, h, { fit: 'world' });
  b.cap(m.roof, ring, h);
  // deep parapet carrying the name (commons-688454)
  ledge(b, m.white, ring, h, 0.4, 3.2, 0.4);
  signs?.place(0, cx - half * 0.6, h + 1.7, cz + r + 0.5, Math.PI, 7);
  b.block(m.plant, cx, h, cz, 18, 2.5, 8, { top: m.roof });
  if (b.near) {
    bands(b, m.trim, ring, 7.2, h, 3.6, 0.6, 1.2);
    for (const e of ringEdges(ring)) onEdge(b, e, () => {
      const k = Math.max(1, Math.round(e.len / 6.4));
      for (let i = 0; i < k; i++) { const x = -e.len / 2 + (i / k) * e.len; bar(b, m.trim, x - 0.4, x + 0.4, 7.2, h, -0.1, 0.55, false); }
    });
    for (let x = -half; x <= half; x += 8.9) b.cylinder(m.white, cx + x, -0.5, cz + r - 0.6, 0.5, 7.7, 10, { top: false });
    // red entrance canopy on Church Street
    b.box(m.redBand, [cx - 30, 4.2, cz + r - 2], [cx - 20, 5.0, cz + r + 1.2], { bottom: m.soffit });
  }
}

function eastWing(b: MeshBuilder, m: Mats) {
  const n = b.pick(14, 7, 3), ring = eastRing(n), { h, base, f, hw, crown } = EAST, top = h - crown;
  const bowed = (e: Edge) => e.mid[1] < BOW.cz && e.mid[0] < BOW.cx && e.n[0] < 0.01 && e.n[1] < 0.01;
  const west = (e: Edge) => e.n[0] < -0.99;
  const pick = (e: Edge) => (bowed(e) || west(e) ? m.east : e.n[0] > 0.9 || e.n[1] > 0.9 ? m.eastEnd : m.white);
  b.at(EAST.x, 0, EAST.z, EAST.rot, () => {
    if (b.lod === 2) { faces(b, m.east, ring, 0, h, { face: pick }); b.cap(m.roof, ring, h); return; }
    // two-storey colonnade under the bowed front (kartaview-1877562937-f165)
    const inner = eastRing(n, 2.6), mid = base / 2;
    faces(b, m.shop, inner, -1, mid, { face: (e) => (bowed(e) ? m.eastShop : m.shop) });
    dim(b, 0.55, () => b.cap(m.soffit, ring, mid, true));
    b.extrude(m.white, ring, mid, mid + 0.9, { top: m.pave, smooth: 20 });
    faces(b, m.eastShop, inner, mid + 0.9, base - 0.8, { face: (e) => (bowed(e) ? m.eastShop : null) });
    faces(b, m.white, ring, mid + 0.9, base, { face: (e) => (bowed(e) ? null : pick(e) === m.east ? m.eastBase : m.white) });
    faces(b, m.white, ring, base - 0.8, base, { face: (e) => (bowed(e) ? m.white : null) });
    dim(b, 0.55, () => b.cap(m.soffit, ring, base - 0.8, true));
    // close the ends of the upper colonnade
    b.box(m.white, [BOW.cx - 0.2, mid, -31], [BOW.cx + 0.4, base, -27]);
    b.box(m.white, [BOW.cx - BOW.rx, mid, BOW.cz - 0.3], [-12, base, BOW.cz + 0.3]);
    faces(b, m.east, ring, base, top, { face: pick });
    // open loggia under the roof slab (commons-89112032)
    const loggia = eastRing(n, 2.5);
    faces(b, m.east, loggia, top, h, { face: (e) => (bowed(e) ? m.east : m.white) });
    b.cap(m.roof, ring, top);
    b.extrude(m.white, ring, h - 0.6, h + 0.8, { top: m.roof, bottom: m.soffit, smooth: 20 });
    // stone pier at the north-east corner
    b.box(m.white, [BOW.cx, -1, -31.2], [hw + 0.2, h + 1.6, -26], { top: m.roof });
    b.block(m.plant, -1, h + 0.8, 8, 12, 3.5, 20, { top: m.roof });
    b.block(m.white, -5, h + 0.8, 24, 7, 4, 7, { top: m.roof });
    const glazed = (e: Edge) => pick(e) === m.east;
    for (const e of ringEdges(ring)) if (glazed(e)) onEdge(b, e, () => {
      const w = e.len / 2, k = Math.max(1, Math.round(e.len / 2.6));
      // projecting spandrels between recessed glazing (kartaview-1877593977-f226)
      for (let y = base; y < top - 0.1; y += f) {
        bar(b, m.spandrel, -w - 0.03, w + 0.03, y > base ? y - 0.5 : y, y + 0.86, -0.05, 0.25, true, false);
        if (b.near) bar(b, m.metal, -w, w, y + 0.86, y + 0.94, -0.05, 0.34, true, false);
      }
      for (let i = 0; i < k; i++) { const x = -w + (i / k) * e.len; bar(b, m.metal, x - 0.1, x + 0.1, base, top, -0.05, 0.45, false); }
    });
    for (const e of ringEdges(inner)) if (bowed(e)) onEdge(b, e, () => {
      const w = e.len / 2, k = Math.max(1, Math.round(e.len / 3));
      for (let i = 0; i < k; i++) {
        const x = -w + (i / k) * e.len;
        bar(b, m.darkMetal, x - 0.07, x + 0.07, 0.5, mid, 0, 0.2, false);
        bar(b, m.darkMetal, x - 0.07, x + 0.07, mid + 0.9, base - 0.8, 0, 0.2, false);
      }
      bar(b, m.darkMetal, -w, w, 3.9, 4.1, 0, 0.22, true, false);
      bar(b, m.darkStone, -w, w, 0.5, 1.15, 0, 0.15, true, false);
      if (b.near) bar(b, m.darkMetal, -w, w, 9.0, 9.1, 0, 0.18, true, false);
    });
    for (const e of ringEdges(ring)) if (bowed(e)) onEdge(b, e, () => {
      // pale canopies over both storeys of the colonnade
      const w = e.len / 2 + 0.08;
      bar(b, m.porch, -w, w, mid + 0.1, mid + 0.45, -0.05, 1.5, true, false);
      bar(b, m.porch, -w, w, base - 0.75, base - 0.4, -0.05, 1.3, true, false);
    });
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.5) / 5) * Math.PI / 2, rx = BOW.rx - 0.6, rz = BOW.rz - 0.6;
      b.at(BOW.cx - rx * Math.sin(a), 0, BOW.cz - rz * Math.cos(a), Math.atan2(-Math.sin(a), -Math.cos(a)), () => {
        b.box(m.white, [-0.6, -0.5, -0.6], [0.6, base - 0.8, 0.6], { top: false });
        b.box(m.darkStone, [-0.65, 0.5, -0.65], [0.65, 1.2, 0.65]);
      });
    }
    if (b.near) {
      for (const e of ringEdges(ring)) {
        if (!bowed(e)) onEdge(b, e, () => {
          const k = Math.max(1, Math.round(e.len / 8));
          if (e.len > 3.5) for (let i = 0; i < k; i++) b.cylinder(m.white, -e.len / 2 + ((i + 0.5) / k) * e.len, -0.5, -0.7, 0.5, mid + 0.5, 10, { top: false });
        });
      }
      for (let i = 0; i <= 4; i++) {
        const a = (i / 4) * Math.PI / 2;
        b.box(m.white, [BOW.cx - (BOW.rx - 0.8) * Math.sin(a) - 0.4, top, BOW.cz - (BOW.rz - 0.8) * Math.cos(a) - 0.4], [BOW.cx - (BOW.rx - 0.8) * Math.sin(a) + 0.4, h - 0.6, BOW.cz - (BOW.rz - 0.8) * Math.cos(a) + 0.4], { top: false });
      }
      // entrance canopy toward Phillip Street
      b.box(m.trim, [hw - 2, 4.6, -6], [hw + 2.5, 5.2, 6], { bottom: m.soffit });
      b.cap(m.lamp, rect(hw + 0.5, -4, hw + 1, 4), 4.57, true);
      b.detail('high', (d) => {
        bands(d, m.trim, ring, base, top, f, 0.15, 0.3, (e) => pick(e) === m.eastEnd);
        bands(d, m.metal, ring, base + 3.3, top, f, 0.08, 0.08, glazed);
      });
    }
  });
  // glazed link with a curved glass canopy between the tower and Centre East (kartaview-1877593977-f226)
  {
    const { x0, x1, z, h, door } = LINK, c = (x0 + x1) / 2, w = (x1 - x0) / 2, y = HALL.floor, dx = c - door, D = 9;
    b.at(c, 0, z, Math.PI, () => {
      front(b, m.linkGlass, -w, w, y, h, 0);
      flat(b, m.roof, -w, w, h, z - 17, 0);
      room(b, 0.65, h, () => {
        flat(b, m.inFloor, -w, w, y, -D, 0);
        flat(b, m.inCeil, -w, w, h - 0.05, -D, 0, true);
        front(b, m.inWall, -w, w, y, h, -D);
        side(b, m.inWall, -w, y, h, -D, 0, 1); side(b, m.inWall, w, y, h, -D, 0, -1);
        bar(b, m.inSteel, -w, w, 5.0, 5.8, -D, -4);
        room(b, 0.3, h, () => flat(b, m.inCeil, -w, w, 4.98, -D, -4, true));
        front(b, m.inWarm, -w, w, 1.6, 3.8, -D + 0.05);
        for (let i = -2; i <= 2; i++) {
          b.box(m.inDark, [dx + i * 2.4 - 0.15, y, -D], [dx + i * 2.4 + 0.15, h, -D + 0.3], { top: false });
          flat(b, m.bulb, dx + i * 2.4 - 0.6, dx + i * 2.4 + 0.6, h - 0.1, -3, -2.7, true);
        }
      });
      bar(b, m.metal, -w, w, h - 0.35, h, 0, 0.35);
      bar(b, m.metal, -w, w, 5.3, 5.5, 0, 0.25);
      bar(b, m.darkStone, -w, w, y, y + 0.2, 0, 0.2, true, false);
      for (let x = -w + 1; x < w; x += 2.2) bar(b, m.metal, x - 0.05, x + 0.05, y, h, -0.3, 0.22, false);
      doors(b, m, dx, y, 0, 3);
      // canopy bowing outward in plan
      const k = b.pick(10, 5), cy = 9.0, half = 7.5;
      const edge = (i: number): [number, number, number] => { const u = (i / k) * 2 - 1; return [dx + u * half, cy + 0.5 * (1 - u * u), 2.5 + 3.5 * (1 - u * u)]; };
      for (let i = 0; i < k; i++) {
        const p = edge(i), q = edge(i + 1);
        const quad: [number, number, number][] = [[p[0], cy, 0], [q[0], cy, 0], q, p];
        faceTo(b, m.canopy, quad, [0, 1, 0]); faceTo(b, m.canopy, quad, [0, -1, 0]);
        b.beam(m.porch, p, q, 0.14, 0.22);
        b.beam(m.metal, [p[0], cy - 0.15, 0], [p[0], p[1] - 0.15, p[2]], 0.08, 0.2);
        if (b.near && i % 2) b.strut(m.metal, [p[0], h, 0.1], [p[0], p[1], p[2] - 0.8], 0.03, 4);
      }
    });
  }
  // link between the car park and Centre East
  b.box(m.clad, [32, -1, 22], [46, 10.8, 40], { top: m.roof });
}

function pavilion(b: MeshBuilder, m: Mats) {
  if (b.lod === 2) return;
  // dark timber pavilion under the trees (mapillary-1447408972258017)
  faces(b, m.shop, offsetRing(BAR, -0.8), -1, BAR_H);
  b.extrude(m.timber, offsetRing(BAR, 0.3), 3.8, 4.3, { top: m.timber, bottom: m.timber, smooth: 0 });
  b.extrude(m.timber, offsetRing(BAR, 0.5), BAR_H - 0.6, BAR_H, { top: m.roof, bottom: m.timber, smooth: 0 });
  for (const e of ringEdges(BAR)) onEdge(b, e, () => {
    const w = e.len / 2, k = Math.max(1, Math.round(e.len / 3));
    for (let i = 0; i <= k; i++) { const x = -w + (i / k) * e.len; bar(b, m.timber, x - 0.15, x + 0.15, 0, BAR_H - 0.6, -0.8, 0.1, false); }
    // open slats across the upper floor
    for (let y = 4.5; y < BAR_H - 0.8; y += b.near ? 0.6 : 1.2) bar(b, m.timber, -w, w, y, y + (b.near ? 0.3 : 0.6), -0.1, 0.15, b.near, false);
  });
  if (b.near) for (let i = 0; i < 4; i++) {
    const x = -56 + i * 2.0 + hash(i) * 0.3;
    b.cylinder(m.darkMetal, x, 0.12, -11.6, 0.4, 0.75, 8);
  }
}

export function annexes(b: MeshBuilder, m: Mats, signs: SignAtlas | null) {
  carPark(b, m);
  south(b, m, signs);
  eastWing(b, m);
  pavilion(b, m);
}
