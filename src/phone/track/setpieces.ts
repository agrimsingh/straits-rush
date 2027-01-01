/** A few signature pieces for each course. */
import { flightAt, routeAt, skyPlan } from '../../tracks/skyline-glide/sky-routes';
import { BOARDS, LEAF, SIGN, T } from './atlas';
import { extrude } from './barriers';
import { outDir, type Ctx } from './ctx';
import { boat } from './features';
import { add, blend, cross, DECAL, dist, Fr, hex, M, mix, mul, norm, shade, sub, UP, up, type Mesh, type V } from './mesh';
import { board, flag, footOf, lantern, palm, paperLantern, shrub, spot, stand, tent, toward, tree, truss } from './props';
import { buildPontoons } from './pontoons';
import { LIFT } from './road';
import { buildSkyway, planSkyway } from './skyway';
import { SIGNALS } from './style';
import { buildTrellis, planTrellis } from './trellis';

const curve = (a: V, b: V, c: V, n = 8): V[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return mix(mix(a, b, t), mix(b, c, t), t); });

/** Arch across path p at s. */
function arch(c: Ctx, p: number, s: number, half: number, post: number, crown: number, n = 10): V[] {
  const f = c.f(p, s), y = f.y, pts: V[] = [];
  const at = (d: number, h: number): V => [f.x + f.fz * d, y + h, f.z - f.fx * d];
  pts.push(at(half, -0.5));
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push(at(Math.cos(a) * half, post + Math.sin(a) * (crown - post))); }
  pts.push(at(-half, -0.5));
  return pts;
}

/** First and last s of a style on a path. */
function span(c: Ctx, p: number, style: string): [number, number] | null {
  const S = c.d.paths[p]?.samples.filter((m) => m.style === style) ?? [];
  return S.length ? [S[0].s, S[S.length - 1].s] : null;
}

/** Lamps the set pieces bring, registered before geometry bakes its light. */
export function planPieces(c: Ctx) {
  const id = c.d.id;
  if (id === 'chinatown-sprint') {
    for (let s = 455; s < 1060; s += 14) c.lamp(c.at(0, s, 0, 6), 18, 0.6);
    const a = c.t.pathIndex('arcade');
    if (a) for (let s = 30; s < 90; s += 8) c.lamp(c.at(a, s, 0, 4), 12, 0.8);
    for (let s = 2080; s < 2160; s += 10) c.lamp(c.at(0, s, 0, 5), 16, 0.7);
  }
  if (id === 'supertree-loop') {
    planSkyway(c);
    planTrellis(c);
  }
}

export function buildPieces(c: Ctx) {
  buildSkyway(c);
  switch (c.d.id) {
    case 'marina-night': marina(c); break;
    case 'chinatown-sprint': chinatown(c); break;
    case 'river-run': river(c); break;
    case 'supertree-loop': gardens(c); break;
    case 'skyline-glide': skyline(c); break;
  }
}

// ------------------------------------------------------------------ night circuit
function portal(c: Ctx, s: number, H = 10, col = 0xfff0e0, r = BOARDS[0]) {
  const f = c.f(0, s), g = c.g(0, s), fr = Fr.at([f.x, f.y, f.z], -f.fx, -f.fz), a = -(f.L + 2.2), b = f.R + 2.2;
  for (const x of [a, b]) { const p = fr.p(x, 0, 0); if (c.busy(p[0], p[1], p[2], 0.5) || c.walledIn(p)) return false; }
  for (const x of [a, b]) { const p = fr.p(x, 0, 0); truss(g, [p[0], footOf(c, p), p[2]], fr.p(x, H + 1, 0), 0.9); g.beam(fr.p(x, H - 2.5, 0), fr.p(x + (x < 0 ? 2.5 : -2.5), H, 0), 0.3); c.take(p, 1.5); }
  truss(g, fr.p(a, H + 0.5, 0), fr.p(b, H + 0.5, 0), 1.1);
  board(g, fr, (a + b) / 2, H + 0.5, 0.7, 12, 1.45, r, 0.6);
  for (let x = a + 2; x < b - 1; x += 3) g.glow(col, 1).box(fr, x, H - 0.3, 0, 1.2, 0.2, 0.5, true);
  c.claim(0, 0, s - 4, s + 4);
  c.count('pieces');
  return true;
}

