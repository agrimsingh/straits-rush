/** Driving surface, shoulders, kerbs, verges and the structure under raised decks. */
import { clamp } from '../../sim/track/math';
import { makeFrame, type Frame, type Strip } from '../../sim/track/surface';
import { T, TILE_M } from './atlas';
import { edge, normalAt, outDir, pe, px, walled, type Ctx, type PathInfo } from './ctx';
import { add, DECAL, Fr, M, shade, up, type Mesh, type V } from './mesh';
import type { Style, Under } from './style';

/** Road sits a hair above the simulated surface so city ground at the same height stays under it. */
export const LIFT = 0.03;

/** Split a path into runs of segments sharing a key, cut at chunk borders. Calls fn(key, i0, i1) with i1 exclusive. */
export function runs<K>(c: Ctx, P: PathInfo, key: (i: number) => K | null, fn: (k: K, i0: number, i1: number) => void, split = true) {
  const st = P.st;
  let cur: K | null = null, a = 0;
  for (let i = 0; i <= st.segs; i++) {
    const k = i < st.segs ? key(i) : null;
    if (cur !== null && (k !== cur || (split && c.chunkOf(st.mainS[i] ?? 0) !== c.chunkOf(st.mainS[a])))) { fn(cur, a, i); cur = null; }
    if (cur === null) { cur = k; a = i; }
  }
}

/** Cross-sections to keep between i0 and i1 so the mesh stays within a few centimetres of the surface. */
export function thin(P: PathInfo, i0: number, i1: number, max = 10, tol = 0.025): number[] {
  const st = P.st, out = [i0], lim = Math.max(1, Math.round(max / st.sp));
  const pt = (i: number, sg: number) => { const j = st.ix(i), d = sg * st.hw[j]; return [st.x[j] + st.fz[j] * d, st.y[j] + st.g[j] * d, st.z[j] - st.fx[j] * d]; };
  let a = i0;
  while (a < i1) {
    let b = a + 1;
    const A = [pt(a, 1), pt(a, -1)];
    while (b < i1 && b - a < lim && !P.cut[st.ix(b)] && !P.cut[st.ix(b + 1)]) {
      const e = b + 1, B = [pt(e, 1), pt(e, -1)];
      let ok = true;
      for (let m = a + 1; m < e && ok; m++) {
        const t = (m - a) / (e - a);
        for (let q = 0; q < 2 && ok; q++) {
          const Q = pt(m, q ? -1 : 1);
          for (let k = 0; k < 3; k++) if (Math.abs(Q[k] - (A[q][k] + (B[q][k] - A[q][k]) * t)) > (k === 1 ? tol : tol * 2)) { ok = false; break; }
        }
      }
      if (!ok) break;
      b = e;
    }
    out.push(b); a = b;
  }
  return out;
}

export const frameOf = (st: Strip, i: number, f: Frame = makeFrame()) => (i >= st.segs ? st.frameAt(st.segs - 1, 1, f) : st.frameAt(i, 0, f));
const gAt = (c: Ctx, P: PathInfo, i: number) => c.mesh(P.st.mainS[P.st.ix(i)] + 0.01);

export function buildRoad(c: Ctx) {
  for (const P of c.paths) {
    const st = P.st;
    runs(c, P, (i) => (!st.solid[i] ? null : st.kind[i] === 'water' ? 'water' : `${P.style.indexOf(P.style[i])}:${P.lanes[i]}`), (k, a, b) => {
      if (k === 'water') water(c, P, a, b); else surface(c, P, a, b);
    });
    for (const side of [1, -1]) { kerbs(c, P, side); verge(c, P, side); dropEdge(c, P, side); }
    structure(c, P);
    if (P.i > 0) mouths(c, P);
  }
}

