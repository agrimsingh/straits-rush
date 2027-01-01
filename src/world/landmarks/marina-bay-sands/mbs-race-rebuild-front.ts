// The rebuilt Bayfront Avenue frontage: a white colonnade hung with an open ribbed canopy, in front of
// the expo's tiled boxes over a double-height concourse, the casino Artwall and the panelled theatre.
import type { MeshBuilder, Surface } from '../_kit/kit';
import type { Vec2 } from '../_kit/meta';
import { bannerRect, graphicRect, packU, packV, posterRect, roomAux, signRect, tag, WF } from './mbs-race-rebuild-look';
import { rmats, type RMats } from './mbs-race-rebuild-mats';
import { BOX_TOP, BOX_Z, CAN_Y, CAN_Z, COURSE_Z, EXPO_Z, G0, isExpo, LEDGE0, LEDGE1, LEDGE_Z, LOW, OUT, PIER_W, PIER_Z0, PIER_Z1, RBAYS, U0, UP, type RBay } from './mbs-race-rebuild-plan';
import { furnish, pane, picture, Room, type RoomSpec } from './mbs-race-rebuild-rooms';
import { bayAt, beamOf, coreRing, FACE, FLOOR, PLANTER_Y, PLANTER_Z, planterOf, potsOf, waveZ } from './podium-front';
import { bar, bx, cb, DOWN, face, faceUV, neg, patch, range, UP as UP3, up3, wallTo, wx, wy, wz, type P3 } from './podium-geo';
import { frontMats, type Mats } from './podium-mats';
import type { Hall } from './podium-plan';

const lowRoom = (q: RBay, style: number = WF.photo): RoomSpec => ({ bay: q.k, plate: q.plate, warm: q.warm, lev: q.lev, seed: q.k, style });
const upRoom = (q: RBay, lv = 0): RoomSpec => ({ bay: q.k, plate: lv ? [5, 11, 6, 14][(q.k + lv) % 4] : q.uplate, warm: 0.3 + 0.1 * (lv % 2), lev: q.ulev, seed: q.k + lv * 5 });
const nb = (q: RBay, d: number): RBay | undefined => RBAYS[q.hall][q.i + d];
/** Span of a bay, reaching over the joint to a neighbour that continues the same surface. */
const run = (q: RBay, same: (o: RBay) => boolean): [number, number] => {
  const a = nb(q, -1), c = nb(q, 1);
  return [a && same(a) ? -0.2 : q.x0, c && same(c) ? q.w + 0.2 : q.x1];
};
const lamp = (b: MeshBuilder, s: Surface, k: number, fn: () => void) => b.shade({ glow: k }, fn);

function grid(b: MeshBuilder, s: Surface, x0: number, x1: number, y0: number, y1: number, z: number, px: number, py: number, d = 0.16) {
  const n = Math.max(1, Math.round((x1 - x0) / px)), m = Math.max(1, Math.round((y1 - y0) / py));
  if (px < 50) for (let i = 0; i <= n; i++) { const x = x0 + ((x1 - x0) * i) / n; bx(b, s, x - 0.05, y0, z - 0.05, x + 0.05, y1, z + d, 'ktb'); }
  for (let j = 0; j <= m; j++) { const y = y0 + ((y1 - y0) * j) / m; bx(b, s, x0, y - 0.055, z - 0.05, x1, y + 0.055, z + d * 0.8, 'klr'); }
}
/** Hung glazing: horizontal T-sections and slim hangers. */
function hung(b: MeshBuilder, R: RMats, x0: number, x1: number, y0: number, y1: number, z: number, py: number) {
  const m = Math.max(1, Math.round((y1 - y0) / py));
  for (let j = 0; j <= m; j++) { const y = y0 + ((y1 - y0) * j) / m; bx(b, R.tee, x0, y - 0.07, z - 0.02, x1, y + 0.07, z + 0.22, 'klr'); }
  const n = Math.max(1, Math.round((x1 - x0) / 3));
  for (let i = 1; i < n; i++) { const x = x0 + ((x1 - x0) * i) / n; bx(b, R.mullionDark, x - 0.04, y0, z + 0.1, x + 0.04, y1, z + 0.2, 'ktb'); }
}

function doors(b: MeshBuilder, R: RMats, x0: number, x1: number, z: number, s = R.mullion) {
  const n = Math.max(2, Math.round((x1 - x0) / 1.2)), w = (x1 - x0) / n, y1 = FLOOR + 3.0;
  for (let i = 0; i <= n; i++) { const x = x0 + i * w; bx(b, s, x - 0.04, FLOOR, z - 0.04, x + 0.04, y1, z + 0.08, 'ktb'); }
  bx(b, s, x0, y1, z - 0.06, x1, y1 + 0.25, z + 0.12, 'klr');
  bx(b, s, x0, FLOOR, z - 0.04, x1, FLOOR + 0.18, z + 0.08, 'klrb');
  for (let i = 0; i < n; i++) cb(b, R.brass, x0 + (i + (i % 2 ? 0.15 : 0.85)) * w, FLOOR + 0.8, z + 0.12, 0.04, 1.1, 0.05, 'k');
}

function fasciaSign(b: MeshBuilder, R: RMats, i: number, cx: number, y: number, z: number, w = 5.6) {
  const h = w / 8;
  bx(b, R.mullionDark, cx - w / 2 - 0.1, y - 0.08, z - 0.15, cx + w / 2 + 0.1, y + h + 0.08, z, 'k');
  picture(b, R.sign, signRect(i), cx - w / 2, cx + w / 2, y, y + h, z + 0.02);
}

