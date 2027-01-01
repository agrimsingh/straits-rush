// Bayfront Plaza: Floral Fantasy greenhouse, ticketing hub and cafe under one curving canopy.
import type { HeroModule } from '../../api';
import { bbox, distToRing, pointInPoly } from '../../../core/geom';
import { ALL, at, beam, benchModule, BOX, bush, C, cafeModule, circle, column, disc, downlight, E, facing, farGlass, flat, frameOn, frontage, glaze, hash, hedgeRun, I, lathe, LOCAL, M, Path, petal, plate, potModule, ringPath, room, rosette, S, shade, smooth, strand, sub, tiledCap, tube, turned } from './kit';
import type { HeroFrame, HeroMesh, HeroSurface, Lod, Vec2, Vec3 } from './kit';

const WK = 0.12, SOF = 5.4, TOP = 6.2, GH = 6.0;

const slats = ['#4a3a34', '#52413a', '#43342e'].map((c) => S('timber', c, { wear: 0.05, ao: 1.8, detail: 0.6, indoor: 0.25 }));
const slatFar = S('timber', '#40302a', { ao: 1.6 });
const slatBack = C('#2c221e', { rough: 0.9, indoor: 0.2 });
const pink = S('paint', '#e0508c', { glow: 1.6, glowColor: '#ff70b0', rough: 0.4, indoor: 0.5 });
const red = S('paint', '#d42a3a', { glow: 1.6, glowColor: '#ff4040', rough: 0.4, indoor: 0.5 });
const purple = S('fabric', '#4a3a66', { wear: 0 });
const roofFar = S('roof', '#6c6d6a', { wear: 0.3 });
const white = C('#e8e8e4', { ao: 1.5 });
const turf = S('foliage', '#6f9c4c', { scale: 0.3, ao: 1.6, detail: 0.4, indoor: 0.35 });
const blooms = ['#e48aae', '#f0d4dc', '#8a5ab8', '#e8a070', '#b8507e'].map((c) => S('foliage', c, { ao: 2, wear: 0, scale: 0.3, detail: 0.6, indoor: 0.3, glow: 0.3, glowColor: '#ffd8e8' }));

// Shared corners.
const A: Vec2 = [912, 152], B: Vec2 = [916, 160], Cc: Vec2 = [916, 164.5], D: Vec2 = [911.5, 137], N0: Vec2 = [903.5, 127];
const T0: Vec2 = [925.5, 141], T1: Vec2 = [933, 147.5], WEND: Vec2 = [926.5, 137.5];
/** North edge of the canopy, kept clear of the neighbouring covered linkway. */
const NORTH: Vec2[] = [[899, 110], [915.7, 116.7], [913.8, 121.3]];

const GREEN: Vec2[] = [Cc, [911, 166.3], [907.8, 170], [907, 175.5], [908.3, 180], [910.8, 184], [909.5, 187], [904.5, 191], [898.5, 193], [892, 192], [887.5, 188.5], [887, 180], [884.5, 173], [884.5, 164.5], [887.5, 157.5], [891.5, 153.2], [896, 152]];
const EDGE: Vec2[] = [[935.3, 129.8], [940.7, 146.9], [944.1, 152.4], [948.8, 155.3], [962, 158.1], [965.6, 161.6], [967.6, 169.4], [967.4, 177], [964, 184.8], [959, 190.7], [953.1, 193.6], [945.4, 195.3], [937.7, 194.5], [934.6, 192.5], [933.6, 189.5], [933.3, 186.3], [930.3, 186.6], [927.5, 186.7], [924.1, 185.9], [922.2, 183.5], [922.1, 180.2], [922.7, 175.7], [921.6, 172.5], [919, 168.5]];
const WALL: Vec2[] = [WEND, [923.5, 136.2], [920, 135.2], [916.5, 134.6], [913.8, 134.8], [912.2, 135.8], D, [911.4, 144], A];
const PERG: Vec2[] = [N0, [902.5, 133.5], [900.5, 139.5], [896.5, 144], [893, 148.5], [893, 152]];
const K0: Vec2 = [936.5, 152.5], K1: Vec2 = [924.5, 181];
const CAFE: Vec2[] = [K0, [939, 153.8], [942, 156.5], [947.5, 159.2], [959, 161.2], [962.8, 164.6], [964.6, 170], [964.4, 176.5], [961.5, 183], [957, 188], [952, 190.8], [945.5, 192.2], [939, 191.3], [936.6, 188.5], [936.6, 183], [933, 182], [930, 183.8], [926.5, 183.3], K1];
const SOUTH: Vec2[] = [K1, [925.6, 175.5], [924.3, 171], [921, 167.5], Cc];

/** Intervals along a line that lie inside a ring. */
function spans(ring: Vec2[], o: Vec2, dir: Vec2): [Vec2, Vec2][] {
  const ts: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const da = (a[0] - o[0]) * -dir[1] + (a[1] - o[1]) * dir[0], db = (b[0] - o[0]) * -dir[1] + (b[1] - o[1]) * dir[0];
    if ((da > 0) === (db > 0)) continue;
    const k = da / (da - db), x = a[0] + (b[0] - a[0]) * k - o[0], z = a[1] + (b[1] - a[1]) * k - o[1];
    ts.push(x * dir[0] + z * dir[1]);
  }
  ts.sort((p, q) => p - q);
  const out: [Vec2, Vec2][] = [];
  for (let i = 0; i + 1 < ts.length; i += 2) if (ts[i + 1] - ts[i] > 0.3) out.push([[o[0] + dir[0] * ts[i], o[1] + dir[1] * ts[i]], [o[0] + dir[0] * ts[i + 1], o[1] + dir[1] * ts[i + 1]]]);
  return out;
}
function grid(ring: Vec2[], pitch: number, along: 'x' | 'z', fn: (a: Vec2, b: Vec2, i: number) => void) {
  const [x0, z0, x1, z1] = bbox(ring), lo = along === 'x' ? z0 : x0, hi = along === 'x' ? z1 : x1;
  let i = 0;
  for (let c = Math.ceil(lo / pitch) * pitch; c < hi; c += pitch, i++) for (const [a, b] of spans(ring, along === 'x' ? [0, c] : [c, 0], along === 'x' ? [1, 0] : [0, 1])) fn(a, b, i);
}
/** Straight frame centred on s that stands clear of a curved wall. */
function mount(p: Path, s: number, w: number): HeroFrame {
  const f = p.frame(s - w / 2, s + w / 2);
  let out = 0;
  for (let i = 0; i <= 20; i++) { const q = p.pt(s - w / 2 + (w * i) / 20); out = Math.max(out, (q[0] - f.o[0]) * f.n[0] + (q[1] - f.o[1]) * f.n[1]); }
  return sub(f, 0, out + 0.1);
}
const v3 = (p: Vec2, h: number): Vec3 => [p[0], h, p[1]];

