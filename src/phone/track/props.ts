/** Shared trackside furniture: gantries, chevron boards, lamps, stands and planting. */
import { BOARDS, LEAF, SIGN, T, type Rect } from './atlas';
import { edge, pe, walled, type Ctx } from './ctx';
import { add, cross, Fr, M, mix, mul, norm, shade, sub, UP, up, type Mesh, type V } from './mesh';

/** Sign on the +z face of frame f, centred at (x, y). */
export function board(g: Mesh, f: Fr, x: number, y: number, z: number, w: number, h: number, r: Rect, glow = 0.3, flip = false, back = true) {
  if (back) g.use(0x24272b).box(f, x, y, z - 0.08, w + 0.12, h + 0.12, 0.14, true);
  g.sign(f.p(x - w / 2, y - h / 2, z), f.p(x + w / 2, y - h / 2, z), f.p(x + w / 2, y + h / 2, z), f.p(x - w / 2, y + h / 2, z), r, glow, flip);
}

/** Frame at p whose +z faces target. */
export const toward = (p: V, target: V) => Fr.at(p, target[0] - p[0], target[2] - p[2]);

export function truss(g: Mesh, a: V, b: V, w: number, col = 0x9a9ea4) { g.use(col, T.truss, 0, 2 / w).beam(a, b, w); }

/** Lowest point a post at p should reach. */
export const footOf = (c: Ctx, p: V) => { const fl = c.floor(p[0], p[2]); return p[1] - fl > 30 ? p[1] - 0.5 : Math.min(p[1], fl) - 0.3; };

export function gantry(c: Ctx, s: number, finish: boolean) {
  const f = c.f(0, s), g = c.g(0, s), K = c.kit;
  const fr = Fr.at([f.x, f.y, f.z], -f.fx, -f.fz); // +z faces oncoming drivers, so +x is the road's right.
  const L = f.R + 1.3, R = -(f.L + 1.3), H = 7.2;
  const timber = K.id === 'garden' || K.id === 'heritage';
  const body = K.id === 'heritage' ? 0x8e2a20 : K.id === 'garden' ? K.wood : 0x8e939a;
  for (const x of [L, R]) {
    const p = fr.p(x, 0, 0), y0 = footOf(c, p) - f.y;
    if (timber) g.use(body, K.id === 'garden' ? T.timber : T.plain).beam(fr.p(x, y0, 0), fr.p(x, H + 2.4, 0), 0.8);
    else truss(g, fr.p(x, y0, 0), fr.p(x, H + 2.4, 0), 0.9, body);
    g.use(K.concrete, T.concrete).post(fr, x, y0, 0, 1.6, 1.2 - y0, 1.6);
    g.glow(K.accent, 0.8).box(fr, x, H / 2 + 0.5, 0.47, 0.18, H - 1.5, 0.05);
    c.take(p, 2);
  }
  const mid = (L + R) / 2, W = L - R;
  if (timber) g.use(body, K.id === 'garden' ? T.timber : T.plain).box(fr, mid, H + 1.1, 0, W + 0.8, 0.5, 0.6, true);
  else truss(g, fr.p(R, H + 1.1, 0), fr.p(L, H + 1.1, 0), 1.0, body);
  g.use(0x1b1c1f).box(fr, mid, H + 1.1, 0, W - 0.6, 2.3, 1.1, true);
  const r = finish ? SIGN.finish : SIGN.title, bw = Math.min(W - 1.2, finish ? 9 : 17.5), bh = 2.05;
  board(g, fr, mid, H + 1.1, 0.57, bw, bh, r, 0.6, false, false);
  board(g, fr.child(mid, 0, 0, Math.PI), 0, H + 1.1, 0.57, bw, bh, r, 0.6, false, false);
  g.glow(0xe8432a, 0.8).box(fr, mid, H - 0.08, 0, W - 0.6, 0.08, 1.12, true);
  if (!finish) {
    g.use(0x15171a).box(fr, mid, H - 0.75, 0.2, 5.4, 1.3, 0.5, true);
    for (let i = 0; i < 5; i++) for (const y of [-0.48, -1.02]) {
      const x = mid + (i - 2) * 1.02;
      g.mat(M.lamp, 0xffffff, 0, 0, i);
      const q = g.vert(fr.p(x, H + y, 0.47), fr.z);
      for (let k = 0; k <= 8; k++) { const a = (k / 8) * 6.283; g.vert(fr.p(x + Math.cos(a) * 0.23, H + y + Math.sin(a) * 0.23, 0.47), fr.z); }
      for (let k = 0; k < 8; k++) g.face(q, q + 1 + k, q + 2 + k);
    }
  }
  c.claim(0, 0, s - 6, s + 6);
  c.lamp(up([f.x, f.y, f.z], 7), 26, 0.8);
  c.count('gantries');
}

