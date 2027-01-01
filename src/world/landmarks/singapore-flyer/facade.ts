// Modelled near facades: recessed glazing with mullions and furnished rooms, louvres, piers and doors.
import type { MeshBuilder, Surf, Vec2 } from '../_kit/kit';
import { M } from './palette';
import { arcWall, blk, cube, face, moulding, pane, rail, rod, strip } from './shapes';
import { floorY, hash, ROOMS, soffitY, v3, type P2, type Path, type Room, type Run } from './site';

type Tint = [number, number, number];
const TINTS: Tint[] = [[0.75, 0.3, 0.25], [0.3, 0.5, 0.55], [0.85, 0.65, 0.3], [0.45, 0.55, 0.35], [0.5, 0.4, 0.6], [0.9, 0.85, 0.75]];
const tintOf = (i: number, k = 0) => TINTS[Math.floor(hash(i, k + 90) * TINTS.length)];
const up = (r: readonly Vec2[], y: number) => r.map((p) => v3(p, y));
const flatStrip = (b: MeshBuilder, s: Surf, o: readonly Vec2[], i: readonly Vec2[], y: number, down = false) =>
  down ? strip(b, s, up(i, y), up(o, y), false) : strip(b, s, up(o, y), up(i, y), false);
/** Run fn in a frame on the path: +X along it, +Z outward. */
export const onPath = (b: MeshBuilder, p: Path, s: number, off: number, y: number, fn: () => void) => { const q = p.at(s, off); b.at(q[0], y, q[1], p.yaw(s), fn); };

/** Vertical post on the facade. */
const post = (b: MeshBuilder, s: Surf, p: Path, at: number, y0: number, y1: number, w: number, o0: number, o1: number) =>
  onPath(b, p, at, 0, 0, () => cube(b, s, -w / 2, y0, o0, w / 2, y1, o1, 'tbk'));

export function nearRun(b: MeshBuilder, r: Run) {
  const y0 = floorY(r.t), ys = soffitY(r.t), P = r.path;
  // Pier where two treatments meet.
  onPath(b, P, 0, 0, 0, () => {
    cube(b, M.trim, -0.4, y0, -0.6, 0.4, ys, 0.35, 'tb');
    cube(b, M.plinth, -0.45, y0, -0.6, 0.45, y0 + 0.5, 0.4, 'bk');
  });
  if (r.kind === 'glass') { for (const room of ROOMS) if (room.run === r) glazed(b, room); return; }
  if (r.kind === 'louvre') { louvres(b, r); return; }
  // Clad wall standing proud of the glazing line, so the glass sits in a reveal.
  const proud = 0.2;
  arcWall(b, r.kind === 'wrap' ? M.wrap : M.wallNear, P.slice(0, P.len, proud), r.u, y0, ys, false, 2);
  rail(b, M.plinth, P.p, proud, proud + 0.08, y0, y0 + 0.4, false);
  const n = Math.max(1, Math.round(P.len / 9));
  if (r.kind === 'wrap') {
    const top = Math.min(5.2, (ys - y0) * 0.7);
    rail(b, M.frame, P.p, proud, proud + 0.08, y0 + top - 0.04, y0 + top + 0.06);
    return;
  }
  rail(b, M.trim, P.p, proud, proud + 0.12, ys - 0.35, ys - 0.2);
  for (let k = 0; k < n; k++) {
    const s = ((k + 0.5) / n) * P.len, h = hash(r.id * 13 + k, 2);
    if (k) post(b, M.trim, P, (k / n) * P.len, y0, ys, 0.5, proud, proud + 0.25);
    onPath(b, P, s, proud, y0, () => {
      if (r.t === 0 && h < 0.5) serviceDoor(b);
      else vent(b, 0, r.t ? 1.6 : 2.2, 2.2, 1.2);
      if (r.t === 0 && h > 0.6) vent(b, 0, 5.6, 3, 0.9);
    });
  }
}

function vent(b: MeshBuilder, x: number, y: number, w: number, h: number) {
  cube(b, M.frame, x - w / 2, y, 0, x + w / 2, y + h, 0.03, 'bk');
  for (const e of [-1, 1]) cube(b, M.trim, x + e * (w / 2) - 0.06, y - 0.06, 0, x + e * (w / 2) + 0.06, y + h + 0.06, 0.14, 'k');
  cube(b, M.trim, x - w / 2, y + h, 0, x + w / 2, y + h + 0.08, 0.14, 'klr');
  cube(b, M.trim, x - w / 2 - 0.1, y - 0.1, 0, x + w / 2 + 0.1, y, 0.2, 'k');
  const n = Math.round(h / 0.2);
  for (let i = 0; i < n; i++) {
    const yy = y + ((i + 0.5) / n) * h;
    face(b, M.blade, [[x - w / 2, yy - 0.07, 0.12], [x + w / 2, yy - 0.07, 0.12], [x + w / 2, yy + 0.07, 0.03], [x - w / 2, yy + 0.07, 0.03]], [0, 0.55, 0.83]);
  }
}