// ---------- ground floor ----------
function ground(b: MeshBuilder, R: RMats, q: RBay) {
  const { x0, x1, gz: z, bk, ceil, ex } = q, expo = isExpo(q);
  const ew = expo ? Math.max(q.ew, 2.4) : q.ew, a = ex - ew, c = ex + ew;
  const spec = lowRoom(q, expo ? WF.stack : WF.photo);
  if (q.low === LOW.art) return artLow(b, R, q);
  if (!b.near) {
    const [l, r] = expo ? run(q, isExpo) : [x0, x1];
    pane(b, expo ? R.paneHallFar : R.paneLowFar, spec, l, r, FLOOR, ceil, z);
    if (q.low === LOW.shop) picture(b, R.poster, graphicRect(q.art), x0 + 0.8, x0 + 3.6, FLOOR + 1.0, FLOOR + 2.4, z + 0.1);
    if (!expo && q.ground !== 'lobby' && q.low !== LOW.entry) fasciaSign(b, R, q.sign, ex, 4.3, z + 0.3, 7.2);
    return;
  }
  const same = (o: RBay | undefined) => expo && !!o && isExpo(o);
  const prev = nb(q, -1), next = nb(q, 1), open: [boolean, boolean] = [same(prev), same(next)];
  const l = open[0] ? -0.3 : x0, r = open[1] ? q.w + 0.3 : x1;
  const room = new Room(b, R, spec, l, r, FLOOR, ceil - FLOOR, z, bk);
  const clear: [number, number] = [a, c];

  if (q.low === LOW.entry) {
    // The casino's main entrance: a deep dark recess around lit doors.
    for (const [p, s] of [[x0, a], [c, x1]]) wz(b, R.dark, p, s, FLOOR, G0, z);
    wz(b, R.dark, a, c, 4.4, G0, z + 0.25);
    const zb = z - q.ed;
    wx(b, R.dark, zb, z, FLOOR, 4.4, a); wx(b, R.dark, zb, z, FLOOR, 4.4, c, -1);
    wy(b, R.soffit, a, c, zb, z, 4.4, -1);
    wy(b, R.pave, a, c, zb, z, FLOOR + 0.02);
    for (const [x, s] of [[a + 0.02, 1], [c - 0.02, -1]]) for (let k = 0; k < 3; k++) lamp(b, R.lamp, 1.2, () => wx(b, R.lamp, zb + 0.5 + k, zb + 0.62 + k, 0.8, 4.0, x, s));
    pane(b, R.paneLow, spec, a, c, FLOOR, 4.4, zb);
    doors(b, R, a, c, zb, R.brass);
    return;
  }

  wz(b, R.glass, l, r, FLOOR, ceil, z);
  doors(b, R, a, c, z);
  for (const [p, s] of [[l, a], [c, r]]) {
    bx(b, R.mullionDark, p, FLOOR, z - 0.05, s, FLOOR + 0.12, z + 0.08, 'kblr');
    grid(b, expo ? R.mullion : R.mullionDark, p, s, FLOOR, expo ? 3.6 : 4.2, z, 2.2, 9, 0.12);
  }
  for (const [x, pz] of potsOf(q)) room.pot(x, pz);

  if (expo) {
    hung(b, R, l, r, 3.6, ceil, z, 1.6);
    bx(b, R.spandrel, l, 3.6, z, r, 3.9, z + 0.25, 'klr');
    furnish(room, 'concourse', { clear, open, art: (i) => bannerRect(Math.floor(q.i / 3) + i) });
    if (q.low === LOW.lobby) bx(b, R.dark, x0, 4.3, q.z - 0.1, x1, 5.4, q.z + 0.25, '');
    else if (q.i % 2 === 1) fasciaSign(b, R, q.sign, ex, 4.0, z + 0.3, 7.2);
    if (q.low === LOW.service) {
      // Clad service core beside the glazing.
      bx(b, R.pale, x0, FLOOR, z, x0 + 3.2, 3.6, z + 0.4, 'kb');
      wz(b, R.louvre, x0 + 0.5, x0 + 2.7, FLOOR + 0.4, 3.2, z + 0.42);
    }
    return;
  }
  // Dark fascia carrying the sign.
  const signed = q.ground === 'lobby';
  bx(b, R.dark, x0, 4.2, z - 0.1, x1, G0, z + 0.25, 'klr');
  if (!signed) fasciaSign(b, R, q.sign, ex, 4.3, z + 0.4, 7.2);
  const art = (i: number) => posterRect(q.k + i);
  if (q.low === LOW.shop) {
    const retail = q.plate === 15 || q.plate === 1;
    furnish(room, retail ? 'shop' : 'dine', { clear });
    // Lit window graphics beside the doors.
    [[x0, a], [c, x1]].forEach(([p, s], i) => {
      const w = Math.min(3.6, s - p - 0.5);
      if (w < 1.8 || (i === 0 && retail)) return;
      const m = (p + s) / 2, y = retail ? FLOOR + 2.0 : FLOOR + 1.5, gz = z - 0.12;
      bx(b, R.mullionDark, m - w / 2 - 0.06, y - 0.06, gz - 0.1, m + w / 2 + 0.06, y + w / 2 + 0.06, gz - 0.02, '');
      picture(b, R.poster, graphicRect(q.art + i * 3), m - w / 2, m + w / 2, y, y + w / 2, gz, 0.75);
    });
  } else furnish(room, q.low === LOW.lobby ? 'lobby' : 'foyer', { clear, art });
}

