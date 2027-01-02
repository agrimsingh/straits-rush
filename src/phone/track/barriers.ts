/** Barriers along every collision wall of the compiled track. */
import type { Wall } from '../../sim/track/types';
import { BOARDS, LEAF, SIGN, T, TILE_M } from './atlas';
import { v3, type Ctx } from './ctx';
import { add, dist, M, mix, norm, shade, sub, up, type Mesh, type V } from './mesh';
import { SIGNALS, type Barrier } from './style';

/** Calmer form of the traversal signal. */
export const RIDE = 0xa89cc8;

export interface St { o: V; out: V; s: number; v: number }

/** Extrude a profile of [outward, up] pairs along stations. */
export function extrude(g: Mesh, S: { o: V; out: V; v: number }[], prof: [number, number][], o: { caps?: boolean; ao?: number; fit?: number } = {}) {
  if (S.length < 2) return;
  const k = g.mode === M.tile ? g.scale / TILE_M[g.tile] : g.scale;
  let acc = 0;
  for (let e = 0; e + 1 < prof.length; e++) {
    const [x0, y0] = prof[e], [x1, y1] = prof[e + 1], dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
    // Profiles run up the inner face and over the top, so the outward normal is (-dy, dx).
    const nx = -dy / l, ny = dx / l, base = g.n;
    for (const q of S) {
      const n: V = [q.out[0] * nx, ny, q.out[2] * nx];
      g.ao = o.ao !== undefined && y0 < 0.3 ? o.ao : 1;
      g.vert(add(up(q.o, y0), q.out, x0), n, q.v * k, o.fit ? 1 - y0 / o.fit : -acc * k);
      g.ao = 1;
      g.vert(add(up(q.o, y1), q.out, x1), n, q.v * k, o.fit ? 1 - y1 / o.fit : -(acc + l) * k);
    }
    g.grid(base, S.length, 2);
    acc += l;
  }
  if (o.caps && prof.length > 2) for (const [q, r] of [[S[0], S[1]], [S[S.length - 1], S[S.length - 2]]]) {
    const n = norm(sub(q.o, r.o)), P = prof.map(([x, y]) => g.vert(add(up(q.o, y), q.out, x), n, x * k, y * k));
    for (let i = 1; i + 1 < P.length; i++) g.face(P[0], P[i], P[i + 1]);
  }
}

export function stations(c: Ctx, w: Wall): St[] {
  const pts = w.points.map(v3), sg = w.side < 0 ? 1 : -1, out: St[] = [];
  let v = 0, near = w.s0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const t = norm([b[0] - a[0], 0, b[2] - a[2]]);
    if (i) v += dist(pts[i], pts[i - 1]);
    // Inward normal is (tz, -tx) * sg.
    const o: V = [-t[2] * sg, 0, t[0] * sg];
    let s = w.s0;
    if (w.side !== 0) { s = c.t.locateOn(w.path, pts[i][0], pts[i][1], pts[i][2], near).s; near = s; }
    out.push({ o: pts[i], out: o, s, v });
  }
  return out;
}

export function simplify(S: St[], max = 10): St[] {
  if (S.length < 3) return S;
  const out = [S[0]];
  let a = 0;
  while (a < S.length - 1) {
    let b = a + 1;
    while (b < S.length - 1 && S[b + 1].v - S[a].v <= max) {
      const A = S[a], B = S[b + 1];
      let ok = true;
      for (let m = a + 1; m <= b; m++) if (dist(S[m].o, mix(A.o, B.o, (S[m].v - A.v) / (B.v - A.v || 1))) > 0.06) { ok = false; break; }
      if (!ok) break;
      b++;
    }
    out.push(S[b]); a = b;
  }
  return out;
}

export function every(S: St[], step: number, fn: (q: St, i: number) => void) {
  const L = S[S.length - 1].v - S[0].v, n = Math.max(1, Math.round(L / step));
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const v = S[0].v + (L * i) / n;
    while (j < S.length - 2 && S[j + 1].v < v) j++;
    const A = S[j], B = S[j + 1], t = Math.min(1, Math.max(0, (v - A.v) / (B.v - A.v || 1)));
    fn({ o: mix(A.o, B.o, t), out: norm(mix(A.out, B.out, t)), s: A.s, v }, i);
  }
}

/** Stretches of the night circuit with debris fencing. */
const FENCED: Record<string, [number, number][]> = { 'marina-night': [[4370, 4600], [0, 915], [3738, 3822], [3976, 4217], [1986, 2790]] };