function surface(c: Ctx, P: PathInfo, a: number, b: number) {
  const st = P.st, y = P.style[a], g = gAt(c, P, a), rows = thin(P, a, b, c.night ? 7.5 : 10), f = makeFrame();
  // Floating decks sit clear of the water they lie in.
  const lift = LIFT - (P.i > 0 && y.under !== 'float' && y.under !== 'hull' ? 0.012 : 0);
  const cols = y.finish === 3 ? 4 : 6;
  const emit = (part: number) => {
    const base = g.n, k = part === 0 ? cols : 1;
    for (const i of rows) {
      frameOf(st, i, f);
      const j = st.ix(i), nrm = normalAt(st, f);
      let lo = part === 0 ? -f.hw : part > 0 ? f.hw : -f.R, hi = part === 0 ? f.hw : part > 0 ? f.L : -f.hw;
      if (P.cut[j]) { lo = clamp(lo, P.lo[j], P.hi[j]); hi = clamp(hi, P.lo[j], P.hi[j]); }
      g.e0 = part === 0 ? f.hw : f.hw + 0.6; g.e1 = part === 0 && P.line ? P.line[j] ?? 0 : 60;
      for (let q = 0; q <= k; q++) {
        const d = lo + ((hi - lo) * q) / k, p = px(f, d, lift);
        g.v(p[0], p[1], p[2], nrm[0], nrm[1], nrm[2], d, i * st.sp);
      }
    }
    g.grid(base, rows.length, k + 1);
  };
  g.mat(M.road, y.surf.col, y.surf.tile, 0, y.marks | (y.finish << 3), P.lanes[a]);
  emit(0);
  let shL = false, shR = false;
  for (const i of rows) { const j = st.ix(i); if (st.shL[j] > 0.02) shL = true; if (st.shR[j] > 0.02) shR = true; }
  g.mat(M.road, y.shoulder.col, y.shoulder.tile, 0, 0, 1);
  if (shL) emit(1);
  if (shR) emit(-1);
  c.count('roadM', Math.round((b - a) * st.sp));
}

function water(c: Ctx, P: PathInfo, a: number, b: number) {
  if (c.site.hostWater) return;
  const st = P.st, g = gAt(c, P, a), rows = thin(P, a, b, 15, 0.1), f = makeFrame(), base = g.n;
  g.mat(M.water + DECAL, c.kit.water, 0, 0, 1);
  for (const i of rows) {
    frameOf(st, i, f);
    const j = st.ix(i), lo = P.cut[j] ? P.lo[j] : -f.R, hi = P.cut[j] ? P.hi[j] : f.L;
    g.e0 = Math.max(f.L, f.R);
    for (const d of [lo, (lo + hi) / 2, hi]) { const p = px(f, d, 0.02); g.v(p[0], p[1], p[2], 0, 1, 0, d, i * st.sp); }
  }
  g.grid(base, rows.length, 3);
}

function kerbs(c: Ctx, P: PathInfo, side: number) {
  const st = P.st, K = side > 0 ? P.kerbL : P.kerbR;
  runs(c, P, (i) => {
    const y = P.style[i];
    if (!st.solid[i] || y.kerb === 'none' || !walled(P.S[i], side) || P.cut[i]) return null;
    if (y.kerb === 'race' && !K[i]) return null;
    if (y.kerb === 'city' && (side > 0 ? st.shL[i] : st.shR[i]) < 0.3 && !K[i]) return null;
    return y.kerb;
  }, (kind, a, b) => {
    if ((b - a) * st.sp < 8) return;
    const g = gAt(c, P, a), city = kind === 'city', w = city ? 0.35 : 1.1, h = city ? 0.1 : 0.06;
    g.mat(M.kerb + DECAL, c.kit.theme.kerb[0], 0, 0, 0, city ? 10 : 20);
    const rows = thin(P, a, b, 7.5), base = g.n, f = makeFrame();
    rows.forEach((i, r) => {
      frameOf(st, i, f);
      const sh = edge(f, side) - f.hw, o = sh >= w ? f.hw + w : f.hw - 0.05, n = normalAt(st, f);
      const taper = r === 0 || r === rows.length - 1 ? 0.2 : 1, inner = o - w * (0.4 + 0.6 * taper);
      for (const [d, up_, u] of [[inner, 0.005, 0], [inner + (o - inner) * 0.6, h * taper, 0.6], [o, 0.01, 1]]) {
        const p = px(f, side * d, LIFT + up_);
        g.v(p[0], p[1], p[2], n[0], n[1], n[2], u, i * st.sp);
      }
    });
    g.grid(base, rows.length, 3);
    c.count('kerbs');
  });
}