// ---------- Artwall ----------
function artLow(b: MeshBuilder, R: RMats, q: RBay) {
  let [x0, x1] = run(q, (o) => o.low === LOW.art);
  const z = q.gz;
  if (nb(q, -1)?.low !== LOW.art) {
    // Side door at the start of the run.
    const a = q.ex - 1.8, c = q.ex + 1.8, d = z - 1.6, h = 3.8;
    wz(b, R.pale, x0, a, FLOOR, G0, z); wz(b, R.pale, a, c, h, G0, z); wz(b, R.pale, c, c + 0.6, FLOOR, G0, z);
    wx(b, R.pale, d, z, FLOOR, h, a); wx(b, R.pale, d, z, FLOOR, h, c, -1);
    wy(b, R.soffit, a, c, d, z, h, -1); wy(b, R.pave, a, c, d, z, FLOOR + 0.02);
    pane(b, R.paneLow, { bay: q.k, plate: 10, warm: 0.6, lev: 1, seed: 3 }, a, c, FLOOR, h, d);
    if (b.near) doors(b, R, a, c, d);
    x0 = c + 0.6;
  }
  const u = q.t0;
  faceUV(b, R.artLow, [[x0, FLOOR, z], [x1, FLOOR, z], [x1, G0, z], [x0, G0, z]], [[u + x0, 0], [u + x1, 0], [u + x1, 5], [u + x0, 5]], [0, 0, 1]);
  bx(b, R.artTrim, x0, G0, z, x1, G0 + 0.2, z + 0.2, 'klr');
  if (!b.near) return;
  for (let k = Math.ceil((u + x0) / 0.9); k * 0.9 < u + x1; k++) { const x = k * 0.9 - u; bx(b, R.artTrim, x - 0.03, FLOOR, z, x + 0.03, G0, z + 0.12, 'ktb'); }
}

/** Three tiers of staggered glass and steel panels on a gentle wave, each with a fin, washed from the foot. */
function artUp(b: MeshBuilder, R: RMats, q: RBay) {
  const same = (o: RBay) => o.up === UP.art;
  const [x0, x1] = run(q, same), y0 = U0 + 0.2, th = 3.6, y1 = y0 + 3 * th;
  const X = range(x0, x1, b.pick(8, 3));
  const at = (x: number, y: number, o = 0): P3 => [x, y, waveZ(q, x) + o];
  patch(b, R.artBack, X, [y0, y1], (x, y) => at(x, y, -0.3), (_x, y) => [q.k * 2 + 0.5, y - y0], [0, 0, 1]);
  // trough of uplights along the foot
  patch(b, R.artTrim, X, [0, 1], (x, k) => (k ? at(x, y0 - 0.4, 1.3) : [x, y0 - 0.4, FACE - 0.2]), (x, k) => [x, k * 3], DOWN);
  patch(b, R.artTrim, X, [y0 - 0.4, y0], (x, y) => at(x, y, 1.3), (x, y) => [x, y], [0, 0, 1]);
  patch(b, R.artTrim, X, [0, 1], (x, k) => (k ? at(x, y0, 1.3) : [x, y0, FACE - 0.2]), (x, k) => [x, k * 3], UP3);
  patch(b, R.artTrim, X, [0, 1], (x, k) => (k ? at(x, y1, 0.8) : [x, y1, FACE - 0.2]), (x, k) => [x, k * 3], DOWN);
  wz(b, R.dark, x0, x1, y1, q.top, FACE);
  wz(b, R.dark, x0, x1, G0, y0, FACE);
  for (const [x, o, sg] of [[x0, nb(q, -1), -1], [x1, nb(q, 1), 1]] as [number, RBay | undefined, number][])
    if (!o || !same(o)) wx(b, R.artTrim, FACE, waveZ(q, x) + 1.3, y0 - 0.4, y1, x, sg);

  const pitch = b.pick(1.3, 2.6), n = Math.round((x1 - x0) / pitch), w = (x1 - x0) / n;
  for (let t = 0; t < 3; t++) for (let i = 0; i < n + (t % 2); i++) {
    const off = (t % 2) * 0.5;
    const a = Math.max(x0, x0 + (i - off) * w), c = Math.min(x1, x0 + (i - off + 1) * w);
    const m = (a + c) / 2, k = Math.round((q.t0 + m) / 1.3), sd = (k * 3 + t) * 4;
    const rnd = Math.abs(Math.sin(k * 12.9898 + t * 78.2) * 43758.5453) % 1;
    const lo = y0 + t * th + 0.06, hi = lo + th - 0.12;
    const z = waveZ(q, m) + 0.15 * rnd;
    const v0 = lo - y0, v1 = hi - y0;
    faceUV(b, R.artFace, [[a + 0.04, lo, z], [c - 0.04, lo, z], [c - 0.04, hi, z], [a + 0.04, hi, z]], [[sd, v0], [sd + 1, v0], [sd + 1, v1], [sd, v1]], [0, 0, 1]);
    for (const [fx, dep, s2] of b.near ? [[a + 0.05, 0.75, sd], [m, 0.45, sd + 2]] : [[a + 0.05, 0.8, sd]])
      for (const sg of [-1, 1]) faceUV(b, R.artFin, [[fx, lo, z], [fx, lo, z + dep], [fx, hi, z + dep], [fx, hi, z]], [[s2, v0], [s2 + 1, v0], [s2 + 1, v1], [s2, v1]], [sg, 0, 0]);
    if (b.near && t === 0) lamp(b, R.lampBlue, 1.8, () => cb(b, R.lampBlue, m, y0, z + 0.95, 0.4, 0.15, 0.25));
  }
}