/** Staggered vertical timber slats over a dark backing. */
function slatWall(m: HeroMesh, lod: Lod, path: Path, h0: number, h1: number, pitch = 0.16, seed = 1) {
  if (lod > 0) { m.use(slatFar); path.wall(m, h0, h1, -0.1); return; }
  m.use(slatBack); path.wall(m, h0, h1, -0.06);
  const n = Math.floor(path.len / pitch), cuts = pitch < 0.2 ? 3 : 1;
  for (let i = 0; i < n; i++) {
    const f = path.frameAt((i + 0.5) * pitch), w = pitch * 0.44;
    m.use(slats[Math.floor(hash(i, seed, 4) * 3)]);
    let y = h0 + 0.12;
    for (let k = 0; k <= cuts; k++) {
      const top = k === cuts ? h1 : h0 + ((h1 - h0) * (k + 0.15 + hash(i, seed, 10 + k) * 0.7)) / cuts;
      m.box(f, -w, y, -0.06, w, top, hash(i, seed, 20 + k) * 0.05, 5);
      y = top + 0.04 + hash(i, seed, 30 + k) * 0.16;
    }
  }
}

/** Curved glazing along a path. */
function curvedGlass(m: HeroMesh, lod: Lod, path: Path, h0: number, h1: number, o: { rows: number[]; frame: HeroSurface; glass?: HeroSurface; far: Parameters<typeof farGlass>[7]; w?: number }) {
  for (let i = 0; i < path.nodes.length - 1; i++) {
    const f = frameOn(path.nodes[i].p, path.nodes[i + 1].p);
    if (lod > 0) { farGlass(m, f, 0, h0, f.len, h1, -0.3, { ...o.far, seed: (o.far.seed ?? 0) + (i >> 1) }); continue; }
    m.use(o.glass ?? M.glass); m.rect(f, 0, h0, f.len, h1, 0);
    m.use(o.frame);
    const w = (o.w ?? 0.07) / 2;
    m.box(f, -w, h0, -0.08, w, h1, 0.06, 7);
    for (const r of o.rows) m.box(f, 0, r - w, -0.06, f.len, r + w, 0.05, 51);
    m.box(f, 0, h0, -0.08, f.len, h0 + 0.12, 0.06, 19);
    m.box(f, 0, h1 - 0.15, -0.08, f.len, h1, 0.06, 35);
  }
}

function floralLogo(m: HeroMesh, lod: Lod, f: HeroFrame, c: number, y: number, k: number, d: number) {
  const n = lod ? 8 : 14, th = lod ? 0 : 0.06;
  m.use(pink);
  for (let i = 0; i < n; i++) plate(m, f, petal(c, y, (i / n) * 6.2832, 0.3 * k, 0.95 * k, (lod ? 0.22 : 0.15) * k), d, d + th);
  plate(m, f, circle(c, y, 0.3 * k, lod ? 6 : 12), d, d + th);
  if (!lod) {
    for (let i = 0; i < 5; i++) plate(m, f, petal(c + 0.75 * k, y - 0.75 * k, 0.2 + i * 0.6, 0.05 * k, 0.5 * k, 0.09 * k), d, d + th);
    plate(m, f, [[c + 0.7 * k, y - 1.15 * k], [c + 0.8 * k, y - 1.15 * k], [c + 0.8 * k, y - 0.7 * k], [c + 0.7 * k, y - 0.7 * k]], d, d + th);
  }
  m.sign(f, c + 1.0 * k, y - 0.02 * k, c + 2.7 * k, y + 0.62 * k, d + th + 0.02, { text: 'Floral', color: '#f6f2f0', glow: 1.1, font: 'serif', weight: 700 });
  m.sign(f, c + 1.3 * k, y - 0.72 * k, c + 3.3 * k, y - 0.08 * k, d + th + 0.02, { text: 'Fantasy', color: '#f6f2f0', glow: 1.1, font: 'serif', weight: 700 });
}

function gardensLogo(m: HeroMesh, lod: Lod, f: HeroFrame, c: number, y: number, d: number, k = 1) {
  m.use(red);
  const th = lod ? 0 : 0.06;
  for (const [a, l, w] of [[1.35, 0.85, 0.13], [0.55, 0.7, 0.12], [-0.9, 0.6, 0.1], [-2.5, 1.0, 0.17], [2.6, 0.45, 0.1]]) plate(m, f, petal(c, y, a, 0, l * k, w * k), d, d + th);
  m.sign(f, c + 0.8 * k, y - 0.1 * k, c + 3.6 * k, y + 0.6 * k, d + th + 0.02, { text: 'Gardens', color: '#f2f0ea', glow: 1.1, weight: 600 });
  m.sign(f, c + 1.2 * k, y - 0.8 * k, c + 4.4 * k, y - 0.1 * k, d + th + 0.02, { text: 'by the Bay', color: '#f2f0ea', glow: 1.1, weight: 600 });
}

function waySign(m: HeroMesh, f: HeroFrame, text: string, w = 2.6, y = 3.2, hang = true) {
  m.use(C('#2e2838')); m.box(f, -w / 2, y, -0.04, w / 2, y + 0.55, 0.04, ALL);
  m.sign(f, -w / 2 + 0.15, y + 0.12, w / 2 - 0.15, y + 0.43, 0.06, { text, color: '#f0f0f0', glow: 0.9 });
  const r = sub(f, 0, 0, Math.PI);
  m.sign(r, -w / 2 + 0.15, y + 0.12, w / 2 - 0.15, y + 0.43, 0.06, { text, color: '#f0f0f0', glow: 0.9 });
  if (hang) { m.use(M.dark); for (const s of [-w / 3, w / 3]) m.box(f, s - 0.015, y + 0.55, -0.015, s + 0.015, SOF, 0.015, 15); }
}