export function buildGantries(c: Ctx) {
  gantry(c, c.d.startS, false);
  if (!c.d.closed) gantry(c, c.d.finishS, true);
}

export function buildChevrons(c: Ctx) {
  for (const P of c.paths) for (const k of P.corners) {
    if (k.turnDeg < 40 || k.radius > 130) continue;
    const calm = c.kit.id === 'garden' || c.kit.id === 'heritage';
    if (calm && k.turnDeg < 60) continue;
    const side = -k.dir, L = k.s1 - k.s0, n = Math.max(2, Math.min(calm ? 3 : 5, Math.round(L / (calm ? 28 : 18))));
    for (let i = 0; i < n; i++) {
      const s = k.s0 + (L * (i + 0.6)) / (n + 0.4);
      if (!c.solid(P.i, s) || c.claimed(P.i, side, s)) continue;
      const m = c.sample(P.i, s), wet = m.kind === 'water';
      if (!walled(m, side) || !c.style(P.i, s).signs) continue;
      const p = c.beside(P.i, s, side, wet ? 1.5 : 0.9);
      if (c.busy(p[0], p[1], p[2], 0.4) || c.walledIn(p)) continue;
      const g = c.g(P.i, s), fr = toward(p, c.at(P.i, s - 32, 0));
      const y = wet ? 1.6 : calm ? 1.8 : 2.0, w = calm ? 2.0 : 2.6, h = w * 0.48;
      for (const x of [-w / 3, w / 3]) g.use(c.kit.dark).beam(fr.p(x, wet ? -1 : -0.3, -0.1), fr.p(x, y, -0.1), 0.1);
      // The cell points right; mirror it for left turns.
      board(g, fr, 0, y, 0, w, h, SIGN.chevron, calm ? 0.4 : 0.6, k.dir > 0);
      c.count('chevrons');
    }
  }
}

// ------------------------------------------------------------ lamps
export interface LampSpot { p: number; s: number; side: number; kind: string; at: V }

/** Lighting truss runs of the night circuit: [from, to, side]. */
const TRUSS: Record<string, [number, number, number][]> = {
  'marina-night': [[4406, 4548, 1], [8, 248, 1], [254, 292, -1], [298, 440, 1], [446, 526, 1], [540, 580, -1], [590, 720, 1], [728, 1016, 1], [1024, 1240, 1], [1246, 1580, 1],
    [1992, 2082, 1], [2088, 2150, -1], [2158, 2400, 1], [2408, 2530, -1], [2536, 2596, -1], [2604, 2784, 1], [2798, 3192, 1], [3208, 3728, -1], [3742, 3818, -1], [3982, 4212, -1]],
};