// ---------- upper storeys ----------
/** Glazed upper wall over virtual rooms. */
function glazed(b: MeshBuilder, R: RMats, q: RBay, y0: number, y1: number, z: number, levels: number, x0 = q.x0, x1 = q.x1) {
  const h = (y1 - y0) / levels;
  for (let lv = 0; lv < levels; lv++) {
    const lo = y0 + lv * h;
    pane(b, b.near ? R.paneUp : R.paneUpFar, upRoom(q, lv), x0, x1, lo, lo + h, z);
    if (lv) bx(b, R.spandrel, x0, lo - 0.45, z - 0.1, x1, lo + 0.25, z + 0.15, 'klr');
  }
  if (b.near) hung(b, R, x0, x1, y0, y1, z, 1.6);
}

/** Projecting box clad in staggered tiles with recessed slots. */
function tiles(b: MeshBuilder, R: RMats, q: RBay) {
  const same = (o: RBay) => o.up === UP.box;
  const [x0, x1] = run(q, same), zb = FACE - 1;
  const L = nb(q, -1), Rr = nb(q, 1), endL = !L || !same(L), endR = !Rr || !same(Rr);
  const a = endL ? 0 : x0, c = endR ? q.w : x1;
  bx(b, R.reveal, a, LEDGE0, zb, c, LEDGE1, BOX_Z, 'tb' + (endL ? '' : 'l') + (endR ? '' : 'r') + 'k');
  wy(b, R.soffit, a, c, zb, BOX_Z, LEDGE0, -1);
  wy(b, R.reveal, a, c, zb, BOX_Z, BOX_TOP);
  bx(b, R.reveal, a, BOX_TOP - 0.5, zb, c, BOX_TOP, BOX_Z, 'tbk' + (endL ? '' : 'l') + (endR ? '' : 'r'));
  // cross beams under the box
  if (b.near) for (const f of [0.25, 0.75]) bx(b, R.reveal, q.w * f - 0.35, LEDGE0 - 0.7, FACE, q.w * f + 0.35, LEDGE0, BOX_Z - 0.6, 'kt');
  const y0 = LEDGE1, y1 = BOX_TOP - 0.5;
  if (!b.near) {
    wz(b, R.tilesFar, a, c, y0, y1, BOX_Z);
    if (endL) wx(b, R.tilesFar, zb, BOX_Z, y0, y1, a, -1);
    if (endR) wx(b, R.tilesFar, zb, BOX_Z, y0, y1, c);
    return;
  }
  wz(b, R.slot, a, c, y0, y1, BOX_Z - 0.35);
  const rows = Math.round((y1 - y0) / 1.25), th = (y1 - y0) / rows, tw = 2.4;
  const lay = (s0: number, s1: number, put: (u0: number, u1: number, v0: number, v1: number) => void) => {
    for (let j = 0; j < rows; j++) {
      const off = (j % 2) * tw / 2;
      for (let k = Math.floor((s0 - off) / tw); k * tw + off < s1; k++) {
        const u0 = Math.max(s0, k * tw + off), u1 = Math.min(s1, (k + 1) * tw + off - 0.4);
        if (u1 - u0 > 0.1) b.shade({ glow: 0.75 + 0.5 * (Math.abs(Math.sin(k * 12.99 + j * 78.2) * 43758.5) % 1) }, () => put(u0, u1, y0 + j * th + 0.02, y0 + (j + 1) * th - 0.02));
      }
    }
  };
  lay(q.t0 + a, q.t0 + c, (u0, u1, v0, v1) => bx(b, R.tiles, u0 - q.t0, v0, BOX_Z - 0.35, u1 - q.t0, v1, BOX_Z, 'k'));
  for (const [on, x, sg] of [[endL, a, -1], [endR, c, 1]] as [boolean, number, number][]) {
    if (!on) continue;
    wx(b, R.slot, zb, BOX_Z - 0.35, y0, y1, x - sg * 0.35, sg);
    lay(zb, BOX_Z, (u0, u1, v0, v1) => bx(b, R.tiles, Math.min(x, x - sg * 0.35), v0, u0, Math.max(x, x - sg * 0.35), v1, u1, sg < 0 ? 'r' : 'l'));
  }
  // grazing fittings along the foot
  for (let x = (Math.floor((q.t0 + a) / 4.8) + 0.5) * 4.8 - q.t0; x < c - 0.5; x += 4.8) if (x > a + 0.5) lamp(b, R.lampWhite, 1.5, () => cb(b, R.lampWhite, x, LEDGE1 - 0.05, BOX_Z + 0.12, 0.6, 0.08, 0.2));
}

function expoUp(b: MeshBuilder, R: RMats, q: RBay) {
  if (q.up === UP.box) return tiles(b, R, q);
  const [x0, x1] = run(q, (o) => o.up === UP.expo);
  bx(b, R.reveal, x0, LEDGE0, FACE - 0.2, x1, LEDGE1, LEDGE_Z, 'kblr');
  wy(b, R.soffit, x0, x1, FACE, LEDGE_Z, LEDGE0, -1);
  if (b.near) for (const f of [0.33, 0.67]) bx(b, R.reveal, q.w * f - 0.3, LEDGE0 - 0.6, FACE, q.w * f + 0.3, LEDGE0, LEDGE_Z - 0.3, 'kt');
  glazed(b, R, q, LEDGE1, q.top, EXPO_Z, 1, x0, x1);
  // inner columns carry the cross beams
  bx(b, R.reveal, q.w - 0.5, LEDGE1, EXPO_Z - 0.5, q.w + 0.5, q.top, EXPO_Z + 0.6, 'ktb');
}