function marina(c: Ctx) {
  const A = c.d.paths[0].anchors, P = c.paths[0];
  // Painted run-off outside the main bends.
  const GREEN = [0x3f7f4a, 0], BLUE = [0x56649c, 1];
  const scheme: Record<string, number[]> = { 'raffles-bend': GREEN, 'theatre-turn': GREEN, 'esses-l': GREEN, 'plaza-r': BLUE, carousel: BLUE, hook: GREEN, 'canyon-l': GREEN, temasek: BLUE, republic: GREEN, 'flyer-turn': BLUE };
  for (const k of P.corners) {
    const sc = scheme[k.id];
    if (!sc) continue;
    const side = -k.dir, L = k.s1 - k.s0 + 40, g = c.g(0, k.apex);
    const W = (u: number) => 3.2 * Math.max(0.05, Math.min(1, (u * L) / 14, ((1 - u) * L) / 10));
    g.mat(M.runoff + DECAL, sc[0], 0, 0, sc[1]);
    c.drape(g, 0, k.s0 - 25, k.s1 + 15, (f, u) => side * (f.hw - 1.2 - W(u)), (f) => side * (f.hw - 1.2), { h: LIFT + 0.008, uv: 'unit' });
  }
  if (A.shore !== undefined) portal(c, A.shore + 35, 10, 0xfff0e0, BOARDS[2]);
  if (A.drop !== undefined) portal(c, A.drop - 22, 10, 0xfff0e0, BOARDS[5]);
  portal(c, 150, 10, 0xfff0e0, BOARDS[6]);

  // Concert stage inside the carousel.
  const car = P.corners.find((k) => k.id === 'carousel');
  if (car) {
    const s = (car.s0 + car.s1) / 2, o = c.seat(c.at(0, s, car.dir * 34)), f = toward(o, c.at(0, car.s0 - 20)), g = c.g(0, s);
    g.use(0x24262a).post(f, 0, -1, -4, 20, 2.8, 10);
    for (const x of [-10, 10]) for (const z of [0.5, -9]) truss(g, f.p(x, 0, z), f.p(x, 12, z), 0.8);
    truss(g, f.p(-10, 12, 0.5), f.p(10, 12, 0.5), 0.9); truss(g, f.p(-10, 12, -9), f.p(10, 12, -9), 0.9);
    g.use(0x1c1e22).box(f, 0, 12.6, -4.2, 21, 0.3, 11, true);
    g.use(0x15161a).post(f, 0, 1.8, -8.8, 19, 10, 0.4);
    board(g, f, 0, 6.5, -8.5, 15, 7.5, SIGN.screen, 1, false, false);
    for (const x of [-14, 14]) { truss(g, f.p(x, 0, 0), f.p(x, 5, 0), 0.8); board(g, f, x, 7.5, 0.3, 5, 6, SIGN.screen, 1, x > 0); g.use(0x18191c).post(f, x * 0.78, 1.8, 0, 1.6, 3, 1.2); }
    const rig = [0xff5a8a, 0x5a8aff, 0xffb040, 0x60e0ff];
    for (let i = 0; i < 8; i++) g.glow(rig[i % 4], 1, 1).box(f, -8.4 + i * 2.4, 11.3, 0.6, 0.6, 0.5, 0.5, true);
    c.take(o, 16); c.count('pieces');
  }
  // Towers flanking the glide launch.
  for (const gl of c.d.glides) for (const side of [1, -1]) {
    const s = gl.s0 - 5, p = c.beside(0, s, side, 2.5), g = c.g(0, s);
    if (c.busy(p[0], p[1], p[2], 0.8)) continue;
    const f = toward(p, c.at(0, s - 45));
    truss(g, [p[0], footOf(c, p), p[2]], up(p, 13), 1.6);
    for (const y of [5, 9]) g.glow(SIGNALS.glide, 1, 1).box(f, 0, y, 0.9, 1.8, 1.2, 0.2, true);
    g.glow(0xfff0e0, 1).box(f, 0, 13.5, 0, 2.6, 1, 1, true);
    c.count('pieces');
  }
  // Event village.
  for (const [s, side, n] of [[2050, 1, 4], [2170, -1, 3], [2440, -1, 3], [2475, 1, 3], [60, -1, 3]]) {
    const f = spot(c, s, side, 6, 8, 24);
    if (!f) continue;
    const g = c.g(0, s);
    for (let i = 0; i < n; i++) tent(g, f.child((i - (n - 1) / 2) * 5.6, 0, 0), 5, 0xe6e2da, i % 2 ? 0x34496e : 0xa83a38);
    c.count('pieces');
  }
  // Event Plaza: stands around the hairpin, a lit gantry and banner masts.
  if (car) {
    const out = -car.dir;
    for (const u of [0.15, 0.4, 0.65, 0.9]) stand(c, car.s0 + (car.s1 - car.s0) * u, out, 22, 12, true, 7);
    for (const ds of [-30, -45, -60, -15]) if (portal(c, car.s0 + ds, 9, 0xfff0e0, BOARDS[3])) break;
  }
  for (let s = 2000, i = 0; s < 2590; s += 14, i++) for (const side of [1, -1]) {
    const m = c.sample(0, s), p = c.beside(0, s, side, 2.2);
    if (!(side > 0 ? m.wallL : m.wallR) || c.busy(p[0], p[1], p[2], 1) || c.walledIn(p) || c.claimed(0, side, s)) continue;
    const f = c.f(0, s), g = c.g(0, s), fr = Fr.at(p, -f.fx, -f.fz);
    g.use(0x8a8e94).tube([p[0], footOf(c, p), p[2]], up(p, 8), 0.1, 0.07, 6);
    g.beam(fr.p(-0.8, 7.6, 0), fr.p(0.8, 7.6, 0), 0.06);
    const col = [0xc83a2e, 0x2c4a80, 0xd8a020, 0xe6e2da][(i + (side > 0 ? 1 : 0)) % 4];
    for (const x of [-0.45, 0.45]) {
      g.use(col, T.plain, 0.3).quad2(fr.p(x - 0.33, 4.6, 0.12), fr.p(x + 0.33, 4.6, 0.12), fr.p(x + 0.33, 7.55, 0.12), fr.p(x - 0.33, 7.55, 0.12));
      g.use(0xf0ece4, T.plain, 0.3).quad2(fr.p(x - 0.33, 5.2, 0.14), fr.p(x + 0.33, 5.6, 0.14), fr.p(x + 0.33, 5.9, 0.14), fr.p(x - 0.33, 5.5, 0.14));
    }
    g.glow(0xfff0e0, 0.9).box(fr, 0, 8.1, 0, 0.5, 0.2, 0.5, true);
  }
  for (let s = 20; s < 230; s += 18) for (const side of [1, -1]) { const p = c.beside(0, s, side, 3); if (c.free(p, 0.5)) { const f = c.f(0, s); flag(c.g(0, s), c.seat(p), [f.fx, 0, f.fz], c.kit.theme.cloth[(s / 18) & 3]); } }
}

// ------------------------------------------------------------------ Chinatown
const RED = [0xf02a10, 0xf43a14, 0xe0240e], AMBER = [0xff6a14, 0xff8a1e], PASTEL = [0xffa878, 0xffd080, 0xffa8b4, 0xbca0f0, 0x90d8b8, 0xffe8cc];
const IRON = 0x34383a;
const WALLS = [0xd8b48a, 0x9cc0b0, 0xd89a8a, 0xe0cc90, 0xa8b8cc, 0xc8a0b0];

function string(c: Ctx, g: Mesh, a: V, b: V, cols: number[], pitch = 1.5, r = 0.42, sag = 0.8) {
  const at = (t: number) => up(mix(a, b, t), -sag * 4 * t * (1 - t));
  g.use(0x1a1a1a).sweep(Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.018, 3);
  const n = Math.max(2, Math.floor(dist(a, b) / pitch)), paper = cols === PASTEL;
  for (let i = 1; i < n; i++) {
    const col = cols[(i + Math.floor(c.R() * 2)) % cols.length], gain = 0.85 + c.R() * 0.15;
    if (paper) {
      const rr = r * 0.7 * (0.92 + c.R() * 0.16), tall = c.R() < 0.15 ? 0.95 : 1.3, cord = 0.08 + c.R() * 0.2;
      paperLantern(g, up(at(i / n), -cord - rr * tall), rr, tall, col, cord, gain);
    } else {
      const cord = 0.15 + (i % 2) * 0.25;
      lantern(g, up(at(i / n), -cord - r * 0.95), r, col, cord, gain);
    }
  }
}

/** Slim cast-iron column carrying lantern cables. */
function column(g: Mesh, p: V, H: number) {
  g.use(IRON);
  g.lathe(p, [[0.2, -0.5], [0.17, 0.5], [0.12, 0.65], [0.11, 1.3], [0.08, 1.45], [0.055, H + 0.3], [0.09, H + 0.38], [0, H + 0.6]], 7);
  g.use(0x6a5a40).tube(up(p, H - 0.1), up(p, H + 0.1), 0.085, 0.085, 7);
}

function lanternRow(c: Ctx, s: number, cols: number[], H = 7.5, skew = 0, plaque = false, pitch = 1.6) {
  const g = c.g(0, s), ends: V[] = [], posts: boolean[] = [];
  for (const side of [1, -1]) {
    const q = s + (side > 0 ? 0 : skew), room = c.city ? c.room(0, q, side, 10) : 10;
    // Where a frontage stands close, the cable is fixed to it.
    const fixed = room < 9 && !c.busy(...c.beside(0, q, side, room + 1), 0.2);
    const p = c.beside(0, q, side, fixed ? room + 1.2 : 1.0);
    if (c.busy(p[0], p[1], p[2], 0.3)) return;
    ends.push(p); posts.push(!fixed);
  }
  ends.forEach((p, i) => { if (posts[i]) column(g, p, H); });
  const a = up(ends[0], H), b = up(ends[1], H);
  string(c, g, a, b, cols, pitch);
  if (plaque) {
    const m = up(mix(a, b, 0.5), -1.9), f = toward(m, c.at(0, s - 20, 0, m[1] - c.at(0, s - 20)[1]));
    for (const x of [-0.6, 0.6]) g.use(0x1a1a1a).wire(f.p(x, 0.9, 0), f.p(x, 1.15, 0), 0.015);
    board(g, f, 0, 0, 0.1, 1.8, 1.8, SIGN.plaque, 0.9);
    board(g, f.child(0, 0, 0, Math.PI), 0, 0, 0.1, 1.8, 1.8, SIGN.plaque, 0.9, false, false);
  }
  c.count('lanternRows');
}