export function buildBarriers(c: Ctx) {
  const fenced = FENCED[c.d.id];
  for (const w of c.d.walls) {
    if (w.invisible || w.points.length < 2) continue;
    const P = c.paths[w.path], st = P.st;
    const S = stations(c, w);
    if (S[S.length - 1].v < 0.3) continue;
    if (w.rideable) { rideWall(c, w, S); continue; }
    if (w.side === 0) { draw(c, c.g(w.path, w.s0), S, 'foam', 0, 0); c.count('walls'); continue; }
    const keyAt = (q: St, r: St): string | null => {
      const m = mix(q.o, r.o, 0.5), i = st.seg(c.t.locateOn(w.path, m[0], m[1], m[2], q.s).s), kind = st.kind[i];
      if (kind === 'water') return 'water';
      if (!st.solid[i]) return kind === 'gap' ? 'rail' : null;
      const y = P.style[i], hit = w.side > 0 ? P.hitL[i] : P.hitR[i];
      let b: Barrier = w.side > 0 ? y.wallL : y.wallR;
      if (b === 'own') return null;
      if (hit && (b === 'wall' || b === 'fence' || (b === 'rail' && c.kit.id === 'river')) && (y.impact === 'foam' || y.impact === 'tyre')) b = y.impact;
      if (fenced && w.path === 0 && (b === 'wall' || b === 'fence')) b = fenced.some(([a, e]) => q.s >= a && q.s <= e) ? 'fence' : 'wall';
      return b;
    };
    let a = 0, cur = keyAt(S[0], S[1]);
    for (let i = 1; i < S.length; i++) {
      const k = i < S.length - 1 ? keyAt(S[i], S[i + 1]) : '#';
      const split = i < S.length - 1 && c.chunkOf(c.t.toMain(w.path, S[i].s)) !== c.chunkOf(c.t.toMain(w.path, S[a].s));
      // Ignore very short changes of style.
      if (k === cur && !split) continue;
      if (!split && k !== '#' && cur !== 'water' && k !== 'water' && k && cur && S[i].v - S[a].v < 6) continue;
      const part = S.slice(a, i + 1), g = c.g(w.path, S[a].s + 0.5), y = c.style(w.path, S[a].s + 0.5);
      if (cur === 'water') floats(c, g, part, w);
      else if (cur) {
        const i0 = st.seg(S[a].s), drop = Math.min(3, Math.max(0.3, P.lift[i0]));
        draw(c, g, part, cur as Barrier, y.strip, drop, y.under === 'bank' || y.under === 'skirt' || P.lift[i0] < 3.5);
      }
      a = i; cur = k;
    }
    c.count('walls');
  }
  // Crash cushions on the noses between diverging roads.
  for (const N of c.t.noses) {
    const kind = c.sample(N.paths[0], N.s[0] + 2).kind;
    if (kind === 'water') continue;
    const g = c.g(N.paths[0], N.s[0]);
    for (let i = 1; i < Math.min(N.stations.length, 9); i += 1) {
      const q = N.stations[i], r = Math.min(0.7, Math.max(0.35, q.half));
      if (i % 2 === 0 && r < 0.5) continue;
      g.mat(M.hazard, 0xf0b020).lathe([q.x, q.y - 0.1, q.z], [[r, 0], [r, 1.0], [r * 0.8, 1.15], [0, 1.15]], 8);
    }
    const q = N.stations[1];
    g.glow(SIGNALS.caution, 1, 2).blob([q.x, q.y + 1.5, q.z], 0.18, 0.18);
    g.use(c.kit.dark).tube([q.x, q.y + 1, q.z], [q.x, q.y + 1.4, q.z], 0.04, 0.04, 4);
    c.count('noses');
  }
}