/** Ground laid outside street-level edges, closing the step down to the ground around the road. */
function verge(c: Ctx, P: PathInfo, side: number) {
  const st = P.st, city = c.city;
  const width = (i: number) => {
    const m = P.S[i], y = P.style[i], run = side > 0 ? m.runoffL : m.runoffR;
    if (!st.solid[i] || m.kind === 'water' || m.kind === 'interior') return 0;
    if (run > 0) return run;
    if (y.under === 'float' || y.under === 'hull' || y.under === 'none' || y.under === 'own' || P.cut[i] === 2) return 0;
    if (!walled(m, side)) return city && P.lift[i] < 2.5 ? 1 : 0;
    if (P.lift[i] > 3.2 || P.lift[i] < -1.5) return 0;
    if (!city) return y.verge;
    // Inside the city only a margin is needed to meet its ground.
    return y.under === 'bank' ? 7 : Math.min(y.verge || 1.5, 2.5);
  };
  runs(c, P, (i) => (width(i) > 0 ? P.style[i].vergeSurf.col * 100 + Math.round(width(i)) : null), (_k, a, b) => {
    const y = P.style[a], W = width(a), g = gAt(c, P, a), f = makeFrame(), rows = thin(P, a, b, city ? 5 : 10, 0.08);
    const run = (side > 0 ? P.S[a].runoffL : P.S[a].runoffR) > 0, open = !walled(P.S[a], side) && !run;
    const sf = run ? y.shoulder : open ? y.surf : y.vergeSurf, k = 1 / TILE_M[sf.tile], grass = sf.tile === T.lawn;
    g.use(open ? shade(sf.col, 0.85) : sf.col, sf.tile);
    const base = g.n;
    for (const i of rows) {
      frameOf(st, i, f);
      const j = st.ix(i), e = P.cut[j] ? Math.abs(side > 0 ? P.hi[j] : P.lo[j]) : edge(f, side), p0 = pe(f, side * e, LIFT - (open ? 0.01 : 0.04));
      let w = W;
      const fl0 = c.floor(...xz(pe(f, side * (e + 1.5))));
      if (city && !run) w = open ? 0.8 : clamp(1.2 + (p0[1] - fl0) * (grass ? 3.5 : 1.5), 1.2, grass ? W + 3 : W + 2);
      // Stop short of any other road and of water.
      for (let q = 1; q <= w + 0.1; q += 1) {
        const p = pe(f, side * (e + q));
        if (c.under(p[0], p[1], p[2], 4, (o, s) => o !== P.i || Math.abs(st.delta(s * st.sp, f.s)) > 40)) { w = q - 1; break; }
        if (city && !run && c.isWet(p[0], p[2])) { w = Math.min(w, Math.max(0.3, q - 1)); break; }
      }
      w = Math.max(w, 0.3);
      const p1 = pe(f, side * (e + w * 0.45)), p2 = pe(f, side * (e + w));
      const fl = c.floor(p2[0], p2[2]);
      if (city && !run) {
        const wet = c.isWet(p2[0], p2[2]);
        if (wet) { p1[1] = p0[1] - 0.3; p2[0] = p1[0]; p2[2] = p1[2]; p2[1] = fl - 0.5; }
        else { p2[1] = fl - 0.12; p1[1] = p0[1] + (p2[1] - p0[1]) * (grass ? 0.3 : 0.55); }
      } else {
        p1[0] = p2[0]; p1[2] = p2[2]; p1[1] = p0[1] - (run ? 0 : 0.02);
        if (!run && w === W) p1[1] = Math.max(Math.min(p1[1], fl + 0.05), p1[1] - 1.2);
        const q = pe(f, side * (e + w + (w < W ? 0.2 : 2.5)));
        p2[0] = q[0]; p2[2] = q[2]; p2[1] = Math.min(p1[1], Math.max(fl, p1[1] - 4)) - 0.3;
      }
      const o = outDir(f, side), sl = clamp((p0[1] - p2[1]) / w, -1, 1.5), nrm: V = [o[0] * sl * 0.6, 0.9, o[2] * sl * 0.6], v = i * st.sp * k;
      g.ao = 0.75; g.vert(p0, nrm, 0, v);
      g.ao = 0.95; g.vert(p1, nrm, w * 0.45 * k, v);
      g.ao = city ? 0.95 : 0.7; g.vert(p2, nrm, w * k, v);
    }
    g.ao = 1;
    g.grid(base, rows.length, 3);
  });
}
const xz = (p: V): [number, number] => [p[0], p[2]];