/** One shophouse bay between a and b on the ground, facing `face`. */
function shophouse(g: Mesh, a: V, b: V, face: V, col: number, depth = 6, H = 4.6, top = 9) {
  const bk = mul(face, -depth), A = up(a, H), B = up(b, H);
  g.use(0xffffff, T.shop, 0.55);
  let k = g.vert(a, face, 0, 1); g.vert(b, face, 1, 1); g.vert(B, face, 1, 0); g.vert(A, face, 0, 0); g.quadI(k, k + 1, k + 2, k + 3);
  g.use(col, T.facade, 0.18);
  k = g.vert(A, face, 0, 1); g.vert(B, face, 1, 1); g.vert(up(b, top), face, 1, 0); g.vert(up(a, top), face, 0, 0); g.quadI(k, k + 1, k + 2, k + 3);
  g.use(0xe8e0d0).beam(up(add(a, face, 0.1), H), up(add(b, face, 0.1), H), 0.3, 0.35);
  g.beam(up(add(a, face, 0.15), top), up(add(b, face, 0.15), top), 0.4, 0.4);
  g.use(0x9a5a40, T.roof).quad(up(a, top), up(b, top), up(add(b, bk, 0.5), top + 1.8), up(add(a, bk, 0.5), top + 1.8), UP);
  g.quad(up(add(a, bk), top), up(add(b, bk), top), up(add(b, bk, 0.5), top + 1.8), up(add(a, bk, 0.5), top + 1.8), UP);
}

function paifang(c: Ctx, s: number) {
  const f = c.f(0, s), g = c.g(0, s), fr = Fr.at([f.x, f.y, f.z], -f.fx, -f.fz), w = Math.max(f.L, f.R) + 0.9, H = 7.5;
  const roof = (x: number, y: number, hw: number) => {
    g.use(0x3f6a58, T.roof);
    for (const sz of [-1, 1]) {
      g.quad(fr.p(x - hw - 0.8, y, sz * 1.6), fr.p(x + hw + 0.8, y, sz * 1.6), fr.p(x + hw - 0.6, y + 1.6, 0), fr.p(x - hw + 0.6, y + 1.6, 0), fr.dir(0, 1, sz));
      for (const sx of [-1, 1]) g.tri2(fr.p(x + sx * (hw + 0.8), y, sz * 1.6), fr.p(x + sx * (hw + 1.6), y + 0.8, sz * 2), fr.p(x + sx * (hw - 0.2), y + 0.5, sz * 1.1));
    }
    for (const sx of [-1, 1]) g.tri3(fr.p(x + sx * (hw + 0.8), y, -1.6), fr.p(x + sx * (hw + 0.8), y, 1.6), fr.p(x + sx * (hw - 0.6), y + 1.6, 0), fr.dir(sx, 0.5, 0));
    g.use(0x2a3a34).quad(fr.p(x - hw - 0.8, y, -1.6), fr.p(x + hw + 0.8, y, -1.6), fr.p(x + hw + 0.8, y, 1.6), fr.p(x - hw - 0.8, y, 1.6), [0, -1, 0]);
    g.use(0xc8a040).beam(fr.p(x - hw + 0.4, y + 1.65, 0), fr.p(x + hw - 0.4, y + 1.65, 0), 0.3);
  };
  for (const sx of [-1, 1]) {
    g.use(0xa82a1e, T.plain, 0.15).tube(fr.p(sx * w, -0.5, 0), fr.p(sx * w, H + 1.5, 0), 0.45, 0.4, 8);
    g.use(0x9a948a, T.ashlar).post(fr, sx * w, -0.5, 0, 1.4, 1.8, 1.4);
    if (c.room(0, s, -sx, 8) < 6) continue;
    g.use(0xa82a1e, T.plain, 0.15).tube(fr.p(sx * (w + 3.5), -0.5, 0), fr.p(sx * (w + 3.5), H - 1.5, 0), 0.35, 0.3, 8);
    g.use(0x2f5a6a, T.plain, 0.2).box(fr, sx * (w + 1.75), H - 2, 0, 3.5, 0.8, 0.6, true);
    roof(sx * (w + 1.9), H - 1.5, 1.6);
    lantern(g, fr.p(sx * (w + 1.75), H - 3.2, 0), 0.45, 0xf04020, 0.4);
    c.take(fr.p(sx * (w + 1.5), 0, 0), 3);
  }
  g.use(0xa82a1e, T.plain, 0.15).box(fr, 0, H, 0, w * 2, 0.7, 0.7, true);
  g.use(0x2f5a6a, T.plain, 0.2).box(fr, 0, H + 1.1, 0, w * 2, 1.5, 0.5, true);
  g.use(0xc8a040, T.plain, 0.3).box(fr, 0, H + 0.4, 0, w * 2, 0.12, 0.75, true);
  for (const x of [-2.4, 0, 2.4]) { board(g, fr, x, H + 1.1, 0.27, 1.4, 1.4, SIGN.plaque, 1, false, false); board(g, fr.child(x, 0, 0, Math.PI), 0, H + 1.1, 0.27, 1.4, 1.4, SIGN.plaque, 1, false, false); }
  roof(0, H + 1.9, w);
  for (let x = -w + 2; x < w - 1; x += (w * 2 - 4) / 4) lantern(g, fr.p(x, H - 1.1, 0), 0.5, 0xf04020, 0.3);
  c.claim(0, 0, s - 5, s + 5); c.count('pieces');
}

function stall(g: Mesh, f: Fr, col: number) {
  g.use(0x7a5a40, T.slats).post(f, 0, 0, 0, 2.4, 1, 1.2);
  for (const x of [-1.15, 1.15]) g.use(0x3a3030).beam(f.p(x, 1, -0.5), f.p(x, 2.6, -0.5), 0.07);
  g.use(col, T.plain, 0.2).quad2(f.p(-1.4, 2.2, 1.1), f.p(1.4, 2.2, 1.1), f.p(1.4, 2.7, -0.8), f.p(-1.4, 2.7, -0.8));
  g.use(0xd8a050, T.plain, 0.4).post(f, 0, 1, 0, 1.8, 0.25, 0.7);
  g.glow(0xffc070, 1).blob(f.p(0, 2.1, 0.3), 0.15, 0.15, 0.15, 5, 3);
}