/** Choose lamp positions and register their light before any geometry is emitted. */
export function planLamps(c: Ctx): LampSpot[] {
  const out: LampSpot[] = [], runs = TRUSS[c.d.id];
  c.ambient = c.kit.id === 'night-circuit' ? 0.45 : 0.35;
  if (runs) for (const [a, b, side] of runs) for (let s = a; s <= b; s += 15) c.lamp(c.at(0, s, side * 3, 9), 30, 0.55);
  for (const P of c.paths) {
    const st = P.st;
    if (runs && P.i === 0) { for (let s = 0; s < st.length; s += 30) if (st.solid[st.seg(s)]) c.lamp(c.at(0, s, 0, 8), 30, 0.25); continue; }
    let k = 0;
    for (let s = 8; s < st.length - 4;) {
      const y = c.style(P.i, s), m = c.sample(P.i, s);
      const step = y.spacing;
      if (y.lamp !== 'none' && c.dry(P.i, s)) {
        const side = k++ % 2 ? 1 : -1, low = y.lamp === 'bollard';
        for (const sd of low ? [1, -1] : [side, -side]) {
          if (!walled(m, sd) || c.claimed(P.i, sd, s)) continue;
          const at = c.beside(P.i, s, sd, low ? 0.6 : 1.4);
          if (c.busy(at[0], at[1], at[2], 0.3) || (!low && c.city && !c.free(at, 0.6))) continue;
          out.push({ p: P.i, s, side: sd, kind: y.lamp, at });
          const gain = y.gain;
          if (low) c.lamp(c.beside(P.i, s, sd, -1.5, 1.5), 11, 0.5 * gain);
          else c.lamp(c.at(P.i, s, sd * m.halfWidth * 0.4, y.lamp === 'lantern' ? 4 : 7), y.lamp === 'lantern' ? 16 : y.lamp === 'tower' ? 34 : 24, (y.lamp === 'tower' ? 0.9 : 0.7) * gain);
          if (!low) break;
        }
      } else if (c.dry(P.i, s)) c.lamp(c.at(P.i, s, 0, 5), 20, 0.4 * y.gain);
      s += y.lamp === 'none' ? 20 : step;
    }
  }
  return out;
}

export function buildLamps(c: Ctx, spots: LampSpot[]) {
  const K = c.kit, warm = K.look.lamp;
  for (const q of spots) {
    const g = c.g(q.p, q.s), f = c.f(q.p, q.s), fr = Fr.at(q.at, -f.fz * q.side, f.fx * q.side), y0 = footOf(c, q.at) - q.at[1];
    switch (q.kind) {
      case 'bollard':
        g.use(K.dark).post(fr, 0, y0, 0, 0.22, 1.25 - y0, 0.22);
        g.glow(warm, 0.9).post(fr, 0, 1.25, 0, 0.2, 0.22, 0.2);
        g.use(K.dark).post(fr, 0, 1.47, 0, 0.26, 0.06, 0.26);
        break;
      case 'lantern':
        g.use(K.id === 'heritage' ? 0x3a2e2c : K.dark).tube(fr.p(0, y0, 0), fr.p(0, 4.6, 0), 0.09, 0.06, 6);
        g.tube(fr.p(0, y0, 0), fr.p(0, 0.7, 0), 0.16, 0.12, 6, true);
        g.sweep([fr.p(0, 4.1, 0), fr.p(0, 4.45, 0.12), fr.p(0, 4.62, 0.45), fr.p(0, 4.6, 0.9)], 0.035, 4);
        lantern(g, fr.p(0, 4.1, 0.85), 0.36, K.id === 'heritage' ? 0xf04a24 : 0xffa850, 0.16);
        break;
      case 'tower':
        g.use(K.metal).tube(fr.p(0, y0, 0), fr.p(0, 14, 0), 0.25, 0.15, 6);
        g.use(K.dark).box(fr, 0, 14, 0.3, 3, 1.4, 0.4, true);
        g.glow(warm, 1).quad(fr.p(-1.4, 13.4, 0.52), fr.p(1.4, 13.4, 0.52), fr.p(1.4, 14.6, 0.52), fr.p(-1.4, 14.6, 0.52), fr.z);
        break;
      default:
        g.use(0x6c7076).tube(fr.p(0, y0, 0), fr.p(0, 8.5, 0), 0.13, 0.08, 5);
        g.beam(fr.p(0, 8.4, 0), fr.p(0, 8.8, 2.4), 0.09);
        g.use(K.dark).box(fr, 0, 8.8, 2.6, 0.4, 0.14, 0.9);
        g.glow(warm, 1).quad(fr.p(-0.18, 8.72, 2.2), fr.p(0.18, 8.72, 2.2), fr.p(0.18, 8.72, 3), fr.p(-0.18, 8.72, 3), [0, -1, 0]);
    }
    c.count('lamps');
  }
  for (const [a, b, side] of TRUSS[c.d.id] ?? []) {
    const n = Math.max(1, Math.round((b - a) / 24)), H = 10;
    let prev: V | null = null, prevS = 0;
    for (let i = 0; i <= n; i++) {
      const s = a + ((b - a) * i) / n, p = c.beside(0, s, side, 1.6);
      if (!c.dry(0, s) || c.busy(p[0], p[1], p[2], 0.5) || c.walledIn(p)) { prev = null; continue; }
      const g = c.g(0, s), top = up(p, H);
      truss(g, [p[0], footOf(c, p), p[2]], top, 0.5);
      if (prev) {
        truss(g, prev, top, 0.6);
        const inward = norm(sub(c.at(0, (s + prevS) / 2, 0, H), mix(prev, top, 0.5)));
        for (let k = 0; k < 4; k++) {
          const q = add(up(mix(prev, top, (k + 0.5) / 4), -0.5), inward, 0.4), t = norm(sub(top, prev));
          const A = add(q, t, -0.7), B = add(q, t, 0.7), dn = add(mul(inward, -0.3), [0, -0.5, 0]);
          g.glow(warm, 1).quad2(add(A, dn), add(B, dn), B, A);
        }
      }
      prev = top; prevS = s;
      c.count('truss');
    }
  }
}