export function buildFloral(m: HeroMesh, lod: Lod) {
  const near = lod === 0, st = [1.6, 4, 8][lod];
  const edge = smooth(EDGE, st * 1.5);
  const wallPts = smooth(WALL, st);
  const wallBack = wallPts.slice().reverse(); // A -> D -> WEND
  const iD = wallBack.findIndex((p) => Math.hypot(p[0] - D[0], p[1] - D[1]) < 0.01);
  const roof: Vec2[] = [...NORTH, ...edge, Cc, B, ...wallBack.slice(0, iD + 1), N0, [901.5, 121.5], [896.2, 116.9]];
  const greenPts = smooth(GREEN, near ? 1.8 : st * 1.2);
  const green: Vec2[] = [A, B, ...greenPts];
  const pergPts = smooth(PERG, st * 1.5);
  const perg: Vec2[] = [...pergPts, ...wallBack.slice(0, iD + 1)];
  const cafePts = smooth(CAFE, st);
  const southPts = smooth(SOUTH, st);
  const inside: Vec2[] = [...wallBack, T0, T1, ...cafePts, ...southPts.slice(1), B];

  // ---------- ground ----------
  const ground: Vec2[] = [...NORTH, ...edge, ...greenPts.slice(1, -1), ...pergPts.slice(1, -1).reverse(), N0, [901.5, 121.5], [896.2, 116.9]];
  // large surfaces are tiled at LOD0; cells hidden inside the closed core are dropped
  const cap = (r: Vec2[], y: number, cell: number, down = false, skip?: (x: number, z: number) => boolean) => (near ? tiledCap(m, r, y, cell, down, skip) : m.cap(r, y, down));
  const hidden = (x: number, z: number) => pointInPoly(x, z, inside) && distToRing(x, z, inside) > 1.8;
  m.use(S('concrete', '#b4b0a8', { wear: 0.15, scale: 1.5, ao: 1.5, detail: 0.8, indoor: near ? 0.18 : 0 }));
  cap(ground, WK, 2.3, false, (x, z) => hidden(x, z) || (pointInPoly(x, z, green) && distToRing(x, z, green) > 1.8));
  if (lod < 2) { m.use(M.granite); ringPath(ground).wall(m, -0.5, WK); }

  // ---------- main canopy ----------
  const rp = ringPath(roof);
  m.use(S('paint', '#f0efeb', { detail: 0, wear: 0, ao: 3, rough: 0.7, indoor: 0.5, glow: near ? 0.25 : 0.1, glowColor: '#fff4e8' }));
  cap(near ? rp.ringAt(-0.25) : roof, SOF, 2.3, true, hidden);
  m.use(M.fascia);
  if (near) {
    rp.sweep(m, [[-0.25, SOF], [0, SOF + 0.15], [0.05, SOF + 0.3], [0.05, TOP - 0.1], [0, TOP], [-0.4, TOP], [-0.4, TOP - 0.15]]);
    m.use(M.roof); cap(rp.ringAt(-0.4), TOP - 0.15, 4.5);
  } else { rp.wall(m, SOF, TOP); m.use(roofFar); m.cap(roof, TOP); }

  // rooftop planting and plant screen
  const screen: Vec2[] = smooth([[922, 148], [927, 151], [934, 158], [942, 165], [948, 172], [945, 179], [937, 178], [930, 170], [923, 160], [920, 152]], st * 1.5, true);
  const sp = ringPath(screen);
  m.use(S('steel-dark', '#4a4c4c'));
  if (near) {
    m.use(C('#3a3c3c')); sp.wall(m, TOP - 0.15, TOP + 2.0, -0.2);
    m.use(M.roof); cap(sp.ringAt(-0.2), TOP + 1.2, 4.5);
    m.use(C('#6a6e70'));
    for (let s = 0; s < sp.len; s += 0.7) m.box(sp.frameAt(s), -0.05, TOP - 0.15, -0.2, 0.05, TOP + 2.2, 0.05, 5);
    sp.sweep(m, [[0.08, TOP + 2.2], [0.08, TOP + 2.3], [-0.25, TOP + 2.3], [-0.25, TOP + 1.2]]);
    m.use(M.plant);
    for (const [x, z] of [[930, 160], [936, 167], [942, 173]]) { const g = facing(x, z, 0.7, -0.7); m.use(M.plant); m.box(g, -2, TOP + 1.2, -1.2, 2, TOP + 2.6, 1.2, 31); m.use(M.dark); disc(m, [x, TOP + 2.62, z], 0.8, 10); }
    hedgeRun(m, sp, TOP - 0.15, 2.0, 0.2, 0.9, 0, sp.len, 1.5);
    const ep = new Path(edge);
    m.use(M.lawn); ep.sweep(m, [[-0.5, TOP - 0.08], [-4, TOP - 0.08]]);
    hedgeRun(m, ep, TOP - 0.1, -0.8, -2.6, 0.8, 1, ep.len - 1, 1.5);
  } else { sp.wall(m, TOP, TOP + 2.2); m.use(roofFar); m.cap(screen, TOP + 2.0);
    if (lod === 2) { m.use(M.leafCore); new Path(edge).sweep(m, [[-0.5, TOP + 0.1], [-3, TOP + 0.1]]); }
    if (lod === 1) {
    m.use(M.leafCore); sp.sweep(m, [[1.8, TOP], [1.5, TOP + 0.8], [0, TOP + 0.8]]);
    const ep = new Path(edge); m.use(M.lawn); ep.sweep(m, [[-0.3, TOP + 0.05], [-4, TOP + 0.05]]);
    m.use(M.leafCore); ep.sweep(m, [[-0.8, TOP], [-1.2, TOP + 0.7], [-2.2, TOP + 0.7], [-2.6, TOP]]);
  } }

  // ---------- columns ----------
  const cols: Vec2[] = [[900.5, 114.5], [903.5, 121.5], [912.5, 118.5], [915, 124], [926, 128.5], [933.8, 131.5], [937.5, 141], [940.5, 150], [922.8, 179]];
  const cp = new Path(cafePts);
  for (let s = 6; s < cp.len - 22; s += 8.5) cols.push(cp.pt(s, 1.8));
  for (const [x, z] of cols) {
    m.use(shade(M.column, 0.3));
    if (near) { column(m, x, z, 0.3, WK, SOF, 12); m.use(M.steel); m.cyl(x, z, 0.31, 4.3, 4.36, 12, 0.31, false); }
    else m.cyl(x, z, 0.32, WK, SOF, lod === 1 ? 6 : 4, 0.32, false);
  }

  // soffit downlights and fans
  if (near) {
    for (let x = 898; x < 968; x += 3.6) for (let z = 112; z < 196; z += 3.6) {
      if (!pointInPoly(x, z, roof) || pointInPoly(x, z, inside) || distToRing(x, z, roof) < 1 || distToRing(x, z, inside) < 0.8) continue;
      downlight(m, [x, SOF, z], 0.11);
    }
    const fan = m.module('fan', (q) => {
      q.use(M.dark); q.cyl(0, 0, 0.04, -1.2, 0, 4, 0.04, false); q.cyl(0, 0, 0.2, -1.4, -1.2, 8);
      for (let i = 0; i < 6; i++) q.box(turned(0, 0, i * 1.047), -0.1, -1.36, 0.15, 0.1, -1.33, 1.9, 49);
    });
    for (const [x, z] of [[931, 138.5], [935.5, 145], [909, 129], [919, 129.5], [950, 157.8]]) m.place(fan, facing(x, z, 1, 0.3), 0, SOF, 0);
  }

  // ---------- signature slat wall ----------
  const wp = new Path(wallPts);
  slatWall(m, lod, wp, WK, SOF, 0.15);
  slatWall(m, lod, new Path([T0, WEND]), WK, SOF, 0.16, 2);
  const gs = wp.near([921, 135]);
  gardensLogo(m, lod, mount(wp, gs, 5), 1.1, 3.1, 0.02, 0.85);
  const fs = wp.near([911.4, 142]);
  floralLogo(m, lod, mount(wp, fs, 4), 1.0, 3.0, 0.9, 0.02);
  if (near) {
    for (let s = 0.8; s < wp.len; s += 2.2) {
      const p = wp.at(s, WK + 0.03, 0.35);
      m.use(M.lampCool); disc(m, p, 0.07, 6);
    }
    for (let s = 2; s < wp.len; s += 7) m.light({ pos: wp.at(s, 1.5, 2.5), color: '#f0e8ff', intensity: 0.5, range: 7 });
    // granite ledge
    const lf = wp.frame(gs + 4.5, gs + 8.5, 0);
    m.use(M.graniteDark); m.box(lf, 0, WK, 0.2, 3.5, 1.2, 1.0, 31);
    // totem
    const tf = wp.frameAt(0.6, 0.9);
    m.use(M.black); m.box(tf, -0.2, WK, -0.08, 0.2, 2.2, 0.08, 31);
    m.use(E('#a0c0ff', 0.8, '#40506a', { indoor: 0.6 })); m.rect(tf, -0.14, 1.7, 0.14, 2.05, 0.09);
    const bench = benchModule(m);
    m.place(bench, facing(928.5, 129.8, -0.37, 0.93), 0, WK, 0); m.place(bench, facing(917.5, 125.3, -0.37, 0.93), 0, WK, 0); m.place(bench, facing(908, 116.5, -0.37, 0.93), 0, WK, 0);
    waySign(m, facing(931.5, 136, -0.3, -1), 'Ticketing', 2.0, 3.7);
    waySign(m, facing(906.5, 131, 0.1, -1), 'Floral Fantasy', 2.2, 3.4);
  }
  for (const [x, z] of [[921, 129], [909, 127], [933, 139], [950, 157.5], [965.5, 172], [950, 193], [923, 172]]) m.light({ pos: [x, 4.2, z], color: '#fff0dc', intensity: 1.0, range: 11, dir: [0, -1, 0], cone: 1.55 });
  if (near) m.light({ pos: [972, 3, 170], color: '#ffe8cc', intensity: 0.5, range: 9, live: true });

  // ---------- ticketing ----------
  ticketing(m, lod, frameOn(T1, T0));
  // timber feature wall beyond the counters
  const fw = frameOn(K0, T1);
  if (near) {
    m.use(S('timber', '#6a4430', { ao: 2, indoor: 0.4 })); m.rect(fw, 0, WK, fw.len, SOF, -0.1);
    m.use(S('timber', '#b07a50', { ao: 2, glow: 0.3, glowColor: '#ffc890', indoor: 0.5 }));
    for (let s = 0.05; s < fw.len - 0.1; s += 0.2) m.box(fw, s, WK, -0.1, s + 0.12, SOF, 0.02 + hash(s * 10 | 0) * 0.06, 5);
    m.use(C('#3a3a3c')); m.box(fw, 0.6, 1.6, 0.05, 5.4, 2.7, 0.15, BOX);
    gardensLogo(m, lod, fw, 2.1, 2.2, 0.15, 0.6);
    m.light({ pos: at(fw, 3, 3.5, 2), color: '#ffc890', intensity: 0.9, range: 7 });
  } else { m.use(S('timber', '#8a5c40')); m.rect(fw, 0, WK, fw.len, SOF, 0); }

  // ---------- south courtyard wall ----------
  const swp = new Path(southPts);
  slatWall(m, lod, swp, WK, SOF, 0.3, 3);

  cafe(m, lod, cp, cafePts);
  greenhouse(m, lod, green, new Path(greenPts));
  pergola(m, lod, perg, new Path(pergPts));
}