function chinatown(c: Ctx) {
  paifang(c, 470);
  paifang(c, 662);
  let i = 0;
  for (let s = 490; s < 650; s += 16) lanternRow(c, s, RED, 8.5, 0, i++ % 2 === 0, 1.8);
  for (let s = 680; s < 862; s += 9) lanternRow(c, s, i++ % 3 ? RED : AMBER, 6.8, 4, false, 1.5);
  for (let s = 872; s < 925; s += 6) lanternRow(c, s, PASTEL, 8, 0, false, 0.9);
  for (let s = 960; s < 1050; s += 14) lanternRow(c, s, PASTEL, 7.5, 6, false, 0.9);
  for (let s = 2210; s < 2290; s += 20) lanternRow(c, s, RED, 8.5, 0, true, 2.2);

  // Food street stalls along Smith Street and the market.
  for (let s = 690; s < 1040; s += 11) for (const side of [1, -1]) {
    if (c.R() < 0.35) continue;
    const f = c.facing(0, s, side, 2.6);
    if (!c.free(f.o, 1.4) || !c.dry(0, s)) continue;
    stall(c.g(0, s), f, [0xb83a2a, 0xd8a030, 0x3a7a6a, 0xc8603a][Math.floor(c.R() * 4)]);
    c.take(f.o, 1.5);
  }

  // Five-foot way: shophouses roofing the arcade shortcut.
  const a = c.t.pathIndex('arcade'), sp = a ? span(c, a, 'arcade') : null;
  if (sp) {
    const back = c.d.paths[a].branch!.side, s0 = sp[0] + 3, s1 = sp[1] - 1, n = Math.max(3, Math.round((s1 - s0) / 5)), L = (s1 - s0) / n, g = c.g(a, s0), H = 5.2, TOP = 9.4;
    for (let k = 0; k < n; k++) {
      const u = s0 + k * L, v = u + L, col = WALLS[k % WALLS.length], f = c.f(a, u + L / 2), face = outDir(f, -back);
      const B0 = c.beside(a, u, back, 0.4), B1 = c.beside(a, v, back, 0.4), F0 = c.beside(a, u, -back, 0.5), F1 = c.beside(a, v, -back, 0.5);
      g.use(0xc8b8a8, T.shop, 0.4);
      let q = g.vert(B0, face, 0, 1); g.vert(B1, face, 1, 1); g.vert(up(B1, H), face, 1, 0); g.vert(up(B0, H), face, 0, 0); g.quadI(q, q + 1, q + 2, q + 3);
      g.use(col, T.facade, 0.2);
      q = g.vert(up(F0, H), face, 0, 1); g.vert(up(F1, H), face, 1, 1); g.vert(up(F1, TOP), face, 1, 0); g.vert(up(F0, TOP), face, 0, 0); g.quadI(q, q + 1, q + 2, q + 3);
      g.use(0x9a8870, T.slats, 0.2).quad(up(B0, H), up(B1, H), up(F1, H), up(F0, H), [0, -1, 0]);
      g.use(0x5a4030).beam(up(B0, H - 0.15), up(F0, H - 0.15), 0.3, 0.35);
      g.use(shade(col, 0.9), T.plain, 0.1).beam(up(B0, 0), up(B0, H), 0.5);
      g.use(shade(col, 1.05), T.plain, 0.15).beam(up(F0, -0.3), up(F0, H), 0.6);
      g.beam(up(F0, H + 0.1), up(F1, H + 0.1), 0.5, 0.5);
      if (k === n - 1) g.beam(up(F1, -0.3), up(F1, H), 0.6);
      const R0 = add(B0, face, -5), R1 = add(B1, face, -5);
      g.use(0x9a5a40, T.roof).quad(up(F0, TOP), up(F1, TOP), up(B1, TOP + 2), up(B0, TOP + 2), UP);
      g.quad(up(R0, TOP), up(R1, TOP), up(B1, TOP + 2), up(B0, TOP + 2), UP);
      g.use(shade(col, 0.8)).quad(R0, R1, up(R1, TOP), up(R0, TOP), mul(face, -1));
      for (const [F, B, R, sg] of [[F0, B0, R0, -1], [F1, B1, R1, 1]] as [V, V, V, number][]) if ((sg < 0 && k === 0) || (sg > 0 && k === n - 1)) {
        const nn: V = [f.fx * sg, 0, f.fz * sg];
        g.use(col).quad(up(F, H), up(R, H), up(R, TOP), up(F, TOP), nn); g.quad(B, R, up(R, H), up(B, H), nn);
        g.tri3(up(F, TOP), up(R, TOP), up(B, TOP + 2), nn);
      }
      lantern(g, c.at(a, u + L / 2, 0, H - 0.7), 0.35, 0xf44a24, 0.4);
    }
    c.count('pieces');
  }
  // A short terrace on the outside of the Kreta Ayer sweep where the ground is open.
  for (const [s, side] of (c.city ? [] : [[1010, 1], [700, -1], [780, 1]]) as [number, number][]) {
    const f = spot(c, s, side, 5, 9, 20);
    if (!f) continue;
    const g = c.g(0, s);
    for (let k = 0; k < 3; k++) shophouse(g, f.p(-7.5 + k * 5, 0, 3), f.p(-2.5 + k * 5, 0, 3), f.z, WALLS[(k + s) % 6]);
    for (const x of [-7.5, 7.5]) g.use(0xb8a890).quad(f.p(x, 0, 3), f.p(x, 0, -3), f.p(x, 9, -3), f.p(x, 9, 3), mul(f.x, Math.sign(x)));
    c.count('pieces');
  }
  // Cast-iron frames through the market hall, in case the hall itself is not drawn.
  const hall = span(c, 0, 'ironhall'), meta = c.d.meta.hall as { landmark?: string } | undefined;
  if (hall && !(meta?.landmark && c.site.landmarks?.includes(meta.landmark))) {
    for (let s = hall[0] + 2; s < hall[1]; s += 8) {
      const g = c.g(0, s), w = c.f(0, s).hw + 0.8, pts = arch(c, 0, s, w, 5, 10);
      g.use(0x4a6a5a).sweep(pts, 0.25, 5);
      g.glow(0xffd090, 1).blob(c.at(0, s, 0, 8), 0.4, 0.4);
      if (s + 8 < hall[1]) { const nx = arch(c, 0, s + 8, c.f(0, s + 8).hw + 0.8, 5, 10); for (let k = 1; k < pts.length - 2; k++) g.use(0x8a6a50, T.roof).quad2(pts[k], pts[k + 1], nx[k + 1], nx[k]); }
    }
    c.count('pieces');
  }
}

// ------------------------------------------------------------------ riverside
interface BridgeMeta { id: string; kind: string; anchor: string; c: [number, number]; d: [number, number]; half: number; width: number; skew?: number }