function draw(c: Ctx, g: Mesh, raw: St[], b: Barrier, strip: number, drop: number, grounded = true) {
  const K = c.kit, S = simplify(raw), foot = grounded ? -Math.min(drop, 1.5) - 0.2 : -0.4;
  const lit = (h: number, x = -0.02, w = 0.07) => { if (strip && c.night) extrude(g.glow(strip, 0.75), S, [[x, h], [x, h + w]]); };
  const studs = (h: number, step = 8) => { if (strip && c.night) every(raw, step, (q) => { const p = add(up(q.o, h), q.out, -0.03), t: V = [-q.out[2] * 0.25, 0, q.out[0] * 0.25]; g.glow(strip, 1).quad(sub(p, t), add(p, t), up(add(p, t), 0.1), up(sub(p, t), 0.1), [-q.out[0], 0, -q.out[2]]); }); };
  switch (b) {
    case 'wall': case 'fence': case 'hoarding': {
      extrude(g.use(K.concrete, T.concrete), S, [[0, foot], [0, 0.25], [0.15, 0.45], [0.2, 1.05], [0.45, 1.05], [0.5, foot]], { caps: true, ao: 0.7 });
      if (b !== 'wall' || K.id === 'night-circuit' || K.id === 'skyline') boards(g, raw, 0.42, 1.0, 0.1, K.id === 'garden');
      studs(0.28, 10);
      if (b === 'fence') {
        g.use(0x6a6e72);
        every(raw, 6, (q) => { const p = add(q.o, q.out, 0.35); g.beam(up(p, 1), up(p, 4), 0.09); g.beam(up(p, 4), add(up(p, 4.8), q.out, -0.7), 0.08); });
        for (const [x, h] of [[0.35, 2.0], [0.35, 3.0], [0.35, 4.0], [-0.35, 4.8]]) extrude(g.use(0x55595d), S, [[x, h], [x, h + 0.035]]);
      }
      break;
    }
    case 'foam': {
      const [A, B] = K.theme.foam;
      let i = 0, prev: St | null = null;
      every(raw, 6, (q) => {
        if (prev) extrude(g.use(i++ % 2 ? B : A, T.foam), [prev, q], [[0, -0.2], [0, 1.0], [0.1, 1.1], [0.8, 1.1], [0.8, foot]], { caps: true, fit: 1.1 });
        prev = q;
      });
      studs(0.85, 6);
      break;
    }
    case 'tyre':
      extrude(g.use(0x4a4a4c, T.tyres), S, [[0.05, -0.1], [0.05, 1.0], [0.7, 1.0], [0.7, foot]], { caps: true, fit: 1.0 });
      extrude(g.use(K.theme.foam[0]), S, [[0, 0.3], [0, 0.8]]);
      studs(0.85, 8);
      break;
    case 'glass':
      extrude(g.use(K.dark), S, [[0, -0.3], [0, 0.2], [0.2, 0.2], [0.2, -0.3]]);
      extrude(g.mat(M.glass, 0x5a7078, 0, 0.1), S, [[0.1, 0.2], [0.1, 1.1]]);
      extrude(g.mat(M.glass, 0x5a7078, 0, 0.1), S, [[0.12, 1.1], [0.12, 0.2]]);
      extrude(g.use(0xb0b4b8), S, [[0.06, 1.08], [0.06, 1.15], [0.16, 1.15], [0.16, 1.08]]);
      every(raw, 5, (q) => g.use(0x8a8e92).beam(add(q.o, q.out, 0.11), add(up(q.o, 1.1), q.out, 0.11), 0.06));
      lit(0.08);
      break;
    case 'cable': {
      // Open balustrade: stone kerb, steel posts and tensioned cables.
      extrude(g.use(0xa8a49c, T.concrete), S, [[0, -0.4], [0, 0.28], [0.05, 0.32], [0.4, 0.32], [0.4, -0.4]], { caps: true, ao: 0.75 });
      extrude(g.use(0x2e3238), S, [[-0.02, 0.1], [-0.02, 0.2]]);
      extrude(g.use(0xb8bcc0), S, [[0.14, 1.1], [0.14, 1.17], [0.26, 1.17], [0.26, 1.1], [0.14, 1.1]]);
      for (const h of [0.5, 0.65, 0.8, 0.95]) { extrude(g.use(0x8a8e92), S, [[0.2, h], [0.2, h + 0.025]]); extrude(g, S, [[0.21, h + 0.025], [0.21, h]]); }
      every(raw, 2, (q, i) => {
        const p = add(q.o, q.out, 0.2);
        g.use(0x9a9ea4).tube(up(p, 0.3), up(p, 1.12), 0.045, 0.045, 5);
        if (i % 4 === 0) g.glow(strip || 0xffd890, 0.7).tube(up(p, 0.98), up(p, 1.06), 0.055, 0.055, 5);
      });
      break;
    }
    case 'own': break;
    case 'rail': {
      const col = K.id === 'heritage' ? 0x3c4a42 : K.id === 'river' ? 0x34393e : K.id === 'garden' ? 0x8a6a78 : 0x7c8288;
      extrude(g.use(K.stone, T.concrete), S, [[0, foot], [0, 0.3], [0.3, 0.3], [0.3, foot]], { caps: true, ao: 0.75 });
      extrude(g.use(col), S, [[0.1, 1.02], [0.1, 1.12], [0.2, 1.12], [0.2, 1.02]]);
      extrude(g.use(col), S, [[0.13, 0.62], [0.13, 0.68]]);
      extrude(g.use(col), S, [[0.17, 0.68], [0.17, 0.62]]);
      every(raw, 2.5, (q) => g.use(col).beam(add(up(q.o, 0.3), q.out, 0.15), add(up(q.o, 1.05), q.out, 0.15), 0.07));
      lit(0.95, 0.09, 0.06);
      break;
    }
    case 'timber':
      extrude(g.use(K.wood, T.timber), S, [[0.05, 0.85], [0.05, 1.0], [0.22, 1.0], [0.22, 0.85]]);
      extrude(g.use(shade(K.wood, 0.85), T.timber), S, [[0.08, 0.45], [0.08, 0.58], [0.16, 0.58]]);
      extrude(g.use(shade(K.wood, 0.7), T.timber), S, [[0, -0.3], [0, 0.18], [0.25, 0.18]]);
      every(raw, 2.5, (q) => g.use(shade(K.wood, 0.8)).beam(add(up(q.o, foot), q.out, 0.2), add(up(q.o, 1.05), q.out, 0.2), 0.14));
      lit(0.78, 0.05, 0.06);
      break;
    case 'hedge': case 'planter': {
      const h = b === 'hedge' ? 1.2 : 0.95;
      extrude(g.use(K.stone, T.ashlar), S, [[0, foot], [0, 0.45], [0.2, 0.45]], { ao: 0.7 });
      extrude(g.use(0x2e3e24, T.leaves), simplify(raw, 5), [[0.2, 0.4], [0.25, h - 0.3], [0.5, h - 0.12], [1.0, h - 0.12], [1.3, h - 0.35], [1.4, foot]], { caps: true });
      extrude(g.use(shade(K.stone, 1.1), T.concrete), S, [[-0.03, 0.4], [-0.03, 0.48], [0.25, 0.48]]);
      every(raw, 1.1, (q, i) => {
        const t: V = [-q.out[2], 0, q.out[0]], R = c.R, r = 0.75 + R() * 0.3, bloom = R() < 0.12;
        const cell = bloom ? (R() < 0.5 ? LEAF.bloom0 : LEAF.bloom1) : i % 2 ? LEAF.hedge : LEAF.bush0;
        const n = norm([-q.out[0] * 0.6, 0.8, -q.out[2] * 0.6]);
        g.card(add(up(q.o, h - 0.25 + R() * 0.12), q.out, 0.45 + R() * 0.3), [t[0] * r, 0, t[2] * r], add([0, r * 0.62, 0], q.out, 0.25), cell, 0xe0e0d8, n);
        if (i % 2) g.card(add(up(q.o, h - 0.1), q.out, 0.85), [t[0] * r, 0, t[2] * r], [q.out[0] * 0.6, 0.15, q.out[2] * 0.6], LEAF.bush1, 0xd0d0c8);
      });
      studs(0.25, 6);
      break;
    }
    case 'quay':
      extrude(g.use(K.stone, T.ashlar), S, [[0, foot - 1], [0, 0.7], [0.5, 0.7], [0.5, foot - 1]], { caps: true, ao: 0.7 });
      extrude(g.use(shade(K.stone, 1.15), T.concrete), S, [[-0.03, 0.7], [-0.03, 0.85], [0.55, 0.85], [0.55, 0.7]]);
      every(raw, 12, (q) => g.use(0x2a2c2e).lathe(add(up(q.o, 0.85), q.out, 0.25), [[0.16, 0], [0.12, 0.3], [0.18, 0.38], [0, 0.42]], 6));
      studs(0.5, 8);
      break;
    case 'hull':
      extrude(g.use(0x5a504a, T.hull), S, [[0, -0.5], [0, 1.6], [0.3, 1.6], [0.3, -1.5]], { caps: true, ao: 0.7 });
      extrude(g.mat(M.hazard, 0xd8a020), S, [[-0.02, 1.35], [-0.02, 1.6]]);
      break;
    case 'kerb':
      extrude(g.use(K.stone, T.concrete), S, [[0, foot], [0, 0.22], [0.35, 0.22], [0.35, foot]], { caps: true });
      every(raw, 5, (q) => {
        const p = add(q.o, q.out, 0.18);
        g.use(K.dark).tube(up(p, 0.2), up(p, 0.85), 0.1, 0.09, 6, true);
        if (c.night && strip) g.glow(strip, 0.9).tube(up(p, 0.62), up(p, 0.74), 0.105, 0.105, 6);
      });
      lit(0.08, -0.02, 0.06);
      break;
    default: { const never: never = b; return never; }
  }
}