/** Cladding with recessed openings [x0, x1, y0, y1] that span the full width. */
function banded(b: MeshBuilder, R: RMats, q: RBay, s: Surface, z: number, x0: number, x1: number, holes: [number, number][], teal = false, depth = 0.5) {
  let y = U0;
  holes.forEach(([lo, hi], i) => {
    bx(b, s, x0, y, z - depth, x1, lo, z, 'klr' + (i ? '' : 'b'));
    const spec = upRoom(q, i);
    const H = Math.max(4.5, hi - lo + 1);
    const glass = teal ? (b.near ? R.paneTeal : R.paneTealFar) : b.near ? R.paneUp : R.paneUpFar;
    pane(b, glass, spec, x0, x1, lo - 0.8, lo - 0.8 + H, z - depth, [x0, x1, lo, hi]);
    if (b.near) grid(b, R.tee, x0, x1, lo, hi, z - depth, 2.4, 1.4, 0.12);
    y = hi;
  });
  bx(b, s, x0, y, z - depth, x1, q.top, z, 'klrt');
}

function poster(b: MeshBuilder, R: RMats, i: number, cx: number, y0: number, w: number, z: number) {
  const h = w * 1.5;
  bx(b, R.mullionDark, cx - w / 2 - 0.15, y0 - 0.15, z - 0.2, cx + w / 2 + 0.15, y0 + h + 0.15, z + 0.35, 'k');
  picture(b, R.poster, posterRect(i), cx - w / 2, cx + w / 2, y0, y0 + h, z + 0.37);
}

const coursed = (q: RBay) => q.up === UP.course || q.up === UP.poster || q.up === UP.teal;

function upper(b: MeshBuilder, R: RMats, q: RBay) {
  const { x0, x1, gz: z, top } = q, h = top - U0;
  switch (q.up) {
    case UP.box: case UP.expo: return expoUp(b, R, q);
    case UP.art: return artUp(b, R, q);
    case UP.glass: glazed(b, R, q, U0, top, z, 2); return;
    case UP.corner:
      glazed(b, R, q, U0, top, z, 2);
      for (let k = 0; k <= 4; k++) { const y = U0 + (h * k) / 4; bx(b, R.pale, x0, Math.max(U0, y - 0.4), z, x1, Math.min(top, y + 0.4), z + 0.2, 'klr'); }
      return;
    case UP.bands: {
      const [a, c] = run(q, (o) => o.up === UP.bands);
      banded(b, R, q, R.pale, z, a, c, [[U0 + 1.4, U0 + 5.0], [U0 + 6.8, U0 + 10.4]]);
      return;
    }
    case UP.solid: {
      const [a, c] = run(q, (o) => o.up === UP.solid);
      wz(b, R.solid, a, c, U0, top, z + 0.4);
      if (b.near) {
        // shadow reveals and a lit slot beside each bay joint
        for (let y = U0 + 2.4; y < top - 1; y += 2.4) bx(b, R.solid, a, y, z + 0.4, c, y + 0.12, z + 0.5, 'klr');
        bx(b, R.dark, q.w - 0.5, U0 + 1, z + 0.4, q.w - 0.1, top - 1, z + 0.45, 'k');
      }
      return;
    }
    case UP.course: case UP.poster: case UP.teal: {
      const [a, c] = run(q, coursed);
      // Coursed panels between a low ribbon window and a dark clerestory, framed by inner columns.
      if (q.up === UP.course) banded(b, R, q, R.course, COURSE_Z, a, c, [[U0 + 1.0, U0 + 4.2], [top - 2.6, top - 0.6]]);
      else if (q.up === UP.teal) {
        // Teal ribbon window, two courses of pale panels and a grey spandrel under the clerestory.
        banded(b, R, q, R.course, COURSE_Z, a, c, [[U0 + 0.6, U0 + 5.0], [top - 3.4, top - 0.4]], true);
        wz(b, R.spandrel, a, c, U0 + 6.4, top - 3.4, COURSE_Z + 0.03);
      }
      else {
        banded(b, R, q, R.course, COURSE_Z, a, c, [[top - 2.6, top - 0.6]]);
        const set = ({ 2: [4, 2], 3: [0, 1], 4: [5, 3] } as Record<number, number[]>)[q.i] ?? [1, 5];
        set.forEach((k, i) => poster(b, R, k, x0 + ((x1 - x0) * (i + 0.5)) / 2, U0 + 1.4, 5.5, COURSE_Z));
      }
      bx(b, R.reveal, q.w - 0.55, G0, COURSE_Z - 0.6, q.w + 0.55, top, COURSE_Z + 0.9, 'ktb');
      return;
    }
  }
}