function bridge(c: Ctx, b: BridgeMeta) {
  const water = c.site.water, [dx, dz] = b.d, skew = b.skew ?? 0, s = c.d.paths[0].anchors[b.anchor] ?? 0;
  const f = new Fr([b.c[0], water, b.c[1]], [-dz + dx * skew, 0, dx + dz * skew], [dx, 0, dz]);
  const W = b.width / 2, g = c.g(0, s);
  // Keep piers outside the racing corridor.
  let lo = Infinity, hi = -Infinity;
  for (let q = s - 70; q <= s + 70; q += 2) for (const sg of [-1, 1]) {
    const p = c.beside(0, q, sg, 2), rx = p[0] - b.c[0], rz = p[2] - b.c[1], across = rz * dx - rx * dz, along = rx * dx + rz * dz - skew * across;
    if (Math.abs(across) < W + 3) { lo = Math.min(lo, along); hi = Math.max(hi, along); }
  }
  if (lo > hi) { lo = -12; hi = 12; }
  if (c.city) {
    const bank = (z: number, sg: number) => { let o = z; for (let k = 0; k < 30; k++) { const q = f.p(0, 0, o); if (!c.isWet(q[0], q[2])) break; o += sg; } return o; };
    lo = Math.min(lo - 3, bank(lo, -1) - 1); hi = Math.max(hi + 3, bank(hi, 1) + 1);
  } else { lo -= 4; hi += 4; }
  const top = 7.2, sof = 5.6, H = Math.max(b.half, Math.max(-lo, hi) + 6), stone = 0xc8c0b0;
  const X = norm(f.x);
  const slab = (x0: number, x1: number) => {
    const cx = (x0 + x1) / 2, w = x1 - x0;
    g.use(stone, T.concrete).box(f, cx, (top + sof) / 2, 0, w, top - sof, H * 2, true);
    g.use(0x55565a, T.asphalt).quad(f.p(x0 + 1.5, top + 0.03, -H), f.p(x1 - 1.5, top + 0.03, -H), f.p(x1 - 1.5, top + 0.03, H), f.p(x0 + 1.5, top + 0.03, H), UP);
    for (const x of [x0 + 0.2, x1 - 0.2]) {
      g.use(0x2e3236).beam(f.p(x, top + 1.1, -H), f.p(x, top + 1.1, H), 0.12);
      for (let z = -H; z <= H; z += 3) g.beam(f.p(x, top, z), f.p(x, top + 1.1, z), 0.12);
    }
    for (let x = x0 + 2; x < x1 - 1; x += 4) g.use(shade(stone, 0.75)).box(f, x, sof - 0.2, (lo + hi) / 2, 0.6, 0.4, hi - lo, true);
    for (const z of [lo + 2, hi - 2]) g.glow(0x6ab0ff, 0.8).box(f, cx, sof - 0.45, z, w - 2, 0.1, 0.3, true);
  };
  if (b.kind === 'concrete' && b.width > 30) { slab(-W, -3); slab(3, W); } else slab(-W, W);
  // Piers, side arches and abutments.
  for (const [z0, sg] of [[lo, -1], [hi, 1]] as [number, number][]) {
    g.use(0xa8a090, T.ashlar).box(f, 0, sof / 2 - 0.5, z0 + sg * 1.5, b.width + 1, sof + 1, 3);
    for (const x of [-W - 0.5, W + 0.5]) g.lathe(f.p(x, -1, z0 + sg * 1.5), [[1.5, 0], [1.5, sof + 0.6], [1.1, sof + 1.2], [0, sof + 1.4]], 10);
    g.box(f, 0, sof / 2 - 0.5, sg * (H + 1), b.width + 1, sof + 1, 4);
    const e = f.p(0, 0, sg * (H + 16)), yb = Math.min(top - 1, c.floor(e[0], e[2]) - water);
    const A = f.p(-W, top, sg * H), B = f.p(W, top, sg * H), C = f.p(W, yb, sg * (H + 16)), D = f.p(-W, yb, sg * (H + 16));
    g.use(0x55565a, T.asphalt).quad(A, B, C, D, UP);
    g.use(0xa8a090, T.ashlar).quad(up(A, -top - 1), up(D, -yb - 1), D, A, mul(X, -1)); g.quad(up(B, -top - 1), up(C, -yb - 1), C, B, X);
    for (const z of [z0 + sg * 1.5, sg * H]) for (const x of [-W + 0.5, W - 0.5]) {
      g.use(0x24282c).tube(f.p(x, top, z), f.p(x, top + 4.5, z), 0.15, 0.1, 5);
      for (const o of [-0.6, 0, 0.6]) g.glow(0xffe0b0, 0.7).blob(f.p(x, top + (o ? 4.3 : 4.8), z + o), 0.3, 0.3, 0.3, 6, 3);
    }
  }
  if (b.kind === 'truss') {
    const N = 12, rise = Math.min(8, (hi - lo) * 0.3), y = (u: number) => top + 0.6 + rise * 4 * u * (1 - u), z = (u: number) => lo + (hi - lo) * u;
    for (const x of [-W + 1.5, 0, W - 1.5]) {
      const pts = Array.from({ length: N + 1 }, (_, i) => f.p(x, y(i / N), z(i / N)));
      for (let i = 0; i < N; i++) {
        g.use(0xe4e0d6, T.concrete).beam(pts[i], pts[i + 1], 1.1, 1.3);
        if (i) g.beam(f.p(x, top, z(i / N)), pts[i], 0.35, 0.45);
      }
      for (const u of [0, 1]) g.use(stone, T.concrete).post(f, x, top - 0.5, z(u), 2, 3, 3);
    }
    for (const i of [4, 6, 8]) g.use(0xe4e0d6).beam(f.p(-W + 1.5, y(i / N), z(i / N)), f.p(W - 1.5, y(i / N), z(i / N)), 0.5, 0.7);
  } else {
    // Shallow haunches under the main span.
    for (const x of [-W, W]) for (const [z0, sg] of [[lo, 1], [hi, -1]] as [number, number][]) {
      g.use(stone, T.concrete);
      const pts = curve(f.p(x, 2.5, z0), f.p(x, sof, z0 + sg * 1), f.p(x, sof, z0 + sg * 7), 5);
      for (let i = 0; i < 5; i++) g.quad2(pts[i], pts[i + 1], [pts[i + 1][0], water + sof + 0.1, pts[i + 1][2]], [pts[i][0], water + sof + 0.1, pts[i][2]]);
    }
    for (const x of [-W - 0.3, W + 0.3]) g.use(0x4e6e34, T.leaves).box(f, x, top - 0.2, 0, 0.8, 0.7, H * 2);
  }
  c.count('pieces');
}

function pile(g: Mesh, p: V, col: number, h = 4.5) {
  g.use(0x4a4038, T.timber).tube(up(p, -1), up(p, h), 0.22, 0.18, 6, true);
  g.use(col).tube(up(p, h - 1.4), up(p, h - 0.4), 0.3, 0.3, 6, true);
  g.glow(0xffd9a0, 0.8).blob(up(p, h + 0.25), 0.25, 0.25, 0.25, 6, 3);
  g.use(col).tri2(up(p, h - 0.1), up(p, h - 0.9 + 0.2), add(up(p, h - 0.4), [1.4, 0, 0.6]));
}

function river(c: Ctx) {
  const meta = (c.d.meta.river ?? {}) as { bridges?: BridgeMeta[]; boats?: [number, number, number][] };
  for (const b of meta.bridges ?? []) bridge(c, b);
  buildPontoons(c);
  (meta.boats ?? []).forEach(([x, z, h], i) => {
    const f = Fr.at([x, c.site.water, z], -Math.sin(h) * (i % 2 ? -1 : 1), -Math.cos(h) * (i % 2 ? -1 : 1));
    if ([-7, 0, 7].some((q) => { const p = f.p(0, 0, q); return c.busy(p[0], p[1], p[2], 2.5) || (c.city && (!c.isWet(p[0], p[2]) || c.walledIn(p))); })) return;
    boat(c.g(0, c.t.locateOn(0, x, c.site.water, z).s), f, 13, 3.6, i % 3 ? 0xb83a2a : 0xd8a030);
    c.count('boats');
  });
  // Marker piles at the slipways and cut mouths; grip cleats on the slipways.
  for (const w of c.d.water) for (const s of [w.s0 + 4, w.s1 - 4]) for (const sg of [-1, 1]) pile(c.g(w.path, s), c.beside(w.path, s, sg, 1.5), sg > 0 ? 0xc8402e : 0x2e8a50, 5.5);
  const st = c.t.strips[0];
  for (let s = 0; s < st.length; s += 3) if (st.style[st.seg(s)] === 'slipway') { const hw = st.hw[st.seg(s)] - 0.6; c.rect(c.g(0, s), 0, s, s + 0.25, -hw, hw, 0x6a665e); }
  for (const P of c.d.paths) if (P.branch) {
    const i = P.samples.findIndex((m) => m.wallL && m.wallR);
    if (i > 0) for (const sg of [-1, 1]) {
      const boost = P.branch.kind === 'boost', q = c.beside(P.index, P.samples[i].s + 6, sg, boost ? 2.5 : 1.4);
      if (!c.busy(q[0], q[1], q[2], 0.3)) pile(c.g(P.index, P.samples[i].s), q, boost ? 0x1aa890 : 0xe0a020);
    }
  }
  // Quayside: parasols and rain trees along the approach.
  for (let s = 560; s < 860; s += 22) for (const side of [1, -1]) {
    const f = spot(c, s + (side > 0 ? 0 : 11), side, 3, 2.5, 6);
    if (!f) continue;
    const g = c.g(0, s);
    if ((s / 22) % 2 < 1) {
      for (const x of [-1.6, 1.6]) {
        const p = f.p(x, 0, 0);
        g.use(0x5a4a3a).tube(p, up(p, 2.8), 0.05, 0.05, 4);
        g.use(x > 0 ? 0xd9682b : 0xe8dcc0).lathe(up(p, 2.2), [[1.7, 0], [0, 0.8]], 8);
        g.use(0x8a7a68).lathe(up(p, 2.19), [[0, 0.8], [1.7, 0]], 8);
        g.use(0x6a5040).lathe(p, [[0.6, 0.7], [0.6, 0.78], [0, 0.78]], 6);
      }
    } else if (!c.city) tree(c, g, f.o, 9);
  }
  for (let s = 10; s < 180; s += 20) for (const side of [1, -1]) { const p = c.beside(0, s, side, 2.5); if (c.free(p, 0.5)) { const f = c.f(0, s); flag(c.g(0, s), c.seat(p), [f.fx, 0, f.fz], c.kit.theme.cloth[Math.floor(s / 20) % 4]); } }
}