/** Silk lantern centred on p, hung by a cord `cord` metres above its top. */
export function lantern(g: Mesh, p: V, r: number, col: number, cord = 0.15, gain = 1) {
  g.sprite(p, r, 0.95, col, 0, cord / r, gain);
}
/** Paper lantern without fittings. */
export function paperLantern(g: Mesh, p: V, r: number, tall: number, col: number, cord = 0.1, gain = 1) {
  g.sprite(p, r, tall, col, 1, cord / r, gain);
}

// ------------------------------------------------------------ stands
export function stand(c: Ctx, s: number, side: number, L: number, rows: number, roof: boolean, back = 5) {
  const K = c.kit, depth = rows * 0.85;
  // Try nearby spots until the footprint is clear.
  for (const ds of [0, 20, -20, 40, -40]) {
    const m = s + ds;
    if (!c.dry(0, m)) continue;
    const fr = c.facing(0, m, side, back, false);
    const fl = c.floor(fr.o[0], fr.o[2]);
    if (Math.abs(fr.o[1] - fl) > 6 || c.isWet(fr.o[0], fr.o[2])) continue;
    // Beside a raised deck the stand rides on its own scaffold.
    const raised = fr.o[1] - fl > 1.5;
    fr.o[1] = raised ? fr.o[1] - 0.8 : Math.min(fr.o[1], fl + 0.5);
    const ok = [-0.5, -0.25, 0, 0.25, 0.5].every((u) => [0, -depth / 2, -depth].every((z) => c.free(fr.p(u * L, 0, z), 2)));
    if (!ok) continue;
    const g = c.g(0, m), hl = L / 2, y0 = 1.2, rise = 0.45, top = y0 + rows * rise;
    if (raised) {
      const dn = fl - fr.o[1] - 0.5;
      g.use(0x50555c, T.truss, 0, 0.7);
      g.quad(fr.p(-hl, dn, 0), fr.p(hl, dn, 0), fr.p(hl, -1, 0), fr.p(-hl, -1, 0), fr.z);
      g.quad(fr.p(-hl, dn, -depth), fr.p(hl, dn, -depth), fr.p(hl, -1, -depth), fr.p(-hl, -1, -depth), mul(fr.z, -1));
      for (const x of [-hl, hl]) g.quad(fr.p(x, dn, 0), fr.p(x, dn, -depth), fr.p(x, -1, -depth), fr.p(x, -1, 0), mul(fr.x, Math.sign(x)));
    }
    g.use(0x3a3e44).quad(fr.p(-hl, -1, 0), fr.p(hl, -1, 0), fr.p(hl, y0, 0), fr.p(-hl, y0, 0), fr.z);
    const nb = Math.max(1, Math.floor(L / 9));
    for (let i = 0; i < nb; i++) board(g, fr, -hl + ((i + 0.5) * L) / nb, y0 / 2 + 0.1, 0.03, L / nb - 0.2, 0.95, K.id === 'garden' ? (i % 2 ? SIGN.grove : SIGN.grove2) : BOARDS[(i + Math.floor(s)) % 8], 0.3, false, false);
    // Stepped tiers.
    const tiers = Math.max(2, Math.round(rows / 3));
    for (let i = 0; i < tiers; i++) {
      const za = (-depth * i) / tiers, zb = (-depth * (i + 1)) / tiers, ya = y0 + ((top - y0) * i) / tiers, yb = y0 + ((top - y0) * (i + 1)) / tiers;
      g.use(0xffffff, T.crowd, c.night ? 0.12 : 0, 1.3);
      const n = norm(add(fr.z, UP, 1.2)), b0 = g.n, u = L / 4.6;
      g.vert(fr.p(-hl, ya, za), n, 0, 0.5); g.vert(fr.p(hl, ya, za), n, u, 0.5); g.vert(fr.p(hl, yb + 0.5, zb + 0.4), n, u, 0); g.vert(fr.p(-hl, yb + 0.5, zb + 0.4), n, 0, 0);
      g.quadI(b0, b0 + 1, b0 + 2, b0 + 3);
      g.use(K.theme.seat).quad(fr.p(-hl, yb + 0.5, zb + 0.4), fr.p(hl, yb + 0.5, zb + 0.4), fr.p(hl, yb, zb), fr.p(-hl, yb, zb), UP);
    }
    g.use(0x50555c, T.truss, 0, 0.7);
    for (const x of [-hl, hl]) g.quad(fr.p(x, -1, 0), fr.p(x, -1, -depth), fr.p(x, top + 1, -depth), fr.p(x, y0 + 0.6, 0), mul(fr.x, Math.sign(x)));
    g.quad(fr.p(-hl, -1, -depth), fr.p(hl, -1, -depth), fr.p(hl, top + 1.2, -depth), fr.p(-hl, top + 1.2, -depth), mul(fr.z, -1));
    if (roof) {
      const H = top + 4.5;
      for (let x = -hl; x <= hl + 0.1; x += L / Math.max(1, Math.round(L / 12))) {
        g.use(0x8a8e94).beam(fr.p(x, 0, -depth), fr.p(x, H, -depth), 0.35);
        g.beam(fr.p(x, H - 0.2, -depth), fr.p(x, H + 0.8, 1), 0.25, 0.4);
      }
      g.use(K.theme.roof).quad(fr.p(-hl - 0.5, H + 1.1, 1.2), fr.p(hl + 0.5, H + 1.1, 1.2), fr.p(hl + 0.5, H + 0.1, -depth - 0.5), fr.p(-hl - 0.5, H + 0.1, -depth - 0.5), UP);
      g.use(shade(K.theme.roof, 0.6)).quad(fr.p(-hl - 0.5, H + 1.0, 1.2), fr.p(hl + 0.5, H + 1.0, 1.2), fr.p(hl + 0.5, H, -depth - 0.5), fr.p(-hl - 0.5, H, -depth - 0.5), [0, -1, 0]);
      g.use(K.theme.cloth[0]).quad(fr.p(-hl - 0.5, H + 0.4, 1.2), fr.p(hl + 0.5, H + 0.4, 1.2), fr.p(hl + 0.5, H + 1.2, 1.2), fr.p(-hl - 0.5, H + 1.2, 1.2), fr.z);
      if (c.night) g.glow(K.look.lamp, 0.9).quad(fr.p(-hl, H + 0.3, 1.1), fr.p(hl, H + 0.3, 1.1), fr.p(hl, H + 0.42, 1.1), fr.p(-hl, H + 0.42, 1.1), fr.z);
    }
    for (let x = -hl; x <= hl; x += depth) c.take(fr.p(x, 0, -depth / 2), depth * 0.7);
    c.claim(0, side, m - hl, m + hl);
    c.count('stands');
    return true;
  }
  return false;
}