function serviceDoor(b: MeshBuilder) {
  cube(b, M.door, -0.9, 0, 0, 0.9, 2.3, 0.03, 'bk');
  for (const e of [-1, 1]) cube(b, M.trim, e * 0.98 - 0.08, 0, 0, e * 0.98 + 0.08, 2.45, 0.25, 'bk');
  cube(b, M.trim, -1.06, 2.3, 0, 1.06, 2.5, 0.25, 'k');
  cube(b, M.frame, -0.02, 0, 0.03, 0.02, 2.3, 0.05, 'bk');
  for (const e of [-1, 1]) cube(b, M.rail, e * 0.15 - 0.02, 0.95, 0.03, e * 0.15 + 0.02, 1.25, 0.1, 'k');
  cube(b, M.plinth, -1.3, 0, 0, 1.3, 0.16, 0.6, 'bk');
  cube(b, M.canopy, -1.4, 2.75, 0, 1.4, 2.87, 0.9, 'k');
  b.shade({ glow: 0.6 }, () => cube(b, M.lamp, -0.3, 2.7, 0.3, 0.3, 2.75, 0.5, 'tk'));
}

function louvres(b: MeshBuilder, r: Run) {
  const y0 = floorY(r.t), ys = soffitY(r.t), P = r.path;
  b.shade({ glow: 0.3 }, () => arcWall(b, M.edgeDark, P.slice(0, P.len, -0.3), r.u, y0, ys));
  // Returns at both ends of the recess.
  for (const [s, k] of [[0, 1], [P.len, -1]]) { const q = P.sample(s); pane(b, M.wall, P.at(s, 0.2), P.at(s, -0.3), y0, ys, [q.n[1] * k, -q.n[0] * k]); }
  flatStrip(b, M.plinth, P.slice(0, P.len, 0.2), P.slice(0, P.len, -0.3), y0 + 0.5);
  rail(b, M.plinth, P.p, 0, 0.2, y0, y0 + 0.5, false);
  const n = Math.round((ys - y0 - 0.6) / 0.36);
  for (let i = 0; i < n; i++) {
    const y = y0 + 0.6 + ((i + 0.5) / n) * (ys - y0 - 0.7);
    moulding(b, M.blade, P.p, [[0.05, y - 0.12], [-0.22, y + 0.12]]);
    moulding(b, M.blade, P.p, [[-0.22, y + 0.1], [0.05, y - 0.14]]);
  }
  const m = Math.max(1, Math.round(P.len / 3));
  for (let k = 1; k < m; k++) post(b, M.trim, P, (k / m) * P.len, y0 + 0.5, ys, 0.14, -0.3, 0.12);
}