/** Sponsor boards on the inner face, in blocks of one brand. */
function boards(g: Mesh, S: St[], y0: number, y1: number, x: number, garden: boolean) {
  const L = S[S.length - 1].v - S[0].v;
  if (L < 12) return;
  const pts: St[] = [];
  every(S, 6.5, (q) => pts.push(q));
  for (let i = 0; i + 1 < pts.length; i++) {
    const blk = Math.floor(pts[i].v / 40);
    if (blk % 3 === 2) continue;
    const A = pts[i], B = pts[i + 1], r = garden ? (blk % 2 ? SIGN.grove : SIGN.grove2) : BOARDS[(blk * 5 + 3) % BOARDS.length];
    const a = add(up(A.o, y0), A.out, x + 0.02), b = add(up(B.o, y0), B.out, x + 0.02), a1 = add(up(A.o, y1), A.out, x + 0.08), b1 = add(up(B.o, y1), B.out, x + 0.08);
    // Read left to right from the road.
    const t = sub(b, a), right = t[2] * A.out[0] - t[0] * A.out[2] > 0;
    if (right) g.sign(a, b, b1, a1, r, 0.25); else g.sign(b, a, a1, b1, r, 0.25);
  }
}

function rideWall(c: Ctx, w: Wall, raw: St[]) {
  const g = c.g(w.path, w.s0), S = simplify(raw, 6), H = w.height;
  g.mat(M.ride, RIDE); g.e0 = H;
  const base = g.n;
  for (const q of S) { const n: V = [-q.out[0], 0, -q.out[2]]; g.vert(q.o, n, q.v, 0); g.vert(up(q.o, H), n, q.v, H); }
  g.grid(base, S.length, 2);
  extrude(g.use(c.kit.dark), S, [[0, -1.5], [0, 0]]);
  extrude(g.use(c.kit.dark), S, [[-0.05, H], [-0.05, H + 0.15], [0.5, H + 0.15], [0.5, -1.5]]);
  for (const [q, r] of [[S[0], S[1]], [S[S.length - 1], S[S.length - 2]]]) g.use(c.kit.dark).quad(q.o, add(q.o, q.out, 0.5), add(up(q.o, H), q.out, 0.5), up(q.o, H), sub(q.o, r.o));
  every(raw, 10, (q) => { g.use(c.kit.metal).beam(add(up(q.o, H * 0.8), q.out, 0.5), add(q.o, q.out, 3), 0.25); });
  const e = S[0];
  g.use(c.kit.dark).tube(add(e.o, e.out, 0.3), add(up(e.o, H + 1), e.out, 0.3), 0.25, 0.2, 6, true);
  g.glow(RIDE, 0.8, 1).tube(add(up(e.o, 0.3), e.out, 0.02), add(up(e.o, H + 0.8), e.out, 0.02), 0.1, 0.1, 4);
  c.claim(w.path, w.side, w.s0 - 10, w.s1 + 5);
  c.lamp(add(up(S[S.length >> 1].o, 4), S[0].out, -3), 25, 0.5);
  c.count('wallRides');
}