/** Unwalled fall-off edges get a hazard lip and marker studs. */
function dropEdge(c: Ctx, P: PathInfo, side: number) {
  const st = P.st;
  runs(c, P, (i) => {
    const m = P.S[i];
    if (!st.solid[i] || m.kind === 'water' || walled(m, side)) return null;
    const e = side > 0 ? m.edgeL : m.edgeR, run = side > 0 ? m.runoffL : m.runoffR;
    return e === 'drop' || (e === 'verge' && !run) ? 1 : null;
  }, (_k, a, b) => {
    const g = gAt(c, P, a);
    g.mat(M.hazard + DECAL, 0xe8b020);
    c.drape(g, P.i, a * st.sp, b * st.sp, (f) => side * (edge(f, side) - 0.5), (f) => side * edge(f, side), { h: LIFT + 0.01 });
    for (let s = a * st.sp + 2; s < b * st.sp; s += 6) {
      const f = c.f(P.i, s), p = px(f, side * (edge(f, side) - 0.15), LIFT);
      g.glow(0xff8a1a, 0.9, 1).box(Fr.at(p, f.fx, f.fz), 0, 0.06, 0, 0.2, 0.12, 0.5);
    }
    c.count('dropEdges');
  });
}

function underOf(c: Ctx, P: PathInfo, i: number): Under | null {
  const st = P.st;
  if (!st.solid[i] || st.kind[i] === 'water') return null;
  const u = P.style[i].under, l = P.lift[i];
  if (u === 'none' || u === 'own') return null;
  if (u === 'float' || u === 'hull' || u === 'trestle') return u;
  if (c.city) {
    // Verges cover the low edges; what stands clear of them gets a body.
    const wet = c.isWet(st.x[i], st.z[i]);
    if (wet) return l > 2.5 || st.kind[i] === 'bridge' ? (u === 'steel' ? 'steel' : 'piers') : 'skirt';
    if (l > 3.2) return u === 'steel' ? 'steel' : 'piers';
    return l > 2.4 ? 'skirt' : null;
  }
  if (u === 'bank') return 'bank';
  if (l > 3.5) return u === 'steel' ? 'steel' : 'piers';
  if (l > 0.25 || st.kind[i] === 'bridge' || (u === 'skirt' && st.kind[i] === 'deck')) return l > 2.5 && u === 'steel' ? 'steel' : 'skirt';
  return null;
}