function glazed(b: MeshBuilder, room: Room) {
  const { run: r, t, s0, s1, depth, height } = room, P = r.path;
  const y0 = floorY(t) + (t ? 0 : 0.1), ys = soffitY(t), yc = y0 + height;
  const W = s1 - s0, g = -0.25, sill = t ? 0.45 : 0.25;
  const front = P.slice(s0, s1, g), back = P.slice(s0, s1, g - depth), line = P.slice(s0, s1, 0);
  // Spandrel above the ceiling and a sill below.
  arcWall(b, M.wallNear, P.slice(s0, s1, 0.1), line.map((_, i) => r.u[0] + s0 + (W * i) / (line.length - 1)), yc + 0.1, ys);
  moulding(b, M.trim, line, [[g, yc - 0.05], [0.16, yc - 0.05], [0.16, yc + 0.12], [0.1, yc + 0.12]]);
  moulding(b, M.plinth, line, [[0.12, y0 - 0.1], [0.12, y0 + sill], [g, y0 + sill]]);
  // Glass and mullions.
  strip(b, M.clear, up(front, y0 + sill), up(front, yc), false, false);
  const bays = Math.max(2, Math.round(W / 1.7)), bw = W / bays;
  const doorAt = room.door ? Math.floor(bays / 2) - 1 : -9;
  for (let k = 1; k < bays; k++) post(b, M.frame, P, s0 + k * bw, y0 + sill, yc, k === doorAt + 1 ? 0.05 : 0.08, g - 0.04, g + 0.1);
  const transom = t ? 2.6 : 3.0;
  rail(b, M.frame, front, -0.03, 0.08, y0 + transom - 0.04, y0 + transom + 0.04);
  if (!t) { rail(b, M.frame, front, -0.03, 0.06, y0 + sill, y0 + sill + 0.12, false); rail(b, M.frame, front, -0.03, 0.08, y0 + 4.2, y0 + 4.28); }
  // Party wall pier.
  post(b, M.trim, P, s1, y0 - 0.1, ys, 0.45, g - 0.1, 0.25);
  if (room.door) onPath(b, P, s0 + (doorAt + 1) * bw, g, y0, () => {
    for (const e of [-1, 1]) {
      cube(b, M.framePale, e * 1.2 - 0.06, 0, -0.06, e * 1.2 + 0.06, transom, 0.14, 'tb');
      cube(b, M.rail, e * 0.14 - 0.02, 0.8, 0.1, e * 0.14 + 0.02, 1.6, 0.16, '');
      cube(b, M.framePale, 0, 0, -0.05, e * 1.2, 0.35, 0.12, 'b');
    }
    cube(b, M.framePale, -1.3, transom - 0.3, -0.1, 1.3, transom + 0.05, 0.2, '');
    cube(b, M.frame, -1.4, -0.02, 0, 1.4, 0.3, 0.7, 'bk');
    // Entrance canopy.
    cube(b, M.edgeDark, -1.9, transom + 0.25, 0, 1.9, transom + 0.42, 1.5, 'k');
    b.shade({ glow: 0.7 }, () => cube(b, M.lamp, -1.5, transom + 0.21, 1.1, 1.5, transom + 0.25, 1.25, 't'));
  });

  // Room shell.
  const tone = room.color === 0xe8ecff ? 1 : hash(room.id, 8) * 0.5;
  const wallTint = TINTS[room.id % TINTS.length].map((c) => 0.45 + 0.55 * c) as Tint;
  b.shade({ glow: room.light, phase: tone, ao: 0.6 }, () => {
    flatStrip(b, M.roomFloor, front, back, y0 + 0.02);
    flatStrip(b, M.roomCeil, front, back, yc, true);
    b.shade({ tint: wallTint }, () => strip(b, M.roomWall, up(back, y0), up(back, yc), false, false));
    for (const [s, k] of [[s0 + 0.05, 1], [s1 - 0.05, -1]]) { const q = P.sample(s); pane(b, M.roomWall, P.at(s, g), P.at(s, g - depth), y0, yc, [q.n[1] * k, -q.n[0] * k]); }
    furnish(b, room, y0, g);
  });
}