export function buildStands(c: Ctx) {
  for (const q of c.kit.dressing.stands ?? []) {
    if (q.path && q.path !== 'main') continue;
    stand(c, c.loc(0, q.at), q.side === 'left' ? 1 : -1, q.length ?? 48, q.rows ?? 10, q.roof ?? true, (q.setback ?? 3) + 2);
  }
}

// ------------------------------------------------------------ planting and small props
const CROWNS = [LEAF.crown0, LEAF.crown1, LEAF.crown2, LEAF.crown3];
const pick = <X>(c: Ctx, l: readonly X[]) => l[Math.floor(c.R() * l.length)];

/** A clump of leaf cards around c, shaded as one rounded mass. */
export function clump(c: Ctx, g: Mesh, o: V, r: number, cells: readonly number[], n = 5, tint = 0xffffff, flat = 0.8, centre: V = o) {
  const R = c.R;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + R(), e = (R() - 0.3) * 1.1;
    const d: V = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    const p = add(o, [d[0] * r * 0.45, d[1] * r * 0.45 * flat, d[2] * r * 0.45]);
    const face = norm([d[0], d[1] * 0.6 + 0.25, d[2]]), right = norm(cross(UP, face)), upv = cross(face, right), k = r * (0.75 + R() * 0.3);
    const nrm = norm(add(sub(p, centre), UP, r * 0.5));
    g.card(p, mul(right, k), mul(upv, k * flat), pick(c, cells), shade(tint, 0.8 + R() * 0.25), nrm, 0.65);
  }
}

