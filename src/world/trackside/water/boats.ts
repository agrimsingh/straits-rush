// Small craft. Each is built with its bow along -z and its waterline at y = 0 of the frame.
import { Frame, P, UP, add, lerp, lerp3, mat, shade, smooth, type Geo, type Mat, type V3 } from '../geo';
import { M, afloat, face, hull, lamp, lit, paint, pick, ring, skin, type Level, type Look } from './parts';

export interface Craft { hl: number; hw: number; top: number; col: number }

interface Form { hl: number; hw: number; depth: number; keel: number; sheer: number; stern: number; full: number }

/** Hull surface: u from stern (0) to bow (1), v from keel (0) to gunwale (1). */
function form(f: Frame, o: Form) {
  const half = (u: number) => {
    const bow = Math.pow(Math.max(0, 1 - Math.pow(Math.max(0, (u - 0.45) / 0.55), 2.2)), 0.62);
    return o.hw * Math.max(0.02, bow) * lerp(o.stern, 1, smooth(0, 0.3, u));
  };
  const rise = (u: number) => o.sheer * Math.pow(Math.max(0, (u - 0.4) / 0.6), 2.5);
  const at = (u: number, v: number, s: number, grow = 0): V3 => {
    const y = lerp(-o.keel, o.depth, v) + rise(u) * (0.4 + 0.6 * v);
    const w = half(u) * lerp(o.full, 1, Math.sqrt(v)) + grow;
    // Raked stem.
    const z = lerp(o.hl, -o.hl, u) + (1 - v) * smooth(0.75, 1, u) * o.hl * 0.12;
    return f.p(s * w, y, z);
  };
  return { at, half, top: (u: number) => o.depth + rise(u), z: (u: number) => lerp(o.hl, -o.hl, u) };
}
type Hull = ReturnType<typeof form>;

function shell(g: Geo, f: Frame, H: Hull, rows: [number, number, Mat][], n: number, u0 = 0, u1 = 1, size = 5) {
  for (const s of [-1, 1]) for (const [v0, v1, m] of rows) {
    skin(g, n, 1, (u, v) => H.at(lerp(u0, u1, u), lerp(v0, v1, v), s), m, f.d(s, 0, 0), [size * (u1 - u0), (v1 - v0) * 1.2], (_u, v) => 0.8 + 0.2 * lerp(v0, v1, v));
  }
}
function transom(g: Geo, f: Frame, H: Hull, rows: [number, number, Mat][]) {
  for (const [v0, v1, m] of rows) face(g, H.at(0, v0, -1), H.at(0, v0, 1), H.at(0, v1, 1), H.at(0, v1, -1), f.d(0, 0, 1), m, 0.8);
}
function deck(g: Geo, H: Hull, v: number, m: Mat, n: number, u0 = 0, u1 = 1) {
  skin(g, n, 1, (u, w) => lerp3(H.at(lerp(u0, u1, u), v, -1), H.at(lerp(u0, u1, u), v, 1), w), m, UP, [5, 2], () => 0.8);
}
const along = (H: Hull, v: number, s: number, n: number, grow = 0) => Array.from({ length: n + 1 }, (_, i) => H.at(i / n, v, s, grow));

/** Seated figure facing -z. */
function crew(g: Geo, f: Frame, vest: Mat, hat: Mat, l: Level) {
  g.tube(f.p(0, 0.35, 0), f.p(0, 0.95, -0.05), 0.17, 0.2, vest, pick(l, 4, 6, 8), true);
  g.blob(f.p(0, 1.12, -0.06), 0.13, 0.14, 0.14, hat, pick(l, 4, 6, 8), pick(l, 2, 3, 4));
  if (l) for (const s of [-1, 1]) {
    g.beam(f, [s * 0.2, 0.9, -0.05], [s * 0.16, 0.65, -0.4], 0.055, vest, 4);
    g.beam(f, [s * 0.1, 0.4, 0], [s * 0.12, 0.42, -0.42], 0.075, M.dark, 4);
  }
}