// ------------------------------------------------------------------ gardens
function gardens(c: Ctx) {
  const A = c.d.paths[0].anchors, R = c.R;
  buildTrellis(c);
  // Moon gate of the Chinese garden.
  const her = span(c, 0, 'heritage');
  if (her) {
    const s = (A.bulge ?? her[0]) + 46, f0 = spot(c, s, 1, 5, 6, 30) ?? spot(c, s, -1, 5, 6, 30);
    if (f0) {
      const f = toward(f0.o, mix(c.at(0, s - 40), f0.p(0, 0, 30), 0.4)), g = c.g(0, s), r = 2.1, cy = 2.3, hw = 3.4, H = 5.2;
      g.use(0x8a8680, T.paving).post(f, 0, -1.5, 0, 16, 1.8, 5);
      for (const z of [0.3, -0.3]) {
        const n = mul(f.z, Math.sign(z));
        g.use(0xe8e4da, T.plain, 0.12);
        const N = 20;
        for (let i = 0; i < N; i++) {
          const ring = (j: number, out: boolean): V => {
            const t = (j / N) * 6.283, x = Math.cos(t), y = Math.sin(t);
            if (!out) return f.p(x * r, cy + y * r, z);
            const m = Math.min(hw / Math.max(Math.abs(x), 1e-3), (y > 0 ? H - cy : cy) / Math.max(Math.abs(y), 1e-3));
            return f.p(x * m, cy + y * m, z);
          };
          g.quad(ring(i, false), ring(i + 1, false), ring(i + 1, true), ring(i, true), n);
        }
        g.use(0x9a2a22, T.plain, 0.2).sweep(Array.from({ length: 21 }, (_, i): V => f.p(Math.cos((i / 20) * 6.283) * r, cy + Math.sin((i / 20) * 6.283) * r, z)), 0.14, 4);
      }
      for (const sx of [-1, 1]) {
        g.use(0xe8e4da, T.plain, 0.12).post(f, sx * 5.4, 0, 0, 4, 3.4, 0.5);
        g.use(0x3a3e42, T.roof).box(f, sx * 5.4, 3.55, 0, 4.4, 0.35, 1.1, true);
        g.use(0x2a2420).box(f, sx * 5.4, 1.9, 0, 1.3, 1.3, 0.56);
      }
      g.use(0x3a3e42, T.roof).box(f, 0, H + 0.2, 0, hw * 2 + 1, 0.45, 1.4, true);
      for (const sx of [-1, 1]) lantern(g, f.p(sx * 3, 3.6, 0.8), 0.35, 0xff5030);
      c.count('pieces');
    }
  }
  // Timber gateway into the Garden Cut.
  const cut = c.d.paths.find((p) => p.branch?.kind === 'boost');
  if (cut) {
    const i = cut.samples.findIndex((m) => m.wallL && m.wallR && m.s > 5);
    if (i > 0) {
      const s = cut.samples[i].s + 4, g = c.g(cut.index, s), pts = arch(c, cut.index, s, cut.samples[i].halfWidth + 0.8, 4.2, 6.6);
      g.use(c.kit.wood, T.timber).sweep(pts, 0.25, 5);
      g.glow(0xf4b060, 1).sweep(pts.slice(1, -1).map((p) => up(p, -0.3)), 0.08, 4);
      for (const j of [4, 6, 8]) lantern(g, up(pts[j], -1), 0.28, 0xffb050, 0.7);
    }
  }
  // Planting along both verges. The city's own trees fill the ground behind.
  const st = c.t.strips[0];
  let bed = 0;
  for (let s = 4; s < st.length; s += 3.2) for (const side of [1, -1]) {
    const q = s + R() * 2, m = c.sample(0, q);
    if (R() < 0.08) bed = Math.floor(R() * 6);
    if (m.style === 'lakecross' || !(side > 0 ? m.wallL : m.wallR) || c.claimed(0, side, q)) continue;
    const g = c.g(0, q), silver = m.style === 'silverpath';
    const seat = (o: number): V | null => {
      const p = c.beside(0, q, side, o);
      if (c.busy(p[0], p[1], p[2], 1) || (c.city && (c.isWet(p[0], p[2]) || c.walledIn(p)))) return null;
      const fl = c.floor(p[0], p[2]), w = Math.min(10, Math.max(1.2, 1.2 + (p[1] - fl) * 3.5));
      p[1] = c.city ? fl + Math.max(0, p[1] - fl) * Math.max(0, 1 - o / w) - 0.1 : Math.max(fl, p[1] - 0.1 - Math.max(0, o - 4) * 0.12);
      return p;
    };
    if (!silver && R() < 0.9) {
      const p = seat(2.3 + R() * 2.2);
      if (p) shrub(c, g, p, 0.9 + R() * 0.8, R() < 0.7 ? bed : Math.floor(R() * 4));
      // Flowering drifts spill over the planter.
      if (m.style !== 'carousel' && (side > 0 ? c.style(0, q).wallL : c.style(0, q).wallR) === 'planter') {
        const e = c.beside(0, q, side, 0.8, 0.6), f = c.f(0, q), t: V = [f.fx, 0, f.fz], o = outDir(f, side);
        const kind = [LEAF.bloom0, LEAF.bush1, LEAF.bloom1, LEAF.hedge][Math.floor(q / 30 + side + 1) % 4];
        for (let j = 0; j < 3; j++) {
          const w = add(e, t, (j - 1) * 1.1 + R() * 0.4);
          const nn = norm(add(mul(o, -1), UP, 1.2)), k = j === 1 ? LEAF.bush1 : kind;
          g.card(up(w, 0.45), mul(t, 0.85), add([0, 0.6, 0], o, 0.2), k, 0xffffff, nn, 0.75, 0.22);
          g.card(add(up(w, 0.5), o, 0.5), add(mul(o, 0.8), t, 0.3), [0, 0.65, 0], k, 0xffffff, nn, 0.75, 0.22);
        }
      }
    } else if (silver && R() < 0.25) { const p = seat(1.5 + R() * 2); if (p) shrub(c, g, p, 0.7, 3, 0xd0d8e0); }
    if (R() < (silver ? 0.16 : c.city ? 0.07 : 0.18)) {
      const p = seat(5 + R() * 5);
      if (!p || !c.free(p, 2.5) || c.shaded(p, 3)) continue;
      if (silver) palm(c, g, p, 5 + R() * 3, 0xc8e0ff, true);
      else if (m.style === 'heritage' && R() < 0.5) g.use(0x9a968c, T.ashlar).blob(up(p, 1.5), 1.1, 2.4 + R(), 0.9, 7, 5, 0.5, R);
      else if (R() < 0.6) palm(c, g, p, 6 + R() * 4);
      else tree(c, g, p, 6 + R() * 4);
      c.take(p, 3);
    }
  }
}