function structure(c: Ctx, P: PathInfo) {
  const st = P.st, K = c.kit;
  runs(c, P, (i) => (P.cut[i] === 2 ? null : underOf(c, P, i)), (u, a, b) => {
    const g = gAt(c, P, a), rows = thin(P, a, b, 10, 0.06), f = makeFrame();
    const y: Style = P.style[a];
    const raised = u === 'piers' || u === 'steel' || u === 'trestle';
    if (y.wallL === 'own') { c.count('structures'); return; }
    const depth = u === 'piers' ? 1.3 : u === 'steel' ? 0.8 : u === 'trestle' ? 0.35 : u === 'float' ? 0.6 : 1;
    const col = u === 'steel' ? K.metal : u === 'trestle' ? shade(K.wood, 0.8) : u === 'float' ? 0x3a3e42 : u === 'hull' ? 0x4a4440 : u === 'bank' ? y.vergeSurf.col : shade(K.concrete, 0.9);
    const tile = u === 'steel' ? T.plain : u === 'trestle' ? T.timber : u === 'hull' ? T.hull : u === 'bank' ? y.vergeSurf.tile : u === 'float' ? T.plain : T.concrete;
    const k = 1 / TILE_M[tile];
    const span = (i: number): [number, number] => { const j = st.ix(i); return P.cut[j] ? [P.lo[j], P.hi[j]] : [-f.R, f.L]; };
    for (const side of [1, -1]) {
      g.use(col, tile);
      const base = g.n;
      for (const i of rows) {
        frameOf(st, i, f);
        const [lo, hi] = span(i), d = side > 0 ? hi : lo, o = outDir(f, side), top = px(f, d, LIFT - 0.005);
        const fl = c.floor(top[0], top[2]);
        let bot: V, mid: V;
        if (raised) { mid = up(top, -depth); bot = u === 'piers' ? add(up(top, -depth - 0.5), o, -1.8) : up(top, -depth - 0.01); }
        else if (u === 'bank') { mid = add(up(top, -0.1), o, 0.6); bot = add(top, o, clamp((top[1] - fl) * 2, 1, 6)); bot[1] = Math.min(top[1] - 0.2, fl - 0.3); }
        else if (u === 'float') { mid = up(top, -0.25); bot = add([top[0], Math.min(top[1] - 0.5, c.site.water - 0.4), top[2]], o, -0.2); }
        else { mid = up(top, -0.3); bot = [top[0], Math.min(top[1] - 0.4, fl - 0.5), top[2]]; }
        const n: V = u === 'bank' ? [o[0] * 0.5, 0.86, o[2] * 0.5] : o, s = i * st.sp * k;
        g.ao = 1; g.vert(top, n, s, 0);
        g.ao = 0.9; g.vert(mid, n, s, (top[1] - mid[1]) * k);
        g.ao = 0.6; g.vert(bot, raised ? [o[0] * 0.5, -0.86, o[2] * 0.5] : n, s, (top[1] - bot[1]) * k);
      }
      g.ao = 1;
      g.grid(base, rows.length, 3);
    }
    if (raised) {
      g.use(shade(col, 0.7), tile);
      const base = g.n, inset = u === 'piers' ? 1.8 : 0, dn = u === 'piers' ? depth + 0.5 : depth;
      for (const i of rows) {
        frameOf(st, i, f);
        const [lo, hi] = span(i);
        for (const d of [lo + inset, hi - inset]) g.vert(px(f, d, -dn), [0, -1, 0], d * k, i * st.sp * k);
      }
      g.grid(base, rows.length, 2);
      supports(c, P, g, u, a, b, dn);
    }
    c.count('structures');
  });
  // Close the ends of decks at gaps and open ends.
  for (let i = 0; i <= st.segs; i++) {
    const here = i < st.segs ? !!st.solid[i] && st.kind[i] !== 'water' : st.closed ? !!st.solid[0] : false;
    const prev = i > 0 ? !!st.solid[i - 1] && st.kind[i - 1] !== 'water' : st.closed ? !!st.solid[st.segs - 1] : false;
    if (here === prev || (P.i > 0 && (i === 0 || i === st.segs))) continue;
    const j = here ? i : i - 1, nb = here ? i - 1 : i;
    if (P.style[Math.min(j, st.n - 1)].under === 'own') continue;
    if (nb >= 0 && nb < st.segs && st.kind[nb] === 'water') continue;
    const f = frameOf(st, i), g = gAt(c, P, Math.min(j, st.segs - 1)), n: V = here ? [-f.fx, 0, -f.fz] : [f.fx, 0, f.fz];
    const u = P.style[Math.min(j, st.n - 1)].under, dn = u === 'none' ? 0.4 : Math.min(1.6, Math.max(0.5, P.lift[st.ix(i)]));
    g.use(shade(K.concrete, 0.8), T.concrete).quad(px(f, -f.R, -dn), px(f, f.L, -dn), px(f, f.L, LIFT), px(f, -f.R, LIFT), n);
    if (st.kind[st.ix(nb)] === 'gap') {
      g.mat(M.hazard + DECAL, 0xe8b020);
      const s = i * st.sp;
      c.drape(g, P.i, here ? s : s - 1.2, here ? s + 1.2 : s, -f.hw, f.hw, { h: LIFT + 0.01 });
      c.count('gapEdges');
    }
  }
}