/** Singapore River bumboat: dark hull, yellow band under a red line, green bow with painted eyes, open timber cabin. */
function bumboat(g: Geo, f: Frame, hl: number, l: Level): Craft {
  const hw = hl * 0.34, k = Math.min(1.15, Math.max(0.8, hw / 1.15)), n = pick(l, 5, 8, 12);
  const H = form(f, { hl, hw, depth: 0.72 * k, keel: 0.3, sheer: 0.25, stern: 0.72, full: 0.78 });
  const body = hull(0x2a2622), green = hull(0x2f5a44), yellow = paint(0xd0a02a), red = paint(0xa8322a), wood = mat(0x5a3626, { pat: P.wood, rough: 0.6 });
  const main: [number, number, Mat][] = [[0, 0.58, body], [0.58, 0.84, yellow], [0.84, 0.94, red], [0.94, 1, body]];
  const fore: [number, number, Mat][] = [[0, 0.8, green], [0.8, 0.92, red], [0.92, 1, body]];
  afloat(g, f.o[1], () => {
    shell(g, f, H, main, Math.ceil(n * 0.7), 0, 0.7, hl * 2); shell(g, f, H, fore, Math.ceil(n * 0.4), 0.7, 1, hl * 2);
    transom(g, f, H, main);
  });
  deck(g, H, 0.9, M.timber, n);
  // White chevron between the bow panel and the band, and the eyes.
  for (const s of [-1, 1]) {
    face(g, H.at(0.7, 0.3, s, 0.02), H.at(0.715, 0.3, s, 0.02), H.at(0.715, 0.94, s, 0.02), H.at(0.7, 0.94, s, 0.02), f.d(s, 0, 0), M.white);
    const c = H.at(0.84, 0.6, s), nn = f.d(s, 0, -0.55);
    g.tube(add(c, nn, -0.08), add(c, nn, 0.05), 0.14 * k, 0.14 * k, M.white, pick(l, 6, 8, 10), true);
    g.tube(add(c, nn, 0.05), add(c, nn, 0.07), 0.065 * k, 0.065 * k, M.dark, 6, true);
    g.sweepTube(along(H, 1, s, n), 0.045, wood, 3);
    if (l) for (const u of l === 2 ? [0.15, 0.35, 0.55] : [0.2, 0.5]) ring(g, new Frame(H.at(u, 0.55, s, 0.07), f.z, f.y, f.x), 0.17, 0.07, M.rubber, pick(l, 6, 7, 10));
  }
  if (l) ring(g, f.child(0, H.top(1) - 0.3, -hl - 0.02, Math.PI / 2), 0.18, 0.08, M.rubber, 8);
  // Cabin.
  const z0 = H.z(0.68), z1 = H.z(0.1), zc = (z0 + z1) / 2, L = z1 - z0, cw = hw * 0.78, y0 = 0.63 * k, y1 = 1.95 * k;
  const bays = Math.max(2, Math.round(L / 1.1));
  for (let i = 0; i <= bays; i++) for (const s of [-1, 1]) g.box(f, s * cw, (y0 + y1) / 2, lerp(z0, z1, i / bays), 0.07, y1 - y0, 0.07, wood);
  for (const s of [-1, 1]) {
    g.box(f, s * cw, y0 + 0.2, zc, 0.05, 0.4, L, wood);
    g.box(f, s * (cw + 0.02), y0 + 0.43, zc, 0.1, 0.05, L, shade(wood, 1.4));
    // Rolled canvas blinds under the eaves.
    g.tube(f.p(s * cw, y1 - 0.14, z0), f.p(s * cw, y1 - 0.14, z1), 0.07, 0.07, mat(0xc0702a, { pat: P.cloth, rough: 0.9 }), 5);
    if (l) ring(g, f.child(s * (cw + 0.08), y0 + 0.68, z0 + 0.4, Math.PI / 2), 0.16, 0.05, M.orange, 8, l === 2 ? M.white : undefined);
  }
  for (let i = 0; i < bays; i++) {
    const z = lerp(z0, z1, (i + 0.6) / bays);
    g.box(f, 0, y0 + 0.35, z, cw * 1.8, 0.06, 0.32, M.timber, true);
    g.box(f, 0, y0 + 0.6, z + 0.16, cw * 1.8, 0.4, 0.05, wood);
  }
  if (l) crew(g, f.child(0, y0, z0 + 0.35), paint(0x8a8f96), M.dark, 0);
  // Shallow arched roof with an overhang.
  const roof = paint(0x8d8474, 0.7), rw = cw + 0.16;
  skin(g, pick(l, 3, 4, 6), 1, (u, v) => f.p(lerp(-rw, rw, u), y1 + 0.14 * Math.sin(u * Math.PI), lerp(z0 - 0.25, z1 + 0.25, v)), roof, 'two', [2, L]);
  for (const s of [-1, 1]) g.box(f, s * rw, y1 - 0.03, zc, 0.05, 0.12, L + 0.5, wood, true);
  for (const z of [z0 - 0.25, z1 + 0.25]) g.box(f, 0, y1 + 0.02, z, rw * 2, 0.14, 0.05, wood, true);
  g.box(f, 0, y1 + 0.02, zc, 0.14, 0.06, L * 0.7, lit(0xffc880, 2.5), true);
  return { hl, hw, top: y1 + 0.14, col: 0x8a6a30 };
}