/** Theatre portal: a full-height glazed hall under an arched head. */
function portal(b: MeshBuilder, R: RMats, q: RBay) {
  const { x0, x1, gz: z, top } = q, cx = (x0 + x1) / 2, hw = (x1 - x0) / 2, spring = top - 4.2, rise = 4.0;
  const spec = { ...lowRoom(q, WF.stack), plate: 6, lev: q.ulev };
  if (b.near) {
    const m = new Room(b, R, spec, x0, x1, FLOOR, top - FLOOR, z, q.bk);
    furnish(m, 'atrium');
    for (const [x, pz] of potsOf(q)) m.pot(x, pz);
    wz(b, R.glassUp, x0, x1, FLOOR, top, z);
    grid(b, R.tee, x0, x1, 5.5, top, z, 2.1, 1.5, 0.25);
    doors(b, R, x0 + 0.3, x1 - 0.3, z);
    grid(b, R.mullion, x0, x1, 3.6, 4.4, z, 2.4, 9);
  } else pane(b, R.paneHallFar, spec, x0, x1, FLOOR, top, z);
  bx(b, R.dark, x0, 4.4, z - 0.1, x1, 5.5, z + 0.25, 'klr');
  // arched spandrels
  const zf = z + 3, n = b.pick(16, 8);
  const arc = (i: number): [number, number] => { const t = Math.PI * (i / n); return [cx + hw * Math.cos(t), spring + rise * Math.sin(t)]; };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = arc(i), [cx2, cy] = arc(i + 1);
    face(b, R.reveal, [ax, ay, zf], [cx2, cy, zf], [cx2, top, zf], [ax, top, zf], [0, 0, 1]);
    face(b, R.reveal, [ax, ay, zf], [cx2, cy, zf], [cx2, cy, z], [ax, ay, z], [cx - (ax + cx2) / 2, spring - (ay + cy) / 2 - 0.1, 0]);
  }
  for (const [x, s] of [[x0, 1], [x1, -1]]) {
    wx(b, R.reveal, z, zf, FLOOR, spring, x, s);
    bx(b, R.reveal, Math.min(x, x - s * 1.2), FLOOR, z, Math.max(x, x - s * 1.2), top, zf, 'ktb');
  }
  // entrance canopy
  bx(b, R.frame, x0 + 0.5, 5.5, zf - 3, x1 - 0.5, 5.9, -2, 'kb');
  wy(b, R.soffit, x0 + 0.5, x1 - 0.5, z, -2, 5.5, -1);
  if (b.near) for (let x = x0 + 1; x < x1 - 0.5; x += 1.8) b.cylinder(R.mullion, x, FLOOR, -0.8, 0.1, 0.9, 8);
}

function decks(b: MeshBuilder, R: RMats, q: RBay) {
  const n = 5, h = (q.top - FLOOR) / n, [x0, x1] = run(q, (o) => o.up === UP.decks);
  for (let k = 0; k < n; k++) {
    const y = FLOOR + k * h, lev = [0.9, 0.5, 1.0, 0.6, 0.4][(k + (q.i > 3 ? 2 : 0)) % 5];
    pane(b, R.paneDeck, { bay: q.k, plate: 0, warm: 0.3, lev, seed: k, style: WF.deck }, x0, x1, y, y + h, q.z - 3, [x0, x1, y + 0.8, y + h]);
    bx(b, R.concrete, x0, k ? y - 0.3 : FLOOR, q.z - 0.3, x1, y + 0.85, q.z + 0.1, 'lr' + (k ? '' : 'b'));
    wy(b, R.soffit, x0, x1, q.z - 3, q.z, y + h - 0.3, -1);
  }
  cb(b, R.concrete, q.w / 2, FLOOR, q.z - 0.5, 0.7, q.top - FLOOR, 0.7, 'ktb');
}

// ---------- frame ----------
/** Open grid of steel ribs; the clear glass between them is left out. */
function canopy(b: MeshBuilder, R: RMats, q: RBay) {
  const y = CAN_Y, zc = CAN_Z, z0 = q.gz;
  bx(b, R.lattice, 0, y - 0.08, zc - 0.2, q.w, y + 0.18, zc, 'lr');
  const r = b.pick(0.07, 0.12), seg = b.pick(6, 3);
  for (const [x, s] of [[0.5, 1], [q.w - 0.5, -1]]) {
    const top: P3 = [x, isExpo(q) ? 9.6 : 11.0, -0.9];
    b.strut(R.strut, top, [x + s * 4.4, y + 0.15, zc - 0.1], r, seg);
    if (b.near) {
      b.strut(R.strut, top, [x + s * 2.2, y + 0.15, zc - 0.1], r, seg);
      b.strut(R.strut, top, [x + s * 3.0, y + 0.15, zc - 3.4], r * 0.8, seg);
    }
  }
  if (!b.near) { wy(b, R.canopy, 0, q.w, z0, zc - 0.2, y + 0.05, -1); wy(b, R.rib, 0, q.w, z0, zc - 0.2, y + 0.15); return; }
  const n = Math.round(q.w / 1.6);
  for (let i = 0; i < n; i++) {
    const x = (q.w * i) / n, k = i % 4 === 0 ? 0.1 : 0.05;
    bx(b, R.lattice, x - k, y - 0.1, z0, x + k, y + 0.1, zc - 0.2, 'kf');
  }
  for (let z = zc - 1.2; z > z0 + 0.3; z -= 1.2) bx(b, R.lattice, 0, y - 0.05, z - 0.05, q.w, y + 0.1, z + 0.05, 'lr');
  for (const f of [0.25, 0.75]) lamp(b, R.lampWhite, 1.2, () => wy(b, R.lampWhite, q.w * f - 0.5, q.w * f + 0.5, z0 + 1.9, z0 + 2.05, y - 0.12, -1));
}