/** Lane floats and marker buoys along the edges of water corridors. */
function floats(c: Ctx, g: Mesh, raw: St[], w: Wall) {
  const col = w.side > 0 ? 0xc8402e : 0xe0a828;
  const lane = c.d.water.find((q) => q.path === w.path)?.marker === 'lane';
  // A continuous boom shows exactly where the corridor ends.
  let prev: St | null = null;
  every(raw, lane ? 4 : 6, (q, i) => {
    if (prev) extrude(g.use(i % 2 ? col : 0xe8e4da, T.plain, c.night ? 0.35 : 0), [prev, q], [[0, -0.1], [0.05, 0.18], [0.3, 0.22], [0.4, -0.1]]);
    prev = q;
  });
  every(raw, lane ? 24 : 18, (q) => buoy(g, add(q.o, q.out, 0.5), col, c.night));
  c.count('waterEdges');
}

export function buoy(g: Mesh, p: V, col: number, lit: boolean, k = 1) {
  g.use(col).lathe(p, [[0.45 * k, -0.2], [0.5 * k, 0.3 * k], [0.3 * k, 0.7 * k]], 7);
  g.use(0xeeeeee).lathe(p, [[0.3 * k, 0.7 * k], [0.22 * k, 1.0 * k]], 7);
  g.use(col).lathe(p, [[0.22 * k, 1.0 * k], [0.12 * k, 1.4 * k], [0, 1.45 * k]], 7);
  g.glow(col, lit ? 1 : 0.5, 2).blob(up(p, 1.6 * k), 0.16 * k, 0.16 * k, 0.16 * k, 5, 3);
}