function ticketing(m: HeroMesh, lod: Lod, f: HeroFrame) {
  const L = f.len;
  if (lod > 0) { farGlass(m, f, 0, WK, L, SOF, -0.3, { room: 'lobby', lit: 1, kelvin: 4000, seed: 50, bars: [6, 2] }); return; }
  glaze(m, f, 0, L, WK, SOF, 0, { pitch: 1.85, rows: [], w: 0.08, dep: 0.12 });
  // frosted floral frit: a leafy pattern over the upper glass
  m.use(S('glass-clear', '#d8e0dc', { frost: 0.55 })); m.rect(f, 0, 3.3, L, SOF, 0.02);
  m.use(S('glass-clear', '#f4f6f4', { frost: 1 }));
  const fp: Vec3[] = [], fi: number[] = [];
  for (let i = 0; i < 22; i++) {
    const s = 0.5 + ((i >> 1) * (L - 1)) / 10 + (i % 2) * 0.3, y = (i % 2 ? 4.8 : 3.85) + (hash(i, 3) - 0.5) * 0.2;
    for (let k = 0; k < 14; k++) {
      const a = k * 0.449 + i, r = 0.4 + hash(i, k) * 0.35, c = Math.cos(a), q = Math.sin(a), b = fp.length;
      for (const [u, w] of [[0.08, 0], [0.6, 0.1], [1, 0], [0.6, -0.1]]) fp.push(at(f, Math.min(L, Math.max(0, s + c * r * u + q * w)), Math.min(SOF, y + q * r * u - c * w), 0.04));
      fi.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
  }
  m.raw(fp, fp.map(() => [f.n[0], 0, f.n[1]] as Vec3), fp.map((p) => [p[0], p[1]] as Vec2), fi);
  m.use(M.frost); m.rect(f, 0, 1.5, L, 1.8, 0.02);
  m.use(M.graniteDark); m.box(f, 0, WK, -0.1, L, 1.05, 0.08, 17);
  const rd = -7;
  room(m, f, -0.5, L + 0.5, WK + 0.01, SOF - 0.05, rd, -0.05, M.inStone, M.inWhite, M.inCeil);
  m.use(M.inTimber); m.rect(f, 1.5, 0.8, L - 1.5, 3.6, rd + 0.03);
  m.use(M.inSoft); m.box(f, 1.5, 3.6, rd, L - 1.5, 3.7, rd + 0.2, 33);
  m.use(M.inDark); m.rect(f, L / 2 - 2.4, 2.2, L / 2 + 2.4, 2.9, rd + 0.06);
  m.sign(f, L / 2 - 2.2, 2.3, L / 2 + 2.2, 2.8, rd + 0.1, { text: 'Gardens by the Bay', color: '#ffffff', glow: 1.0, weight: 600 });
  const n = 5, w = L / n;
  for (let i = 0; i < n; i++) {
    const c = (i + 0.5) * w;
    m.use(I('granite', '#6a6c6e')); m.box(f, c - 0.9, WK, -1.6, c + 0.9, 1.15, -0.9, 31);
    m.use(M.inFloor); m.box(f, c - 0.95, 1.15, -1.65, c + 0.95, 1.2, -0.85, ALL);
    m.use(M.inDark); m.box(f, c - 0.25, 1.25, -1.3, c + 0.25, 1.6, -1.25, 31);
    // outside ledge and hanging screen
    m.use(M.dark); m.box(f, c - 0.8, 1.05, 0.08, c + 0.8, 1.1, 0.45, ALL);
    m.box(f, c - 0.02, 3.4, 0.6, c + 0.02, SOF, 0.64, 15);
    m.box(f, c - 0.65, 2.65, 0.58, c + 0.65, 3.4, 0.66, ALL);
    m.use(E('#4a3cf0', 1.1, '#3a30c8', { indoor: 0.8 })); m.rect(f, c - 0.6, 2.7, c + 0.6, 3.35, 0.67);
    m.use(E('#f0f4ff', 1.0, '#e0e8ff', { indoor: 0.8 })); for (let k = 0; k < 4; k++) m.rect(f, c - 0.5, 3.2 - k * 0.1, c - 0.25 + hash(i, k) * 0.12, 3.23 - k * 0.1, 0.68);
    m.use(E(i % 2 ? '#e07050' : '#60b0d0', 1.0, '#a0a0a0', { indoor: 0.8 })); m.rect(f, c + 0.02, 3.0, c + 0.3, 3.22, 0.68); m.rect(f, c + 0.36, 3.0, c + 0.5, 3.22, 0.68);
    m.use(E('#f0f4ff', 1.0, '#e0e8ff', { indoor: 0.8 })); m.rect(f, c + 0.02, 2.88, c + 0.45, 2.91, 0.68);
    m.use(M.inLamp); flat(m, f, c - 0.6, c + 0.6, -4, -3.8, SOF - 0.08, true);
  }
  // queue posts and belts
  const postM = m.module('qpost', (q) => { q.use(M.steel); q.cyl(0, 0, 0.03, 0, 0.95, 5, 0.03, false); disc(q, [0, 0.02, 0], 0.17, 8); q.cyl(0, 0, 0.04, 0.9, 1.0, 5); });
  for (let i = 0; i <= n; i++) {
    const s = Math.min(L - 0.2, Math.max(0.2, i * w));
    m.place(postM, f, s, WK, 1.6); m.place(postM, f, s, WK, 3.8);
    m.use(M.black); m.box(f, s - 0.01, 0.98, 1.6, s + 0.01, 1.04, 3.8, 12);
  }
  m.light({ pos: at(f, L * 0.3, 3.5, -3.5), color: '#fff0e0', intensity: 1.2, range: 10 });
  m.light({ pos: at(f, L * 0.7, 3.5, -3.5), color: '#fff0e0', intensity: 1.2, range: 10 });
}

function cafe(m: HeroMesh, lod: Lod, cp: Path, pts: Vec2[]) {
  curvedGlass(m, lod, cp, WK, SOF, { rows: [], frame: M.dark, w: 0.05, far: { room: 'cafe', lit: 0.85, kelvin: 3000, seed: 60, bars: [3, 1] } });
  if (lod > 0) return;
  // frosted band
  m.use(M.frost); cp.wall(m, 0.3, 0.85, 0.02);
  const floor: Vec2[] = [...pts, [922, 168], [921, 160], [931, 152]];
  m.use(I('timber', '#a07a58')); tiledCap(m, floor, WK + 0.02, 2.3);
  m.use(M.inCeil); tiledCap(m, floor, SOF - 0.05, 2.3, true);
  const backP = new Path([[931, 152], [921, 160], [922, 168], K1]);
  m.use(M.inWhite); backP.wall(m, SOF, WK);
  // doors let into the curve
  for (const s of [cp.near([950, 160]), cp.near([964.5, 173]), cp.near([948, 192])]) {
    const f = cp.frameAt(s, 0.08);
    m.use(M.dark); m.box(f, -1.3, 2.7, -0.05, 1.3, 2.9, 0.12, ALL);
    for (const k of [-1.25, 0, 1.25]) m.box(f, k - 0.04, WK, -0.05, k + 0.04, 2.7, 0.1, 13);
    m.use(M.steel); for (const k of [-0.15, 0.15]) m.box(f, k - 0.02, 0.9, 0.1, k + 0.02, 1.9, 0.16, 13);
  }
  // gold roundel
  const rf = cp.frameAt(cp.near([958, 161.5]), 0.1);
  m.use(S('bronze', '#d0a850', { glow: 0.8, glowColor: '#ffd080' })); plate(m, rf, circle(0, 3.9, 0.55, 14), 0, 0.05);
  m.sign(rf, -1.4, 2.95, 1.4, 3.3, 0.08, { text: 'Café Aster', color: '#f0d8a0', glow: 1.0, font: 'serif' });

  // counter
  const cf = facing(936, 170, 1, 0.25);
  m.use(M.inTimberDark); m.box(cf, -5, WK, -0.5, 5, 1.15, 0.3, 31);
  m.use(M.inFloor); m.box(cf, -5.1, 1.15, -0.6, 5.1, 1.2, 0.4, ALL);
  m.use(M.inSoft); m.rect(cf, -4.9, 0.2, 4.9, 0.28, 0.31);
  m.use(M.inSteel); m.box(cf, -3, 1.2, -0.3, -2, 1.7, 0.2, 31);
  m.use(E('#ffe0b0', 0.7, '#e8d0a8', { indoor: 0.7 })); m.box(cf, 1, 1.2, -0.3, 4, 1.65, 0.25, 31);
  m.use(M.inTimber); m.box(cf, -6, WK, -3.4, 6, SOF, -3, 29);
  m.use(M.inSoft); m.rect(cf, -5, 1.4, 5, 3.4, -2.98);
  for (let j = 0; j < 3; j++) {
    m.use(M.inTimberDark); m.box(cf, -5, 1.6 + j * 0.6, -3, 5, 1.65 + j * 0.6, -2.7, BOX);
    for (let i = 0; i < 20; i++) { m.use(i % 3 ? M.inFloor : I('fabric', '#7a4a30')); m.rect(cf, -4.8 + i * 0.49, 1.65 + j * 0.6, -4.6 + i * 0.49, 1.9 + j * 0.6, -2.8); }
  }
  // gift shop corner
  const gf = facing(927, 160, 0.6, 0.8);
  m.use(I('timber', '#d8c8a8')); m.box(gf, -4, WK, -0.3, 4, SOF, 0, 29);
  m.sign(gf, -1.8, 2.6, 1.8, 3.4, 0.05, { text: 'gift shop', color: '#ffffff', glow: 0.8, weight: 600 });
  m.use(M.inTimber); m.box(gf, -2.5, WK, 1.5, 2.5, 1.1, 2.2, 31);

  const set = cafeModule(m, 'ffCafe', M.inFloor, I('fabric', '#c8a060'), M.inDark);
  const pend = m.module('pend', (q) => { q.use(M.inDark); tube(q, [0, 0, 0], [0, -2, 0], 0.012, 3); q.use(M.inLamp); q.cyl(0, 0, 0.2, -2.3, -2, 6, 0.12, false); disc(q, [0, -2.3, 0], 0.2, 6, true); });
  let i = 0;
  for (let x = 927; x < 964; x += 4.6) for (let z = 158; z < 192; z += 4.6) {
    const px = x + (hash(i, 1) - 0.5) * 0.6, pz = z + (hash(i++, 2) - 0.5) * 0.6;
    if (!pointInPoly(px, pz, floor) || distToRing(px, pz, floor) < 1.8) continue;
    if (px < 938.5 && pz > 162 && pz < 178) continue;
    if (px < 932 && pz < 166) continue;
    const g = turned(px, pz, i * 1.3);
    m.place(set, g, 0, WK, 0); if (i % 2) m.place(pend, g, 0, SOF - 0.05, 0);
  }
  const pot = potModule(m);
  for (let s = 4; s < cp.len - 10; s += 13) m.place(pot, cp.frameAt(s), 0, WK, -1.0);
  for (const [x, z] of [[946, 165], [958, 172], [952, 185], [941, 178], [930, 170]]) m.light({ pos: [x, 4.4, z], color: '#ffcc98', intensity: 1.3, range: 14, dir: [0, -1, 0], cone: 1.55 });
}

function greenhouse(m: HeroMesh, lod: Lod, ring: Vec2[], gp: Path) {
  const near = lod === 0, frame = C('#34383a', { rough: 0.4 });
  const rows = [2.9, 4.5];
  const far = { room: 'lobby' as const, lit: 0.7, kelvin: 4500, seed: 90, tint: '#7f9a90', bars: [2, 3] as [number, number], reflect: 0.4 };
  curvedGlass(m, lod, gp, WK, GH, { rows, frame, far, w: 0.1 });
  const front = frameOn(A, [896, 152]);
  if (near) frontage(m, front, 0, front.len, WK, GH, 0, [4.5, 8.5], { pitch: 1.8, rows, frame, w: 0.1, dep: 0.1 });
  else farGlass(m, front, 0, WK, front.len, GH, -0.3, far);
  floralLogo(m, lod, front, 5.0, 4.25, 1.05, near ? 0.2 : 0.05);
  if (near) { m.use(C('#3a3238')); m.box(front, 6.0, 3.45, 0.12, 8.5, 4.95, 0.2, BOX); }

  // roof
  const rp = ringPath(ring);
  m.use(frame); rp.sweep(m, [[0.1, GH - 0.1], [0.1, GH + 0.3], [-0.2, GH + 0.3], [-0.2, GH - 0.1]]);
  if (near) {
    m.use(S('glass-clear', '#d8e8e8', { rough: 0.2 })); m.cap(ring, GH + 0.2);
    m.use(frame);
    grid(ring, 3, 'x', (a, b) => beam(m, v3(a, GH), v3(b, GH), 0.12, 0.3));
    grid(ring, 1.5, 'z', (a, b, i) => beam(m, v3(a, GH + 0.1), v3(b, GH + 0.1), i % 2 ? 0.06 : 0.12, i % 2 ? 0.1 : 0.3));
  } else {
    m.use(S('spandrel', '#56685e', { rough: 0.3, glow: 0.08, glowColor: '#ffd0e0' })); m.cap(ring, GH + 0.2);
    if (lod === 1) { m.use(frame); grid(ring, 3, 'x', (a, b) => m.quad(v3([a[0], a[1] + 0.1], GH + 0.25), v3([b[0], b[1] + 0.1], GH + 0.25), v3([b[0], b[1] - 0.1], GH + 0.25), v3([a[0], a[1] - 0.1], GH + 0.25))); }
  }
  for (const [x, z, c] of [[904, 157, '#ffe0f0'], [893, 162, '#fff0e0'], [897, 172, '#f0e0ff'], [898, 184, '#fff0e0']] as const) m.light({ pos: [x, 4.5, z], color: c, intensity: 1.1, range: 12 });
  if (!near) return;

  const leaves = M.leaf.map((l) => shade(l, 0.3)), core = shade(M.leafCore, 0.3), rim = shade(S('timber', '#b08a60'), 0.3);
  // party wall to the core
  slatWall(m, lod, new Path([Cc, B, A]), WK, GH + 0.3, 0.4, 4);
  m.use(turf); tiledCap(m, ring, WK + 0.02, 2.3);

  // planted beds along the glass
  m.use(rim); gp.sweep(m, [[-2.2, WK + 0.5], [-2.2, WK]], 1, gp.len - 1);
  m.use(M.soil); gp.sweep(m, [[-0.2, WK + 0.5], [-2.2, WK + 0.5]], 1, gp.len - 1);
  hedgeRun(m, gp, WK + 0.45, -0.3, -2.1, 0.8, 1.2, gp.len - 1.2, 1.5, leaves, core);
  const bed = m.module('bed', (q) => bush(q, [0, 0.3, 0], 0.8, 0.4, 0.6, 20, 32, [blooms[0], blooms[1], blooms[4]], null, 0.22));
  const bed2 = m.module('bed2', (q) => { rosette(q, [0, 0, 0], 1.2, 1.7, 12, 33, 0.16, leaves); bush(q, [0.5, 0.2, 0.2], 0.6, 0.35, 0.5, 10, 34, [blooms[3], blooms[2]], null, 0.22); });
  let i = 0;
  for (let s = 2; s < gp.len - 2; s += 2.1, i++) { const k = 0.9 + hash(i, 5) * 0.5; m.place(i % 3 ? bed : bed2, gp.frameAt(s), 0, WK + 0.8, -1.2, { scale: [k, k, k] }); }

  // island beds winding between the paths
  const islands: [number, number, number][] = [[898.5, 160, 3.2], [891.5, 167, 3.4], [901, 169.5, 3.0], [895, 177.5, 3.4], [901, 184.5, 2.8], [892, 186, 2.6], [906, 160.5, 2.2], [893, 159.5, 2.0]];
  const mound = m.module('mound', (q) => {
    q.use(rim); q.cyl(0, 0, 3, 0, 0.4, 12, 3, false);
    q.use(core); lathe(q, [0, 0.35, 0], [[2.95, 0], [2.5, 0.4], [1.4, 0.8], [0.1, 0.9]], 10, 0.25, 3);
    for (let j = 0; j < 5; j++) { const a = j * 1.26; bush(q, [Math.cos(a) * 1.9, 0.85, Math.sin(a) * 1.9], 1.0, 0.6, 1.0, 12, 70 + j, leaves, core, 0.3); }
    rosette(q, [1.0, 0.9, 0.6], 1.3, 1.8, 10, 71, 0.18, leaves);
  });
  const patch = m.module('patch', (q) => { bush(q, [0, 0, 0], 1.1, 0.5, 0.9, 22, 72, [blooms[0], blooms[1], blooms[2]], null, 0.24); });
  const patch2 = m.module('patch2', (q) => { bush(q, [0, 0, 0], 1.1, 0.5, 0.9, 22, 73, [blooms[3], blooms[1], blooms[4]], null, 0.24); });
  islands.forEach(([x, z, r], k) => {
    const g = turned(x, z, k * 2.1);
    m.place(mound, g, 0, WK, 0, { scale: [r / 3, 1, r / 3] });
    for (let j = 0; j < 3; j++) { const a = k + j * 2.1; m.place((j + k) % 2 ? patch : patch2, turned(x + Math.cos(a) * r * 0.65, z + Math.sin(a) * r * 0.65, a), 0, WK + 1.25, 0); }
  });

  // hanging flower garlands
  const garland = (key: string, seed: number): HeroModule => m.module(key, (q) => {
    q.use(M.dark); q.box(LOCAL, -1.8, -0.08, -0.05, 1.8, 0, 0.05, 35);
    bush(q, [0, -0.3, 0], 2.0, 0.35, 0.6, 14, seed, [leaves[1], blooms[0]], null, 0.3);
    for (let j = 0; j < 5; j++) {
      const s = -1.5 + j * 0.75, L = 0.9 + hash(seed, j) * 1.4, c = [0, 4, 1, 2][Math.floor(hash(seed, j >> 1, 3) * 4)];
      strand(q, [s, -0.05, (hash(seed, j, 1) - 0.5) * 0.7], L, 0.28 + hash(seed, j, 2) * 0.1, seed * 20 + j, blooms[c], j % 3 ? blooms[1] : leaves[1]);
    }
  });
  const g1 = garland('garland1', 1), g2 = garland('garland2', 2);
  i = 0;
  for (let z = 156; z < 190; z += 6) for (let x = 889; x < 912; x += 6.5) {
    if (!pointInPoly(x, z, ring) || distToRing(x, z, ring) < 2.5) continue;
    m.place(i++ % 2 ? g1 : g2, facing(x, z, 0.3 * (hash(i) - 0.5), 1), 0, GH - 0.2, 0);
  }

  // flower topiary birds on the islands
  const topiary = (key: string, mat: HeroSurface) => m.module(key, (q) => {
    q.use(mat);
    lathe(q, [0, 0, 0], [[0.5, 0], [0.85, 0.8], [0.7, 1.5], [0.28, 2.0], [0.22, 2.8], [0.32, 3.1], [0.05, 3.4]], 8, 0.2, 5);
    bush(q, [0, 1.0, 0], 0.9, 0.9, 0.9, 30, 41, [mat, blooms[1]], null, 0.25);
    q.use(blooms[3]); tube(q, [0, 3.1, 0.2], [0, 3.0, 0.65], 0.08, 4, 0.01);
  });
  const t1 = topiary('top1', blooms[2]), t2 = topiary('top2', blooms[4]);
  [0, 2, 3].forEach((k) => m.place(k % 2 ? t2 : t1, turned(islands[k][0], islands[k][1], k * 2), 0, WK + 0.9, 0));

  // sculpted tree with a spreading crown
  const bark = S('timber', '#7a6048', { wear: 0.3, ao: 1.5, indoor: 0.3 });
  const tree = (x: number, z: number, seed: number) => {
    m.use(bark); tube(m, [x, 0.8, z], [x + 0.3, 3.2, z], 0.4, 7, 0.25);
    for (let k = 0; k < 5; k++) {
      const a = k * 1.26 + seed, e: Vec3 = [x + Math.cos(a) * 2.2, 4.2 + hash(seed, k) * 0.6, z + Math.sin(a) * 2.2];
      m.use(bark); tube(m, [x + 0.3, 3.0, z], e, 0.18, 5, 0.07);
      bush(m, [e[0], e[1] + 0.2, e[2]], 1.4, 0.6, 1.4, 18, seed * 10 + k, [leaves[1], blooms[(seed + k) % 5]], core, 0.35);
    }
  };
  tree(islands[1][0], islands[1][1], 1); tree(islands[4][0], islands[4][1], 3);

  // rockery against the party wall
  const rock = S('granite', '#8a7a6a', { wear: 0.4, ao: 1.5, indoor: 0.3 });
  for (let k = 0; k < 6; k++) {
    bush(m, [911 + hash(k) + Math.min(k, 3) * 0.6, 0.6 + (k % 3) * 0.6, 156.5 + k * 1.3], 1.5, 1.2, 1.3, 0, 50 + k, [rock], rock);
    if (k % 2) rosette(m, [910 + k * 0.5, 0.3, 157 + k * 1.3], 1.1, 1.3, 10, 80 + k, 0.15, leaves);
  }
  // entrance mat
  m.use(M.graniteDark); flat(m, front, 3, 10, -2, 0, WK + 0.04);
}

function pergola(m: HeroMesh, lod: Lod, ring: Vec2[], outer: Path) {
  const y = 5.3;
  if (lod === 2) { m.use(C('#c8ccca')); m.cap(ring, y); m.cap(ring, y - 0.1, true); return; }
  m.use(white);
  grid(ring, lod ? 4 : 3, 'x', (a, b) => beam(m, v3(a, y), v3(b, y), 0.18, 0.4));
  grid(ring, lod ? 4 : 3, 'z', (a, b) => beam(m, v3(a, y + 0.05), v3(b, y + 0.05), 0.16, 0.35));
  outer.sweep(m, [[0, y - 0.2], [0, y + 0.25], [-0.2, y + 0.25], [-0.2, y - 0.2], [0, y - 0.2]]);
  for (let s = 3; s < outer.len; s += 6) { const p = outer.pt(s, -0.3); m.use(white); if (lod) m.cyl(p[0], p[1], 0.15, WK, y, 4, 0.15, false); else column(m, p[0], p[1], 0.14, WK, y, 10); }
  m.light({ pos: [905, 3.6, 140], color: '#f4f0ff', intensity: 1.0, range: 11 });
  m.light({ pos: [903, 3.6, 148], color: '#f4f0ff', intensity: 1.1, range: 11, live: lod === 0 });
  if (lod) return;
  m.use(M.steel); grid(ring, 1, 'z', (a, b, i) => { if (i % 3) beam(m, v3(a, y + 0.28), v3(b, y + 0.28), 0.06, 0.12); });
  m.use(S('glass-clear', '#e0ecec')); m.cap(ring, y + 0.36);
  grid(ring, 6, 'x', (a, b) => { for (let x = a[0] + 1.5; x < b[0] - 0.5; x += 3) { m.use(M.dark); m.cyl(x, a[1], 0.06, y - 0.4, y - 0.2, 6, 0.06, false); downlight(m, [x, y - 0.4, a[1]], 0.06, M.lampCool); } });
  // queue barrier
  const q = frameOn([908.5, 139.5], [909, 148.5]);
  m.use(purple); m.box(q, 0, 0.35, -0.02, q.len, 1.15, 0.02, ALL);
  m.use(C('#5a4a80')); for (let s = 0; s <= q.len + 0.01; s += q.len / 5) m.box(q, s - 0.03, WK, -0.04, s + 0.03, 1.2, 0.04, 15);
  // check-in desk
  const dk = facing(909.5, 137.5, -0.5, -1);
  m.use(purple); m.box(dk, -1, WK, -0.6, 1, 1.15, 0, 31);
  m.use(M.white); m.box(dk, -1.05, 1.15, -0.65, 1.05, 1.2, 0.05, ALL);
  // planter by the entrance
  const pl = frameOn([896.5, 150.5], [900.5, 150.5]);
  m.use(M.concrete); m.box(pl, 0, WK, -1.2, 4, 0.6, 0, 31);
  for (let i = 0; i < 4; i++) rosette(m, at(pl, 0.5 + i, 0.6, -0.6), 0.9, 1.2, 12, 60 + i, 0.08);
}