function pier(b: MeshBuilder, R: RMats, q: RBay, x: number, top: number, cross: boolean) {
  const w = PIER_W, c = 0.1, z0 = PIER_Z0, z1 = PIER_Z1;
  if (b.near) {
    b.extrude(R.frame, [[x - w + c, z0], [x + w - c, z0], [x + w, z0 + c], [x + w, z1 - c], [x + w - c, z1], [x - w + c, z1], [x - w, z1 - c], [x - w, z0 + c]], -1, top + 0.1, { top: false, smooth: 0 });
    bx(b, R.granite, x - w - 0.1, 0, z0 - 0.1, x + w + 0.1, 0.9, z1 + 0.1, 'b');
    lamp(b, R.lampWhite, 1.6, () => cb(b, R.lampWhite, x, 0.9, z1 + 0.05, 0.6, 0.04, 0.08));
    // shadow gap where the pier meets the beam
    bx(b, R.mullionDark, x - w - 0.01, top - 0.25, z0 - 0.01, x + w + 0.01, top - 0.17, z1 + 0.01, 'tb');
  } else bx(b, R.frame, x - w, -1, z0, x + w, top + 0.1, z1, 'tb');
  if (cross) bx(b, R.reveal, x - 0.5, top - 1.3, FACE - 3, x + 0.5, top, z0, 'kt');
}

const continuous = (p: RBay, q: RBay) => (isExpo(p) && isExpo(q)) || (p.up === UP.decks && q.up === UP.decks) || (p.up === q.up && (p.up === UP.art || p.up === UP.solid || p.up === UP.bands))
  || (coursed(p) && coursed(q));

/** Solid infill between neighbouring bays. */
function joint(b: MeshBuilder, R: RMats, p: RBay, q: RBay) {
  if (p.up === UP.corner && q.up === UP.corner) return corner(b, R, p, q);
  const top = q.top;
  const face_ = (o: RBay) => (coursed(o) ? COURSE_Z : o.up === UP.expo ? EXPO_Z : o.up === UP.box ? FACE : o.gz);
  const zf = Math.max(face_(p), face_(q)) + 0.5;
  const A = bayAt(p, p.x1, zf), B = bayAt(q, q.x0, zf), C = bayAt(q, q.x0 - 0.1, q.bk - 0.3), D = bayAt(p, p.x1 + 0.1, p.bk - 0.3);
  const mid: Vec2 = [(A[0] + B[0] + C[0] + D[0]) / 4, (A[1] + B[1] + C[1] + D[1]) / 4];
  const side = (u: Vec2, v: Vec2, s: Surface, y0: number, y1: number) => wallTo(b, s, u, v, y0, y1, [(u[0] + v[0]) / 2 - mid[0], 0, (u[1] + v[1]) / 2 - mid[1]]);
  const lowRun = (isExpo(p) && isExpo(q)) || (p.low === LOW.art && q.low === LOW.art) || (p.up === UP.decks && q.up === UP.decks);
  const upRun = continuous(p, q);
  const split = isExpo(p) && isExpo(q) ? LEDGE0 : G0;
  const deep = Math.min(p.gz, q.gz) - 0.4;
  const seg = (y0: number, y1: number, z: number, d2: number) => {
    const a = bayAt(p, p.x1, z), c = bayAt(q, q.x0, z), a2 = bayAt(p, p.x1 + 0.05, d2), c2 = bayAt(q, q.x0 - 0.05, d2);
    side(a, c, R.reveal, y0, y1); side(c, c2, R.reveal, y0, y1); side(a2, a, R.reveal, y0, y1);
    side(c2, C, R.reveal, y0, y1); side(D, a2, R.reveal, y0, y1);
  };
  if (!lowRun) seg(-1, split, Math.max(p.gz, q.gz) + 0.35, deep);
  if (!upRun) seg(split, top, zf, Math.min(face_(p), face_(q)) - 0.6);
}

function corner(b: MeshBuilder, R: RMats, p: RBay, q: RBay) {
  const z = p.z, A = bayAt(p, p.x1, z), B = bayAt(q, q.x0, z), top = q.top;
  const det = p.u[0] * q.u[1] - p.u[1] * q.u[0], s = ((B[0] - A[0]) * q.u[1] - (B[1] - A[1]) * q.u[0]) / det;
  const K: Vec2 = [A[0] + p.u[0] * s, A[1] + p.u[1] * s];
  for (const [u, v, o] of [[A, K, p], [K, B, q]] as [Vec2, Vec2, RBay][]) {
    const n = o.n, f: P3 = [n[0], 0, n[1]], L = Math.hypot(v[0] - u[0], v[1] - u[1]);
    const gl = (s2: Surface, y0: number, y1: number, spec: RoomSpec) => {
      const W = Math.max(L, 4), H = y1 - y0;
      b.shade({ glow: spec.lev, phase: tag(o.k, roomAux(spec.plate, 0, spec.warm, spec.seed)) }, () =>
        faceUV(b, s2, [up3(u, y0), up3(v, y0), up3(v, y1), up3(u, y1)], [[packU(0, W), packV(0, H)], [packU(L, W), packV(0, H)], [packU(L, W), packV(H, H)], [packU(0, W), packV(H, H)]], f));
    };
    gl(R.paneLowFar, FLOOR, G0, lowRoom(o));
    gl(R.paneUpFar, U0, (U0 + top) / 2, upRoom(o)); gl(R.paneUpFar, (U0 + top) / 2, top, upRoom(o, 1));
    const off = (w: Vec2, k: number): Vec2 => [w[0] + n[0] * k, w[1] + n[1] * k];
    b.shade({ phase: tag(o.k) }, () => {
      for (const [y0, y1] of [[G0, U0 + 0.4], ...[1, 2, 3].map((k) => [U0 + ((top - U0) * k) / 4 - 0.4, U0 + ((top - U0) * k) / 4 + 0.4]), [top - 0.4, top]])
        b.extrude(R.pale, [u, v, off(v, 0.2), off(u, 0.2)], y0, y1, { bottom: true, smooth: 0 });
    });
  }
}