// ------------------------------------------------------------------ sky route
function skyline(c: Ctx) {
  const A = c.d.paths[0].anchors, WHITE = 0xdcdcd8, DARK = 0x34383e;
  const rib = (g: Mesh, s: number, sg: number, w: number, h: number, reach: number, col: number) => {
    const pts = curve(c.at(0, s, sg * w, -0.3), c.at(0, s + 1, sg * (w + 1.2), h), c.at(0, s + 4, sg * (w - reach), h + 1.2), 8);
    g.use(WHITE).sweep(pts, (i) => 0.45 - i * 0.035, 5);
    g.glow(col, 1).sweep(pts.slice(1).map((p) => up(p, -0.4)), 0.12, 4);
  };
  for (const tr of c.d.transfers) {
    const s = tr.s0 - 4, off = tr.halfWidth + 8, g = c.g(0, s), tops: V[] = [];
    const G = (q: number, o: number, h = 0): V => { const p = c.at(0, q, o); p[1] = Math.min(p[1], c.floor(p[0], p[2])) + h; return p; };
    for (const sg of [-1, 1]) {
      const foot = G(s, sg * off), back = G(s - 20, sg * (off + 2)), top = G(s + 6, sg * (off - 4), 40);
      const mast = curve(foot, G(s - 4, sg * (off + 1), 22), top, 10);
      g.use(DARK).sweep(mast, (i) => 1.6 - i * 0.1, 6);
      g.glow(SIGNALS.boost, 1).sweep(mast.map((p) => add(p, norm(sub(G(s, 0), foot)), 1.5)), 0.2, 4);
      g.use(0x8a9098).beam(back, mast[5], 0.9);
      g.use(c.kit.concrete, T.concrete).post(Fr.at(foot, 0, 1), 0, -1, 0, 6, 3, 6);
      tops.push(top); c.take(foot, 5); c.take(back, 3);
    }
    const mid = mix(tops[0], tops[1], 0.5), hi = curve(tops[0], up(mid, 10), tops[1], 12), lo = curve(up(tops[0], -2.5), up(mid, 7), up(tops[1], -2.5), 12);
    g.use(DARK).sweep(hi, 0.5, 5); g.sweep(lo, 0.4, 5);
    for (let i = 0; i < 12; i++) g.use(0x8a9098).beam(i % 2 ? lo[i] : hi[i], i % 2 ? hi[i + 1] : lo[i + 1], 0.2);
    g.glow(SIGNALS.boost, 1).sweep(lo.map((p) => up(p, -0.5)), 0.22, 4);
    let i = 0;
    for (let q = s - 70; q < s - 26; q += 11, i++) for (const sg of [-1, 1]) rib(c.g(0, q), q, sg, c.f(0, q).hw + 0.8, 5 + i * 0.8, 2.5, SIGNALS.boost);
    c.count('pieces');
  }
  const plan = skyPlan(c.d);
  if (plan) {
    const gl = plan.glide;
    for (const r of plan.routes) {
      const sg = Math.sign(routeAt(r, plan.pick).off) || 1, q = plan.fork + (sg > 0 ? 0.3 : 0.2), s = gl.s0 + q * plan.length;
      const o = c.at(gl.path, s, sg * (gl.halfWidth + 26)); o[1] = flightAt(gl, s) + (sg > 0 ? -6 : 16);
      airship(c.g(gl.path, s), o, c.f(gl.path, s), blend(hex(r.color), 0x909090, 0.3));
      c.count('pieces');
    }
  }
  if (A['hair-b'] !== undefined) portal(c, A['hair-b'] + 55, 11, 0xe4ecff, BOARDS[3]);
  if (A['cross-b'] !== undefined) portal(c, A['cross-b'] - 60, 10.5, 0xe4ecff, BOARDS[1]);
  // Chequered masts closing on the finish.
  for (let i = 0; i < 5; i++) for (const sg of [-1, 1]) {
    const s = c.d.finishS - 62 + i * 12, p = c.beside(0, s, sg, 1.4), g = c.g(0, s);
    if (c.busy(p[0], p[1], p[2], 0.3)) continue;
    const f = toward(p, c.at(0, s - 30));
    g.use(0x8e9294).tube(up(p, -0.3), up(p, 6.6), 0.09, 0.07, 5);
    g.mat(M.chequer, 0xf0f0f0, 0, 0, 0, 0, 2.2).quad2(f.p(0.1, 3.6, 0), f.p(1.1, 3.6, 0), f.p(1.1, 6.3, 0), f.p(0.1, 6.3, 0));
  }
  // Trees around the meadows.
  const md = span(c, 0, 'meadow');
  rooftop(c);
  if (md && !c.city) for (let s = md[0]; s < md[1]; s += 26) for (const sg of [-1, 1]) {
    const f = spot(c, s + c.R() * 10, sg, 10 + c.R() * 10, 3, 6);
    if (f) tree(c, c.g(0, s), f.o, 8 + c.R() * 4);
  }
}