/** Rigid inflatable rescue tender: orange collar with a black rubbing strake, console, crew and a mast arch. */
function rib(g: Geo, f: Frame, hl: number, l: Level): Craft {
  const hw = hl * 0.38, n = pick(l, 6, 10, 14), R = hw * 0.24;
  const orange = hull(0xd85a1c), collar = paint(0xd85a1c, 0.6), grey = paint(0x55585a, 0.8);
  const H = form(f, { hl: hl * 0.96, hw: hw - R * 0.8, depth: 0.5, keel: 0.3, sheer: 0.3, stern: 0.95, full: 0.45 });
  const rows: [number, number, Mat][] = [[0, 1, orange]];
  afloat(g, f.o[1], () => { shell(g, f, H, rows, n); transom(g, f, H, rows); });
  deck(g, H, 0.7, grey, n);
  const loop = (dy: number, grow: number) => [...along(H, 1, -1, n, grow), ...along(H, 1, 1, n, grow).reverse().slice(1)].map((p) => add(p, UP, dy));
  g.sweepTube(loop(0, 0.02), R, collar, pick(l, 5, 7, 10));
  if (l) g.sweepTube(loop(0.02, R + 0.0), R * 0.2, M.rubber, 4);
  if (l === 2) g.sweepTube(loop(R * 0.92, 0.05), 0.02, M.rope, 3);
  for (const s of [-1, 1]) { const e = H.at(0, 1, s, 0.02); g.tube(e, add(e, f.z, 0.4), R, R * 0.4, collar, pick(l, 5, 7, 10), true); }
  // Console with a screen.
  const y0 = 0.3, zc = -hl * 0.15;
  g.box(f, 0, y0 + 0.45, zc, 0.7, 0.9, 0.6, collar); g.box(f, 0, y0 + 0.75, zc + 0.31, 0.5, 0.25, 0.04, M.dark); g.box(f, 0, y0 + 0.5, zc, 0.72, 0.08, 0.62, M.white);
  face(g, f.p(-0.33, y0 + 0.9, zc - 0.3), f.p(0.33, y0 + 0.9, zc - 0.3), f.p(0.28, y0 + 1.25, zc - 0.05), f.p(-0.28, y0 + 1.25, zc - 0.05), f.d(0, 0.5, -1), M.glass);
  face(g, f.p(-0.33, y0 + 0.9, zc - 0.3), f.p(0.33, y0 + 0.9, zc - 0.3), f.p(0.28, y0 + 1.25, zc - 0.05), f.p(-0.28, y0 + 1.25, zc - 0.05), f.d(0, -0.5, 1), M.glass);
  g.box(f, 0, y0 + 0.3, zc + 0.95, 0.5, 0.6, 0.7, grey);
  crew(g, f.child(0, y0 + 0.25, zc + 0.85), paint(0xd8a020), M.white, l);
  // Engine housing and outboard.
  const ze = hl * 0.62;
  g.box(f, 0, y0 + 0.3, ze, hw * 1.0, 0.6, 0.9, collar); g.box(f, 0, y0 + 0.35, ze, hw * 1.0 + 0.02, 0.08, 0.92, M.white);
  g.box(f, 0, y0 + 0.62, ze, hw * 0.8, 0.06, 0.7, M.dark);
  g.box(f, 0, 0.62, hl + 0.15, 0.4, 0.4, 0.55, M.dark, true); g.box(f, 0, 0.85, hl + 0.17, 0.32, 0.08, 0.45, M.dark);
  g.box(f, 0, 0.15, hl + 0.25, 0.16, 0.7, 0.3, M.dark);
  // Arch carrying the lights.
  const top = 2.35, aw = hw * 0.5;
  for (const s of [-1, 1]) {
    g.beam(f, [s * aw, y0 + 0.6, ze - 0.35], [s * aw * 0.6, top, ze], 0.04, M.steel, 4);
    g.beam(f, [s * aw, y0 + 0.6, ze + 0.35], [s * aw * 0.6, top, ze], 0.04, M.steel, 4);
    g.box(f, s * (aw * 0.6 + 0.08), top - 0.1, ze, 0.1, 0.12, 0.14, lamp(s < 0 ? 0xe03020 : 0x20c060, 2));
  }
  g.beam(f, [-aw * 0.6, top, ze], [aw * 0.6, top, ze], 0.04, M.steel, 4);
  g.beam(f, [-aw * 0.8, 1.6, ze], [aw * 0.8, 1.6, ze], 0.03, M.steel, 3);
  if (l) g.beam(f, [aw * 0.5, top, ze], [aw * 0.55, top + 0.9, ze + 0.1], 0.015, M.white, 3);
  return { hl, hw, top, col: 0xd85a1c };
}