function endWall(b: MeshBuilder, R: RMats, q: RBay, core: Vec2, end: boolean) {
  const x = end ? q.x1 : q.x0, e = end ? q.w : 0;
  const A = bayAt(q, x, q.gz + 0.35), B = bayAt(q, e, q.gz + 1.5), D = bayAt(q, x + (end ? 0.1 : -0.1), q.bk - 0.3);
  const ring = [A, B, core, D];
  const mid = ring.reduce((m, p) => [m[0] + p[0] / 4, m[1] + p[1] / 4], [0, 0]);
  b.shade({ phase: tag(q.k) }, () => ring.forEach((u, i) => {
    const v = ring[(i + 1) % 4];
    wallTo(b, R.reveal, u, v, -1, q.top, [(u[0] + v[0]) / 2 - mid[0], 0, (u[1] + v[1]) / 2 - mid[1]]);
  }));
}

export function rebuiltFrontage(b: MeshBuilder, M: Mats, H: Hall, idx: number) {
  const P = H.front, top = H.top, by = beamOf(H), list = RBAYS[idx], R = rmats(), F = frontMats();
  const core = coreRing(H, idx), all = P.samples();
  // Head beam, soffit and forecourt, cut per bay so each piece takes that bay's light.
  for (const q of list) {
    const ss = P.samples(q.t0, q.t1), sh = (q.i % 2) * 0.05;
    b.shade({ phase: tag(q.k) }, () => {
      bar(b, R.head, P, ss, -1.6, OUT, by, top, { bottom: R.soffit, top: M.beam, caps: false });
      patch(b, R.soffit, ss, [-11.5, -1.6], (t, o) => P.p(t, o, by), (t, o) => [t + sh, o], DOWN);
      patch(b, R.pave, ss, [-11, 1.65], (t, o) => P.p(t, o, FLOOR), (t, o) => [t + sh, o], UP3);
      if (b.near) bar(b, R.mullion, P, ss, OUT - 0.1, OUT + 0.08, by - 0.1, by + 0.06, { caps: false });
    });
  }
  patch(b, M.soffitDim, all, [-20, -11.5], (t, o) => P.p(t, o, by + 0.02), (t, o) => [t, o], DOWN);
  patch(b, F.lawn, all, [-20, -1.6], (t, o) => P.p(t, o, top - 0.4), (t, o) => [t, o], UP3);
  patch(b, M.beam, all, [17, top - 0.4], (t, y) => P.p(t, -20, y), (t, y) => [t, y], neg(P.n(P.len * 0.7)));
  patch(b, M.beam, all, [top - 0.4, top], (t, y) => P.p(t, -1.6, y), (t, y) => [t, y], neg(P.n(P.len * 0.7)));
  for (const [t, s, q] of [[0, -1, list[0]], [P.len, 1, list[list.length - 1]]] as [number, number, RBay][]) {
    const n = P.n(t);
    b.shade({ phase: tag(q.k) }, () => {
      face(b, R.head, P.p(t, -20, 17), P.p(t, -1.6, 17), P.p(t, -1.6, top - 0.4), P.p(t, -20, top - 0.4), [n[2] * s, 0, -n[0] * s]);
      face(b, R.head, P.p(t, -1.6, by), P.p(t, OUT, by), P.p(t, OUT, top), P.p(t, -1.6, top), [n[2] * s, 0, -n[0] * s]);
    });
  }
  patch(b, M.concrete, all, [-1, FLOOR], (t, y) => P.p(t, 1.65, y), (t, y) => [t, y], P.n(P.len * 0.7));
  endWall(b, R, list[0], core.ring[0], false);
  endWall(b, R, list[list.length - 1], core.ring[core.last], true);

  list.forEach((q, i) => {
    const prev = list[i - 1], next = list[i + 1];
    if (next) b.shade({ phase: tag(q.k) }, () => joint(b, R, q, next));
    b.at(q.o[0], 0, q.o[1], q.rot, () => b.shade({ phase: tag(q.k) }, () => {
      const under = q.up === UP.box && prev?.up === UP.box;
      pier(b, R, q, q.p0, under ? LEDGE0 : by, q.up !== UP.box && prev?.up !== UP.box);
      if (!next) pier(b, R, q, q.p1, by, true);
      const pl = planterOf(q);
      if (pl && b.near) {
        bx(b, R.concrete, pl[0], FLOOR, PLANTER_Z - 0.7, pl[1], PLANTER_Y, PLANTER_Z + 0.7, 'tb');
        wy(b, F.lawn, pl[0], pl[1], PLANTER_Z - 0.7, PLANTER_Z + 0.7, PLANTER_Y - 0.05);
      }
      if (q.up === UP.decks) return decks(b, R, q);
      if (q.up === UP.arch) return portal(b, R, q);
      upper(b, R, q);
      if (!isExpo(q) && q.up !== UP.art) {
        const zf = coursed(q) ? COURSE_Z + 0.2 : q.gz + 0.5;
        bx(b, R.reveal, q.x0 - 0.3, G0, q.gz - 0.3, q.x1 + 0.3, U0, zf, 'klr');
      }
      if (q.canopy) canopy(b, R, q);
      ground(b, R, q);
      if (b.near && q.i % 3 === 1 && q.up !== UP.corner) {
        b.cylinder(R.mullion, 1.6, FLOOR, -2.2, 0.28, 0.95, 12);
        b.cylinder(R.mullionDark, 1.6, FLOOR + 0.7, -2.2, 0.29, 0.12, 12, { top: false });
      }
    }));
  });
}