/** Race furniture and planting along the rooftop deck, and the take-off gate at its end. */
function rooftop(c: Ctx) {
  const sp = span(c, 0, 'skypark');
  if (!sp) return;
  const [a, b] = sp, end = b + 2, R = c.R, DARK = 0x2c3036, GOLD = 0xe0a020;
  const face = (s: number) => { const f = c.f(0, s); return Fr.at([f.x, f.y, f.z], -f.fx, -f.fz); };
  // Which side has open deck: the pool lies to the left, the garden to the right.
  for (const sg of [-1, 1]) {
    // Planted margin just outside the balustrade on the garden side, broken into beds.
    if (sg < 0) for (let s = a + 12; s < end - 30; s += 22) {
      const g = c.g(0, s), L = 14, S = Array.from({ length: 8 }, (_, i) => { const q = s + (L * i) / 7, f = c.f(0, q); return { o: c.beside(0, q, sg, 0.5), out: outDir(f, sg), v: q }; });
      extrude(g.use(0x8e8a84, T.concrete), S, [[0, -0.5], [0, 0.55], [1.3, 0.55], [1.3, -0.5]], { caps: true });
      for (let i = 0; i < 9; i++) shrub(c, g, c.beside(0, s + 0.8 + i * 1.55, sg, 1.15, 0.45), 0.75 + R() * 0.3, [0, 1, 2, 3, 4][Math.floor(s / 22) % 5]);
      if (Math.round(s / 22) % 2 === 0 && c.room(0, s + 18, sg, 8) > 4) palm(c, g, c.beside(0, s + 18, sg, 2.2, -0.2), 5 + R() * 2);
    }
    // Ballast blocks where karts touch down.
    const g = c.g(0, a + 5);
    for (let s = a + 2; s < a + 26; s += 2.1) {
      const f = c.f(0, s), fr = Fr.at(c.beside(0, s, sg, 0.75), f.fx, f.fz);
      g.use(Math.round(s / 2.1) % 2 ? 0xd8d6d0 : 0xb8402e, T.foam).post(fr, 0, -0.1, 0, 0.6, 1.0, 2.0);
    }
  }
  // Banners and signal masts.
  let i = 0;
  for (let s = a + 34; s < end - 40; s += 22, i++) for (const sg of [-1, 1]) {
    const p = c.beside(0, s + (sg > 0 ? 0 : 11), sg, 0.7), g = c.g(0, s), f = toward(p, c.at(0, s - 25));
    g.use(0x9a9ea4).tube(up(p, -0.3), up(p, 5.2), 0.07, 0.05, 6);
    g.beam(f.p(0, 5, 0), f.p(1.1, 5, 0), 0.05);
    const col = [0x2f4670, 0xc8402e, 0xe8e4dc, DARK][(i + (sg > 0 ? 1 : 0)) % 4];
    g.use(col).quad2(f.p(0.15, 2.4, 0), f.p(1.05, 2.4, 0.08), f.p(1.05, 4.95, 0), f.p(0.15, 4.95, 0));
    g.use(col === 0xe8e4dc ? 0xc8402e : 0xe8e4dc).quad2(f.p(0.15, 2.8, 0.02), f.p(1.05, 3.3, 0.08), f.p(1.05, 3.6, 0.07), f.p(0.15, 3.1, 0.02));
    g.quad2(f.p(0.15, 2.8, -0.02), f.p(1.05, 3.3, 0.04), f.p(1.05, 3.6, 0.03), f.p(0.15, 3.1, -0.02));
    if (i % 3 === 1 && sg < 0) g.glow(0x40e070, 1).box(f, 0, 5.4, 0, 0.3, 0.4, 0.3, true);
  }
  // Mid-deck gantry.
  const gate = (s: number, H: number, r: typeof SIGN.leap, big: boolean) => {
    const g = c.g(0, s - 1), f = face(s), x = c.f(0, s).hw + 1.1;
    for (const sx of [-1, 1]) {
      truss(g, f.p(sx * x, -0.5, 0), f.p(sx * x, H + 1.2, 0), big ? 1.1 : 0.7, 0xb8bcc2);
      if (big) { truss(g, f.p(sx * x, -0.5, 2.2), f.p(sx * x, H + 1.2, 2.2), 1.1, 0xb8bcc2); for (let y = 2; y < H; y += 3) g.use(0x9a9ea4).beam(f.p(sx * x, y, 0), f.p(sx * x, y + 3, 2.2), 0.12); }
      g.use(GOLD, T.foam).post(f, sx * x, -0.2, 0, 1.4, 1.8, 1.4);
      g.use(0x9a9ea4).beam(f.p(sx * x, H - 2, 0), f.p(sx * (x - 2), H, 0), 0.18);
      for (let k = 0; k < 3; k++) g.glow(SIGNALS.glide, 0.9, 1).box(f, sx * x, 2.6 + k * 1.1, big ? 2.8 : 0.4, 0.7, 0.25, 0.08);
    }
    truss(g, f.p(-x, H + 0.5, 0), f.p(x, H + 0.5, 0), 1.0, 0xb8bcc2);
    if (big) truss(g, f.p(-x, H + 0.5, 2.2), f.p(x, H + 0.5, 2.2), 1.0, 0xb8bcc2);
    const z = big ? 2.85 : 0.65;
    board(g, f, 0, H + 0.5, z, 9, 1.53, r, 0.5);
    for (let k = -2; k <= 2; k++) { g.use(DARK).box(f, k * 1.2, H - 0.5, z - 0.2, 0.9, 0.7, 0.4, true); g.glow(big ? SIGNALS.glide : 0x40e070, 1).box(f, k * 1.2, H - 0.5, z + 0.02, 0.5, 0.4, 0.05); }
  };
  gate(a + 70, 7, BOARDS[0], false);
  gate(end - 16, 9, SIGN.leap, true);
  // Countdown ticks and windsocks toward the lip.
  for (let k = 0; k < 6; k++) {
    const s = end - 110 + k * 15, g = c.g(0, s);
    for (const sg of [-1, 1]) for (let j = 0; j <= Math.min(2, k >> 1); j++) c.rect(g, 0, s + j * 1.6, s + j * 1.6 + 0.8, sg * 2.2, sg * 3.8, 0xd8d4c8);
  }
  for (const sg of [-1, 1]) {
    const p = c.beside(0, end - 4, sg, 1.2), g = c.g(0, end - 4), f = c.f(0, end - 4);
    g.use(0xd8d8d4).tube(up(p, -0.5), up(p, 6), 0.1, 0.07, 6);
    for (let k = 0; k < 5; k++) { const o = (t: number): V => add(up(p, 5.8 - t * 0.5), [f.fx, 0, f.fz], t * 3); g.use(k % 2 ? 0xf0f0f0 : 0xe8602a).tube(o(k / 5), o((k + 1) / 5), 0.45 - k * 0.05, 0.4 - k * 0.05, 8); }
  }
  // Camera platform in a wider pocket.
  for (let s = a + 90; s < end - 60; s += 6) {
    if (c.room(0, s, -1, 10) < 7) continue;
    const g = c.g(0, s), f = c.facing(0, s, -1, 4.5, false);
    for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) g.use(0x9a9ea4).beam(f.p(x, -0.3, z), f.p(x, 5, z), 0.1);
    g.beam(f.p(-1.5, 0, 1.5), f.p(1.5, 3.5, 1.5), 0.07); g.beam(f.p(1.5, 0, -1.5), f.p(-1.5, 3.5, -1.5), 0.07);
    g.use(0x6a6e74, T.steel).box(f, 0, 3.6, 0, 3.4, 0.15, 3.4, true);
    g.use(0x2f4670).box(f, 0, 4.1, 1.6, 3.3, 0.8, 0.05);
    g.use(DARK).box(f, 0, 5, 0.8, 0.4, 0.45, 0.9, true); g.beam(f.p(0, 3.6, 0.8), f.p(0, 4.8, 0.8), 0.08);
    g.use(0xe8e4dc).box(f, 0, 6.2, 0, 3.6, 0.1, 3.6, true);
    for (const x of [-1.5, 1.5]) for (const z of [-1.5, 1.5]) g.use(0x9a9ea4).beam(f.p(x, 5, z), f.p(x, 6.2, z), 0.08);
    break;
  }
  c.count('pieces');
}

function airship(g: Mesh, o: V, f: { fx: number; fz: number }, col: number) {
  const t: V = [f.fx, 0, f.fz], sd = cross(t, UP), L = 20, R = 6, N = 10, S = 12, base = g.n;
  g.use(0xe8e8e4);
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1, r = R * Math.sqrt(Math.max(0, 1 - u * u)) * (1 - u * 0.12);
    for (let j = 0; j <= S; j++) {
      const a = (j / S) * 6.283, n = add(mul(sd, Math.cos(a)), UP, Math.sin(a));
      g.col(Math.abs(Math.sin(a)) < 0.3 || u > 0.75 ? col : 0xe8e8e4);
      g.vert(add(add(o, t, u * L), n, r), norm(add(n, t, u * 0.6)), i * 0.3, j * 0.2);
    }
  }
  g.grid(base, N + 1, S + 1);
  g.use(col);
  for (const d of [UP, [0, -1, 0] as V, sd, mul(sd, -1)]) g.quad2(add(add(o, t, -L * 0.6), d, 3), add(add(o, t, -L * 0.95), d, 1), add(add(o, t, -L), d, 7), add(add(o, t, -L * 0.85), d, 7));
  g.use(0x3a3e44).box(Fr.at(o, t[0], t[2]), 0, -R - 0.6, 2, 2.4, 1.8, 7, true);
  g.glow(col, 1).box(Fr.at(o, t[0], t[2]), 0, -R - 0.6, 2, 2.5, 0.4, 6);
}