export function tree(c: Ctx, g: Mesh, p: V, h = 8, tint = 0xffffff) {
  const R = c.R, r = h * 0.42, fork = add(p, [(R() - 0.5) * 0.6, h * 0.38, (R() - 0.5) * 0.6]), mid = up(p, h * 0.7);
  g.use(0x5e5246).tube(up(p, -0.5), fork, h * 0.035, h * 0.026, 6);
  const a0 = R() * 6.28, cells = [pick(c, CROWNS), pick(c, CROWNS)];
  for (let i = 0; i < 5; i++) {
    const a = a0 + i * 1.57 + R() * 0.5, o = i === 4 ? 0 : r * (0.5 + R() * 0.2);
    const q = add(p, [Math.cos(a) * o, h * (i === 4 ? 0.82 : 0.62 + R() * 0.12), Math.sin(a) * o]);
    g.use(0x5e5246).tube(fork, q, h * 0.02, h * 0.008, 4);
    clump(c, g, q, r * 0.62, cells, 5, tint, 0.75, add(mid, UP, -r * 0.4));
  }
}

export function palm(c: Ctx, g: Mesh, p: V, h = 7, tint = 0xffffff, fan = false) {
  const R = c.R, lean: V = fan ? [0, 0, 0] : [(R() - 0.5) * 1.4, 0, (R() - 0.5) * 1.4], top = add(up(p, h), lean);
  g.use(fan ? 0x6e665c : 0x8a7e6e).sweep([up(p, -0.4), add(up(p, h * 0.35), lean, 0.15), add(up(p, h * 0.7), lean, 0.55), top], (i) => (fan ? 0.34 : 0.22) * (1.15 - i * 0.12), 7);
  if (!fan) g.use(0x5a7a40).tube(up(top, -1.2), up(top, 0.2), 0.2, 0.16, 6);
  else g.use(0x5a5046).tube(up(top, -0.8), up(top, 0.3), 0.36, 0.25, 6);
  const L = g.cut ?? g, n = fan ? 14 : 11;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + R() * 0.3, tier = i / n, e = fan ? 1.1 - tier * 1.5 : 0.9 - tier * 1.3;
    const dir: V = [Math.cos(a), 0, Math.sin(a)], sd: V = [-dir[2], 0, dir[0]];
    if (fan) {
      const d: V = [dir[0] * Math.cos(e), Math.sin(e), dir[2] * Math.cos(e)], stem = add(top, d, 1.3);
      g.use(0x7a8478).wire(top, stem, 0.04);
      const tilt = norm(add(d, UP, 0.2));
      g.card(add(stem, tilt, 0.8), mul(norm(add(sd, UP, (R() - 0.5) * 0.6)), 1.15), mul(tilt, 1.1), LEAF.fan, shade(tint, 0.85 + R() * 0.2), norm(add(d, UP, 0.8)), 0.8);
      continue;
    }
    // Arched frond folded along its rib.
    const len = 3.2 + R() * 0.8, cell = i % 2 ? LEAF.frond : LEAF.frond2, u0 = (cell % 4) / 4 + 0.004, v0 = Math.floor(cell / 4) / 4 + 0.004, w = 0.242;
    L.mat(0, shade(tint, 0.8 + R() * 0.25));
    const base = L.n, S = 4;
    for (let k = 0; k <= S; k++) {
      const t = k / S, out = Math.cos(e) * len * t + 0.1, y = Math.sin(e) * len * t - 1.6 * t * t;
      const m = add(add(top, dir, out), UP, y), nrm = norm(add(dir, UP, 1.2)), v = v0 + w * (1 - t);
      L.ao = 0.6 + 0.4 * t;
      L.vert(add(add(m, sd, -0.75), UP, -0.3), nrm, u0, v); L.vert(m, nrm, u0 + w / 2, v); L.vert(add(add(m, sd, 0.75), UP, -0.3), nrm, u0 + w, v);
    }
    L.ao = 1;
    for (let k = 0; k < S; k++) for (let j = 0; j < 2; j++) { const q = base + k * 3 + j; L.tri(q, q + 1, q + 4); L.tri(q, q + 4, q + 3); }
  }
}