function furnish(b: MeshBuilder, room: Room, y0: number, g: number) {
  const { s0, s1, depth: D, height: Hc, id } = room, P = room.run.path, W = s1 - s0;
  const at = (f: number, d: number, fn: () => void) => onPath(b, P, s0 + f * W, g - d, y0, fn);
  const col = (k: number, fn: () => void) => b.shade({ tint: tintOf(id, k) }, fn);
  const lit = (k: number, fn: () => void) => b.shade({ glow: room.light > 0.2 ? room.light * k : 0 }, fn);
  const h = (k: number) => hash(id, k + 200);

  // Ceiling lights.
  const nl = Math.max(2, Math.round(W / 3.2));
  for (let i = 0; i < nl; i++) for (const d of [1.4, D - 1.6]) at((i + 0.5) / nl, d, () => lit(1, () => {
    if (room.use === 'office' || room.use === 'shop') cube(b, M.roomLamp, -0.6, Hc - 0.04, -0.15, 0.6, Hc, 0.15, 't');
    else { const py = Math.min(Hc - 0.6, 3.2); cube(b, M.roomDark, -0.01, py, -0.01, 0.01, Hc, 0.01, 'tb'); b.cylinder(M.roomLamp, 0, py - 0.25, 0, 0.22, 0.25, 8, { rTop: 0.08, top: false, bottom: true }); }
  }));
  // Skirting, a dado band and ceiling beams give the shell some structure.
  const backL = P.slice(s0, s1, g - D + 0.05);
  strip(b, M.roomWood, up(backL, y0), up(backL, y0 + 1.0), false, false);
  for (let i = 0; i <= nl; i++) at(Math.min(0.98, Math.max(0.02, i / nl)), D / 2, () => cube(b, M.roomWood, -0.1, Hc - 0.3, -D / 2 + 0.1, 0.1, Hc, D / 2 - 0.1, 't'));
  // A column midway in.
  if (h(1) > 0.4) at(0.5, D * 0.5, () => blk(b, M.roomProp, 0, 0, 0, 0.5, Hc, 0.5, 'tb'));

  const table = (f: number, d: number, k: number) => at(f, d, () => {
    blk(b, M.roomWood, 0, 0.72, 0, 0.9, 0.05, 0.9, '');
    blk(b, M.roomDark, 0, 0, 0, 0.08, 0.72, 0.08, 'tb');
    col(k, () => { for (const e of [-1, 1]) { blk(b, M.roomProp, e * 0.7, 0.42, 0, 0.42, 0.06, 0.42, ''); blk(b, M.roomProp, e * 0.9, 0.45, 0, 0.05, 0.45, 0.42); blk(b, M.roomDark, e * 0.7, 0, 0, 0.06, 0.42, 0.06, 'tb'); } });
  });
  const counter = (f: number, d: number, w: number) => at(f, d, () => {
    blk(b, M.roomWood, 0, 0, 0, w, 1.0, 0.7, 'bk');
    blk(b, M.roomProp, 0, 1.0, 0.03, w + 0.1, 0.06, 0.8, '');
    lit(0.5, () => cube(b, M.roomLamp, -w / 2 + 0.1, 0.08, 0.35, w / 2 - 0.1, 0.14, 0.37, 'k'));
  });
  const shelves = (f: number, w: number, k: number) => at(f, D - 0.3, () => {
    blk(b, M.roomWood, 0, 0, 0, w, 2.2, 0.4, 'bk');
    for (let j = 0; j < 4; j++) for (let i = 0; i < 3; i++) col(k + j * 3 + i, () => blk(b, M.roomProp, (i - 1) * w / 3.2, 0.3 + j * 0.48, 0.24, w / 4.5, 0.25 + 0.1 * h(k + j + i), 0.15, 'bk'));
  });
  const panel = (f: number, y: number, w: number, hh: number, k: number) => at(f, D - 0.12, () => {
    blk(b, M.roomDark, 0, y - 0.06, 0, w + 0.12, hh + 0.12, 0.08, 'k');
    lit(0.35, () => col(k, () => cube(b, M.roomLamp, -w / 2, y, 0.04, w / 2, y + hh, 0.06, 'k')));
  });
  const sofa = (f: number, d: number, k: number) => at(f, d, () => col(k, () => {
    blk(b, M.roomProp, 0, 0, 0, 2.2, 0.42, 0.85);
    blk(b, M.roomProp, 0, 0.42, -0.33, 2.2, 0.4, 0.2);
    for (const e of [-1, 1]) blk(b, M.roomProp, e * 1.02, 0.42, 0.05, 0.16, 0.2, 0.7);
    blk(b, M.roomWood, 0, 0, 1.0, 1.1, 0.4, 0.55);
  }));

  const n = Math.max(2, Math.floor(W / 3));
  if (room.use === 'cafe') {
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n; if (!(room.door && Math.abs(f - 0.5) < 0.2)) table(f, 1.3 + h(i) * 0.4, 1); }
    counter(0.5, D - 1.5, Math.min(5, W * 0.5));
    panel(0.38, 1.7, 1.4, 0.8, 2); panel(0.62, 1.7, 1.4, 0.8, 3);
    if (D > 6) table(0.2, D * 0.5, 1);
  } else if (room.use === 'shop') {
    for (let i = 0; i < n; i++) shelves((i + 0.5) / n, (W / n) * 0.75, i * 5);
    for (const f of [0.22, 0.78]) at(f, D * 0.45, () => {
      blk(b, M.roomProp, 0, 0, 0, 1.6, 0.8, 0.9);
      for (let i = 0; i < 4; i++) col(i + f * 10, () => blk(b, M.roomProp, -0.55 + i * 0.37, 0.8, (h(i + f) - 0.5) * 0.4, 0.28, 0.2 + 0.3 * h(i * 3 + f), 0.28));
    });
    at(0.12, 0.9, () => lit(0.4, () => col(7, () => blk(b, M.roomLamp, 0, 0.3, 0, 0.9, 1.8, 0.1))));
  } else if (room.use === 'lounge') {
    sofa(0.27, D * 0.55, 4); sofa(0.73, D * 0.6, 4);
    panel(0.5, 1.3, 2.4, 1.3, 5);
    at(0.1, D - 0.8, () => { blk(b, M.roomDark, 0, 0, 0, 0.5, 0.5, 0.5); b.shade({ tint: [0.25, 0.45, 0.2] }, () => b.ellipsoid(M.roomProp, [0, 1.1, 0], [0.4, 0.65, 0.4], 6, 4)); });
    at(0.9, 1.0, () => { blk(b, M.roomDark, 0, 0, 0, 0.05, 1.5, 0.05, 'tb'); lit(0.8, () => blk(b, M.roomLamp, 0, 1.5, 0, 0.4, 0.35, 0.4, '')); });
  } else {
    for (let i = 0; i < n; i++) for (const d of [1.5, D - 1.4]) at((i + 0.5) / n, d, () => {
      blk(b, M.roomProp, 0, 0.72, 0, 1.6, 0.05, 0.8, '');
      for (const e of [-1, 1]) blk(b, M.roomDark, e * 0.75, 0, 0, 0.05, 0.72, 0.7, 'tb');
      blk(b, M.roomDark, 0, 0.85, -0.2, 0.6, 0.38, 0.04);
      blk(b, M.roomDark, 0, 0.4, 0.7, 0.45, 0.5, 0.45);
    });
    shelves(0.5, 2.4, 9);
  }
  // Window dressing close to the glass.
  if (!room.t) for (const f of [0.1, 0.9]) at(f, 0.7, () => {
    if (room.use === 'shop' || room.use === 'lounge') {
      blk(b, M.roomProp, 0, 0, 0, 1.0, 0.6, 0.6);
      col(f * 20, () => { blk(b, M.roomProp, -0.2, 0.6, 0, 0.4, 0.5, 0.4); blk(b, M.roomDark, 0.25, 0.6, 0, 0.3, 0.8, 0.3); });
      lit(0.3, () => col(f * 30, () => cube(b, M.roomLamp, -0.6, 2.0, -0.03, 0.6, 2.8, 0.03, '')));
    } else {
      b.cylinder(M.roomDark, 0, 0, 0, 0.3, 0.6, 8);
      b.shade({ tint: [0.2, 0.4, 0.18] }, () => { for (let i = 0; i < 5; i++) { const a = i * 1.26; rod(b, M.roomProp, [0, 0.6, 0], [Math.cos(a) * 0.45, 1.3 + 0.4 * h(i), Math.sin(a) * 0.45], 0.16, 4, 0.02); } });
    }
  });
  if (room.use === 'cafe' && D > 6) { table(0.8, D * 0.5, 1); shelves(0.12, 1.8, 11); shelves(0.88, 1.8, 17); }
  if (room.use === 'lounge' && D > 6) { counter(0.5, D - 1.2, 3.5); shelves(0.85, 1.8, 12); }
  // Half-drawn blinds in some upper rooms.
  if (room.t && h(30) > 0.6) {
    const drop = 0.8 + h(31) * 1.2, bl = P.slice(s0, s1, g - 0.15);
    b.shade({ tint: 0.8 }, () => strip(b, M.roomProp, up(bl, y0 + Hc - drop), up(bl, y0 + Hc), false, false));
  }
}