/** River cruise launch: red hull, white railings and a flat white canopy. */
function launch(g: Geo, f: Frame, hl: number, l: Level): Craft {
  const hw = hl * 0.36, n = pick(l, 5, 8, 12);
  const H = form(f, { hl, hw, depth: 0.7, keel: 0.3, sheer: 0.15, stern: 0.85, full: 0.85 });
  const rows: [number, number, Mat][] = [[0, 0.85, hull(0x8e2a26)], [0.85, 1, M.white]];
  afloat(g, f.o[1], () => { shell(g, f, H, rows, n); transom(g, f, H, rows); });
  deck(g, H, 0.95, paint(0x8a4a40, 0.8), n);
  for (const s of [-1, 1]) {
    g.sweepTube(along(H, 1, s, n, -0.05).map((p) => add(p, UP, 0.75)), 0.035, M.white, 3);
    g.sweepTube(along(H, 1, s, n, -0.05).map((p) => add(p, UP, 0.4)), 0.025, M.white, 3);
    for (let i = 0; i < n; i += l ? 1 : 2) { const p = H.at(i / n, 1, s, -0.05); g.tube(p, add(p, UP, 0.75), 0.03, 0.03, M.white, 3); }
    // Strip of light under the sheer.
    g.sweepTube(along(H, 0.8, s, n, 0.02).slice(0, n), 0.03, lit(0xffd9a0, 1.6), 3);
  }
  const z0 = -hl * 0.5, z1 = hl * 0.7, cw = hw * 0.75, y1 = 2.6;
  for (const z of [z0 + 0.2, (z0 + z1) / 2, z1 - 0.2]) for (const s of [-1, 1]) g.beam(f, [s * cw, 0.65, z], [s * cw, y1, z], 0.05, M.white, 4);
  g.box(f, 0, y1 + 0.06, (z0 + z1) / 2, cw * 2 + 0.5, 0.14, z1 - z0 + 0.3, M.white, true);
  for (const s of [-1, 1]) g.box(f, s * (cw + 0.26), y1 + 0.04, (z0 + z1) / 2, 0.04, 0.05, z1 - z0, lit(0xffc880, 2), true);
  g.box(f, 0, y1 - 0.04, (z0 + z1) / 2, 0.2, 0.06, (z1 - z0) * 0.8, lit(0xffc880, 2.5), true);
  for (let z = z0 + 1; z < z1 - 0.3; z += 0.9) g.box(f, 0, 1.05, z, cw * 1.7, 0.5, 0.35, paint(0x6a2a28));
  g.box(f, 0, 1.15, z0 + 0.3, 0.8, 1, 0.5, M.white);
  return { hl, hw, top: y1 + 0.13, col: 0x8e2a26 };
}

export function craft(g: Geo, f: Frame, look: Look, hl: number, l: Level): Craft {
  return look === 'river' ? bumboat(g, f, hl, l) : look === 'bay' ? rib(g, f, hl, l) : launch(g, f, hl, l);
}