function supports(c: Ctx, P: PathInfo, g: Mesh, u: Under, a: number, b: number, dn: number) {
  const st = P.st, K = c.kit, pitch = u === 'piers' ? 28 : u === 'steel' ? 16 : 8;
  const first = Math.ceil((a * st.sp) / pitch) * pitch;
  for (let s = first; s < b * st.sp; s += pitch) {
    const i = st.seg(s);
    if (P.cut[i]) continue;
    const f = c.f(P.i, s), W = f.L + f.R, mid = (f.L - f.R) / 2, top = px(f, mid, -dn), fl = c.floor(top[0], top[2]), H = top[1] - fl;
    if (H < 1) continue;
    const fr = Fr.at([top[0], top[1], top[2]], f.fx, f.fz);
    const cols = W > 13 ? [-0.28, 0.28] : u === 'piers' ? [0] : [-0.32, 0.32];
    const feet = cols.map((q) => px(f, mid + q * W, -dn));
    // Never drop a pier onto a road below.
    if (feet.some((p) => c.busy(p[0], fl, p[2], 1.5, 2, H - 1.5))) continue;
    const lowY = Math.min(...feet.map((p) => p[1]));
    if (u === 'piers') {
      g.use(shade(K.concrete, 0.85), T.concrete);
      g.box(Fr.at([top[0], lowY, top[2]], f.fx, f.fz), 0, -0.3, 0, W * 0.72, 1.2, 2, true);
      for (const p of feet) g.tube([p[0], fl - 1, p[2]], [p[0], lowY - 0.8, p[2]], W > 13 ? 1.0 : 1.2, W > 13 ? 1.0 : 1.2, 8);
    } else if (u === 'steel') {
      g.use(K.metal);
      g.beam(up(px(f, -f.R + 0.3, -dn), -0.2), up(px(f, f.L - 0.3, -dn), -0.2), 0.4, 0.5);
      for (const p of feet) g.beam([p[0], fl - 0.5, p[2]], p, 0.4);
      if (H > 4 && feet.length === 2) {
        const [p, q] = feet, m = Math.max(fl, lowY - 7);
        g.beam([p[0], m, p[2]], up(q, -0.5), 0.15); g.beam([q[0], m, q[2]], up(p, -0.5), 0.15);
      }
    } else {
      g.use(shade(K.wood, 0.7), T.timber);
      g.beam(fr.p(-W / 2, -0.15, 0), fr.p(W / 2, -0.15, 0), 0.3, 0.3);
      for (const p of feet) g.beam([p[0], fl - 1, p[2]], p, 0.3);
    }
    c.count('supports');
  }
}

/** Fill slivers between a branch and its parent where the walls were opened. */
function mouths(c: Ctx, P: PathInfo) {
  const st = P.st, f = makeFrame();
  for (const side of [1, -1]) {
    let prev: [V, V] | null = null;
    for (let i = 0; i < st.n; i++) {
      const j = Math.min(i, st.segs - 1), m = P.S[j];
      let cur: [V, V] | null = null;
      if (st.solid[j] && st.kind[j] !== 'water' && !walled(m, side) && P.cut[i] !== 2) {
        frameOf(st, i, f);
        const e = edge(f, side), p = px(f, side * e);
        if (!c.under(p[0], p[1], p[2], 1.5, (o) => o < P.i)) {
          const h = c.under(p[0], p[1], p[2], 1.5, (o, s) => o < P.i && c.t.strips[o].kind[s] !== 'water', 8);
          if (h) {
            const o = c.t.strips[h.path], q = o.frame(c.t.locateOn(h.path, p[0], p[1], p[2], h.i * o.sp).s, makeFrame());
            const sg = Math.sign(h.d) || 1;
            cur = [px(f, side * (e - 0.5), LIFT - 0.03), px(q, sg * (edge(q, sg) - 0.5), LIFT - 0.03)];
          }
        }
      }
      if (prev && cur) {
        const g = gAt(c, P, j), y = P.style[j];
        g.mat(M.road, y.surf.col, y.surf.tile, 0, 0, 1); g.e0 = 50; g.e1 = 40;
        const k = g.vert(prev[0], [0, 1, 0], 0, i * st.sp);
        g.vert(prev[1], [0, 1, 0], 3, i * st.sp); g.vert(cur[1], [0, 1, 0], 3, (i + 1) * st.sp); g.vert(cur[0], [0, 1, 0], 0, (i + 1) * st.sp);
        g.quadI(k, k + 1, k + 2, k + 3);
      }
      prev = cur;
    }
  }
}