/** Bench in the current frame, facing +Z. */
export function bench(b: MeshBuilder, len = 2) {
  for (let i = 0; i < 3; i++) blk(b, M.timber, 0, 0.42, -0.16 + i * 0.16, len, 0.05, 0.13, '');
  for (let i = 0; i < 2; i++) blk(b, M.timber, 0, 0.6 + i * 0.16, -0.26, len, 0.12, 0.04, '');
  for (const e of [-1, 1]) { blk(b, M.frame, e * (len / 2 - 0.25), 0, 0, 0.06, 0.42, 0.45); blk(b, M.frame, e * (len / 2 - 0.25), 0.42, -0.3, 0.06, 0.45, 0.05); }
}

export function bollard(b: MeshBuilder, p: P2, y: number, lit = true) {
  b.cylinder(M.frame, p[0], y, p[1], 0.09, 0.8, 8, { top: !lit });
  if (lit) { b.shade({ glow: 0.7 }, () => b.cylinder(M.lamp, p[0], y + 0.8, p[1], 0.08, 0.12, 8, { top: false })); b.cylinder(M.frame, p[0], y + 0.92, p[1], 0.1, 0.05, 8, { bottom: true }); }
}

export function lampPost(b: MeshBuilder, p: P2, y: number) {
  b.cylinder(M.frame, p[0], y, p[1], 0.16, 0.6, 8);
  rod(b, M.framePale, [p[0], y + 0.6, p[1]], [p[0], y + 5, p[1]], 0.08, 8, 0.06);
  b.cylinder(M.framePale, p[0], y + 5, p[1], 0.35, 0.08, 12, { bottom: true });
  b.shade({ glow: 1 }, () => b.cylinder(M.lamp, p[0], y + 4.7, p[1], 0.14, 0.3, 10, { rTop: 0.25, top: false, bottom: true }));
}