const BEDS = [[LEAF.bush0, LEAF.bush1], [LEAF.bush1, LEAF.broad], [LEAF.fern, LEAF.broad], [LEAF.grass, LEAF.bush1], [LEAF.bloom0, LEAF.bush0], [LEAF.bloom1, LEAF.bush1]];
export function shrub(c: Ctx, g: Mesh, p: V, r = 1, kind = Math.floor(c.R() * BEDS.length), tint = 0xffffff) {
  clump(c, g, up(p, r * 0.45), r, BEDS[kind % BEDS.length], 4, tint, 0.85, up(p, -r * 0.3));
}

export function tent(g: Mesh, f: Fr, w = 5, col = 0xe8e4dc, trim = 0xc83a2a) {
  const h = w / 2;
  for (const x of [-h, h]) for (const z of [-h, h]) g.use(0x8a8e94).beam(f.p(x, 0, z), f.p(x, 2.6, z), 0.08);
  const C = [f.p(-h, 2.6, -h), f.p(h, 2.6, -h), f.p(h, 2.6, h), f.p(-h, 2.6, h)], apex = f.p(0, 2.6 + w * 0.4, 0);
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4], o = sub(mix(a, b, 0.5), f.p(0, 2.6, 0));
    g.use(col).tri3(a, b, apex, add(o, UP, 2)); g.use(shade(col, 0.6)).tri3(a, b, apex, [0, -1, 0]);
    g.use(trim).quad2(up(a, -0.35), up(b, -0.35), b, a);
  }
  g.use(shade(col, 0.9)).quad2(f.p(-h, 0, -h), f.p(h, 0, -h), f.p(h, 2.6, -h), f.p(-h, 2.6, -h));
  g.use(trim).post(f, 0, 0, h * 0.5, w * 0.7, 1, 0.6);
}

export function flag(g: Mesh, p: V, dir: V, col: number, h = 6) {
  g.use(0x9a9ea4).tube(up(p, -0.3), up(p, h), 0.05, 0.04, 4);
  const a = up(p, h - 0.1), b = add(a, dir, 0.9);
  g.use(col, T.plain, 0.15).quad2(up(a, -2.6), up(b, -2.4), b, a);
}

/** Find a free spot beside the main road near s. */
export function spot(c: Ctx, s: number, side: number, out: number, r: number, reach = 30): Fr | null {
  for (let k = 0; k <= reach; k += 6) for (const ds of k ? [k, -k] : [0]) {
    const q = s + ds;
    if (!c.dry(0, q)) continue;
    const f = c.f(0, q), p = pe(f, side * (edge(f, side) + out + r));
    const fl = c.floor(p[0], p[2]);
    if (Math.abs(fl - p[1]) > 4 || c.isWet(p[0], p[2])) continue;
    p[1] = fl;
    if (!c.free(p, r)) continue;
    c.take(p, r);
    return Fr.at(p, -f.fz * side, f.fx * side);
  }
  return null;
}
