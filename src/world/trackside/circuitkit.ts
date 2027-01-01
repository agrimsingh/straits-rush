// Rule-driven event hardware for circuits on high and up: hoardings, catch fencing, gantries,
// small stands and tents. Each piece obeys the same switches and suppressions as its counterpart.
import { sign, type Station } from './barriers';
import type { TrackSample } from './contract';
import { stand, standFits } from './crowd';
import { Ctx, LOD_CELL, on, type PathInfo, type Style } from './ctx';
import { E, Frame, Geo, P, UP, add, cross, dot, extrude, lin, mat, norm, rng, shade, sub, type Mat, type V3 } from './geo';
import { along, bevelBox, find, heroBoardMount, heroMarshal, heroTyres, loft } from './hero';
import { OWN_HARDWARE } from './places';
import { blob, kit, overheadHeight } from './props';
import { fenceQuad } from './surface';
import type { Theme } from './themes';

const at = (s: Station, o: number, y: number): V3 => [s.o[0] + s.out[0] * o, s.o[1] + s.out[1] * o + y, s.o[2] + s.out[2] * o];
const galv = mat(0xa4a8ab, { pat: P.metal, metal: 0.6, rough: 0.45 });
const dark = mat(0x24272b, { pat: P.metal, metal: 0.3, rough: 0.6 });
const post = mat(0x4a4f55, { pat: P.metal, metal: 0.5, rough: 0.55 });

const circuit = (st: Style) => st.theme.id === 'night-circuit' || st.theme.id === 'skyline';
const walled = (q: TrackSample, st: Style, side: number) => {
  const b = side > 0 ? st.bL : st.bR;
  return q.solid && (side > 0 ? q.wallL && !q.rideL : q.wallR && !q.rideR) && (b === 'wall' || b === 'fence') && on(st, 'barriers', side);
};

/** Whether the extra circuit hardware runs for this build. */
export const circuitKitOn = (ctx: Ctx) => ctx.tier >= 2 && !!ctx.hero?.whole && ctx.auto('circuitKit') && (ctx.theme.id === 'night-circuit' || ctx.theme.id === 'skyline');

function stations(ctx: Ctx, pi: PathInfo, a: number, b: number, side: number): Station[] {
  const n = Math.max(1, Math.ceil((b - a) / 3)), out: Station[] = [];
  for (let i = 0; i <= n; i++) { const s = a + ((b - a) * i) / n, q = ctx.frameAt(pi, s); out.push({ o: Ctx.pt(q, side * Ctx.edge(q, side)), out: Ctx.outDir(q, side), v: s }); }
  return out;
}

export function buildCircuitKit(ctx: Ctx, part: 'all' | 'wall' | 'ground' = 'all') {
  if (!circuitKitOn(ctx)) return;
  const pi = ctx.paths[0]!, L = pi.p.length, ultra = ctx.tier >= 3;
  // Routes that build their own boards, fencing and trusses get none of them from here.
  const hardware = !OWN_HARDWARE.has(ctx.track.id);
  const ramps = (ctx.track.ramps ?? []).filter((r) => r.path === 0 && r.height > 0.3);
  const flying = (s: number, ahead = 70) => ramps.some((r) => { const d = ctx.delta(pi, r.s, s); return d > -r.length - 8 && d < ahead; });
  const each = (a: number, b: number, f: (q: TrackSample, st: Style, i: number) => boolean) => {
    if (a < 0 || b > L) return false;
    for (let s = a; s <= b + 0.01; s += 2.5) { const i = ctx.idx(pi, Math.min(s, b)); if (!f(pi.p.samples[i]!, pi.styles[i]!, i)) return false; }
    return true;
  };
  const clearRun = (a: number, b: number, side: 1 | -1, f: (q: TrackSample, st: Style) => boolean) => each(a, b, (q, st, i) =>
    circuit(st) && walled(q, st, side) && !(side > 0 ? pi.impactL[i] || pi.openL[i] : pi.impactR[i] || pi.openR[i]) && !ctx.insetAt(q.s, side) && (q.kind === 'road' || q.kind === 'deck') && f(q, st));

  // ---- hoardings and catch fencing on the wall line
  if (part !== 'ground' && hardware) for (let c = 0; c * LOD_CELL < L - 20; c++) for (const side of [1, -1] as const) {
    const t0 = c * LOD_CELL, flip = (c + (side > 0 ? 0 : 1)) % 2;
    if (ctx.auto('signs')) for (const off of flip ? [4, 22, 40] : [40, 22, 4]) {
      const a = t0 + off, b = a + 18;
      if (flying(a, 10) || flying(b, 10) || !clearRun(a - 1, b + 1, side, (q, st) => on(st, 'signs', side) && Math.abs(q.curvature) < 0.02)) continue;
      hoarding(ctx, stations(ctx, pi, a, b, side), ctx.style(pi, a).theme, c * 2 + (side > 0 ? 1 : 0));
      ctx.hoardings.push({ side, a, b });
      break;
    }
    if (!flip) for (const off of [6, 26]) {
      const a = t0 + off, b = a + 30;
      if (!clearRun(a, b, side, (q, st) => {
        if (!on(st, 'fence', side) || (side > 0 ? st.bL : st.bR) !== 'wall' || q.kind !== 'road') return false;
        const p = Ctx.pt(q, side * (Ctx.edge(q, side) + 12));
        return ctx.wet(p[0], p[2]) === null && !ctx.opts.site?.inBuilding?.(p[0], p[2], 0);
      })) continue;
      catchFence(ctx, stations(ctx, pi, a, b, side));
      if (ctx.opts.inCity) ctx.clearings.push({ corridor: [a, b].map((s) => { const q = ctx.frameAt(pi, s); return Ctx.pt(q, side * (Ctx.edge(q, side) + 0.4)); }), halfWidth: 0.5, headroom: 5 });
      break;
    }
  }

  if (part === 'wall') return;

  // ---- gantries over straights
  if (hardware && ctx.auto('gantries')) {
    let n = 0;
    for (let s0 = 180; s0 < L - 120; s0 += ultra ? 260 : 340) for (let k = 0; k < 8; k++) {
      const s = s0 + k * 15, q = ctx.sample(pi, s), st = ctx.style(pi, s);
      if (!circuit(st) || !on(st, 'gantries') || Math.abs(ctx.delta(pi, ctx.track.startS, s)) < 150 || flying(s) || Math.abs(q.curvature) > 1 / 200) continue;
      if ((q.kind !== 'road' && q.kind !== 'deck') || !walled(q, st, 1) || !walled(q, st, -1) || ctx.busy(pi, 1, s - 12, s + 12) || ctx.busy(pi, -1, s - 12, s + 12)) continue;
      if (ctx.onTrack(q.pos.x, q.pos.y, q.pos.z, 20, q) || ![1, -1].every((sd) => ctx.clear(Ctx.pt(q, sd * (Ctx.edge(q, sd) + 1.5)), 0.8, q))) continue;
      const H = overheadHeight(pi, ctx, s, 6.6);
      if (!H) continue;
      trussGantry(ctx, pi, s, H, st.theme, n++);
      break;
    }
  }

  // ---- stands, tents and marshal posts behind the wall
  const room = (s: number, side: 1 | -1, back: number, r: number) => {
    const q = ctx.sample(pi, s), f = ctx.outside(pi, s, side, back).child(0, 0, 0, Math.PI);
    if (Math.abs(f.o[1] - q.pos.y) > 0.8 || !ctx.free(f.o[0], f.o[1], f.o[2], r, q) || ctx.opts.site?.inBuilding?.(f.o[0], f.o[2], r + 2)) return null;
    if (ctx.marks.some((m) => Math.hypot(m.x - f.o[0], m.z - f.o[2]) < m.r + r)) return null;
    for (const [x, z] of [[-r, -r], [r, -r], [-r, r], [r, r]] as const) { const p = f.p(x * 0.7, 0, z * 0.7); if (Math.abs(ctx.ground(p[0], p[2], p[1]) - f.o[1]) > 0.6) return null; }
    return f;
  };
  let n = 0;
  for (let s0 = 60; s0 < L - 40; s0 += ultra ? 55 : 75) {
    search: for (let k = 0; k < 6; k++) {
      const s = s0 + (k >> 1) * 14, side: 1 | -1 = (n + k) % 2 ? 1 : -1, q = ctx.sample(pi, s), st = ctx.style(pi, s);
      if (!circuit(st) || q.kind !== 'road' || ctx.raised(q) || !walled(q, st, side) || ctx.busy(pi, side, s - 9, s + 9)) continue;
      const kind = n % 3, th = st.theme, cell = ctx.lod(ctx.heroT(s));
      if (kind === 0 && ctx.auto('stands') && on(st, 'stands', side) && on(st, 'crowd', side) && standFits(ctx, pi, s, side, 16, 6, 4)) {
        stand(kit(ctx, s, th), pi, s, side, 16, 6, 4, n % 2 === 0);
        ctx.count('kit:stands'); n++; break search;
      }
      if (!ctx.auto('props') || !on(st, 'props', side)) continue;
      if (kind !== 2) {
        const f = room(s, side, 6.5, 4.5);
        if (f) {
          const seed = Math.floor(s);
          for (const x of [-2.2, 2.2]) {
            const t = f.child(x, 0, 0), col = th.cloth[(seed + (x > 0 ? 1 : 0)) % th.cloth.length]!;
            tent(cell.far, t, col, false); cell.add((g) => tent(g, t, col, true));
          }
          blob(ctx.geo(s, 'shade'), f.o, 5, 5, 0.7);
          ctx.lamp(f.p(0, 3, 3), 14, 0.6);
          ctx.take(f.o[0], f.o[2], 4.5); ctx.claim(pi, side, s - 5, s + 5);
          ctx.count('kit:tents', 2); n++; break search;
        }
      }
      const f = room(s, side, 2.6, 1.8);
      if (!f) continue;
      cell.add((g) => heroMarshal(g, f, th));
      cell.far.box(f, 0, 0.5, 0.7, 3.2, 1.3, 0.3, mat(th.concrete, { pat: P.concrete }));
      cell.far.box(f, 1.45, 2.2, 0.42, 0.7, 0.7, 0.14, dark, true);
      if (ultra) for (let j = 0; j < 3; j++) { const c = f.p(-2.3 - j * 0.75, 0, 0.4); cell.add((g) => heroTyres(g, c, 4)); }
      ctx.take(f.o[0], f.o[2], 2); ctx.claim(pi, side, s - 3, s + 3);
      ctx.count('kit:marshals'); n++; break search;
    }
  }
}

/** A continuous run of sponsor hoarding fixed to the face of the wall. */
function hoarding(ctx: Ctx, raw: Station[], t: Theme, seed: number) {
  const v0 = raw[0]!.v, v1 = raw[raw.length - 1]!.v, cell = ctx.lod(ctx.heroT(v0 + 1)), list = [...ctx.atlas.sponsors, ctx.atlas.brand];
  const img = list[(seed * 3) % list.length]!, h = 0.56, y0 = 0.46, o = 0.13;
  const n = Math.max(1, Math.round((v1 - v0) / (h * img.aspect))), w = (v1 - v0) / n;
  const fwd = dot(cross(raw[0]!.out, UP), sub(raw[1]!.o, raw[0]!.o)) > 0, gs = ctx.geo(v0, 'sign');
  for (let i = 0; i < n; i++) for (let k = 0; k < 2; k++) {
    const a = v0 + i * w + 0.03, len = w - 0.06, V = (f: number) => find(raw, fwd ? a + len * f : a + len * (1 - f));
    const A = V(k / 2), B = V(k / 2 + 0.5);
    sign(gs, at(A, o, y0), at(B, o, y0), at(B, o, y0 + h), at(A, o, y0 + h), img, 0.06, 0, { age: 0.35, tint: [0.9, 0.9, 0.88], u: [k / 2, k / 2 + 0.5] });
  }
  heroBoardMount(cell, raw, v0, v1, o, y0, h);
  const cap = shade(mat(t.trim, { pat: P.metal, metal: 0.2, rough: 0.6 }), 1.4);
  cell.add((g) => loft(g, along(raw, 3), [[0.12, 1.03], [0.12, 1.08], [0.3, 1.08], [0.3, 1.04]], cap));
  extrude(cell.far, raw, [[0.12, 1.03], [0.12, 1.08], [0.3, 1.08]], cap);
  ctx.count('kit:hoardings');
}

/** Catch fence with cranked tops over a plain wall. */
function catchFence(ctx: Ctx, raw: Station[]) {
  const v0 = raw[0]!.v, L = raw[raw.length - 1]!.v - v0, cell = ctx.lod(ctx.heroT(v0 + 1)), gf = ctx.geo(v0, 'fence');
  const o = 0.42, H = 3.4, T = 4.0, lean = -0.1, col: V3 = [0.2, 0.21, 0.22];
  for (let i = 0; i < raw.length - 1; i++) {
    const A = raw[i]!, B = raw[i + 1]!;
    fenceQuad(gf, at(A, o, 1.05), at(B, o, 1.05), at(B, o, H), at(A, o, H), 0, col, 0, A.v);
    fenceQuad(gf, at(A, o, H), at(B, o, H), at(B, lean, T), at(A, lean, T), 0, col, 0, A.v);
  }
  const n = Math.max(1, Math.round(L / 4));
  for (let i = 0; i <= n; i++) {
    const s = find(raw, v0 + (L * i) / n), e = i < n ? find(raw, v0 + (L * (i + 1)) / n) : null;
    cell.far.tube(at(s, o, 1), at(s, o, H), 0.05, 0.04, post, 3);
    cell.add((g) => {
      g.sweepTube([at(s, o, 1), at(s, o, H), at(s, lean, T)], 0.045, post, 6);
      g.tube(at(s, o, 1.04), at(s, o, 1.08), 0.1, 0.1, galv, 6, true);
      if (e) for (const [y, oo] of [[1.4, o], [2.0, o], [2.7, o], [H, o], [T, lean]] as const) g.tube(at(s, oo, y), at(e, oo, y), 0.014, 0.014, galv, 3);
    });
  }
  extrude(cell.far, raw, [[lean - 0.02, T - 0.03], [lean, T + 0.01], [lean + 0.02, T - 0.03]], post);
  ctx.count('kit:fences');
}

/** Square box truss between two points of a frame. */
function boxTruss(g: Geo, a: V3, b: V3, u: V3, w: V3, r: number, m: Mat, pitch: number) {
  const C = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => add(add([0, 0, 0], u, i! * r), w, j! * r));
  for (const c of C) g.tube(add(a, c), add(b, c), 0.035, 0.035, m, pitch ? 5 : 3);
  if (!pitch) return;
  const d = sub(b, a), n = Math.max(1, Math.round(Math.hypot(...d) / pitch));
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) g.tube(add(add(a, d, i / n), C[k]!), add(add(a, d, (i + 1) / n), C[(k + 1) % 4]!), 0.016, 0.016, m, 3);
}

/** Aluminium box-truss gantry carrying a sponsor banner. */
function trussGantry(ctx: Ctx, pi: PathInfo, s: number, H: number, t: Theme, i: number) {
  const q = ctx.frameAt(pi, s), f = Frame.at([q.pos.x, q.pos.y, q.pos.z], q.heading), cell = ctx.lod(ctx.heroT(s));
  const x0 = -Ctx.edge(q, 1) - 1.5, x1 = Ctx.edge(q, -1) + 1.5, cx = (x0 + x1) / 2, y = H + 0.4;
  const list = ctx.atlas.sponsors, img = i % 3 === 2 ? ctx.atlas.brand : list[(i * 5 + 2) % list.length]!;
  const w = Math.min(x1 - x0 - 4, 11), h = w / img.aspect, conc = mat(t.concrete, { pat: P.concrete });
  const draw = (g: Geo, near: boolean) => {
    const X = norm(f.x), Z = norm(f.z);
    for (const x of [x0, x1]) {
      const foot = -x * q.crossSlope;
      boxTruss(g, f.p(x, foot + 0.4, 0), f.p(x, y + 0.3, 0), X, Z, 0.28, galv, near ? 0.8 : 0);
      if (near) { bevelBox(g, f, x, foot + 0.1, 0, 1.1, 0.8, 1.1, conc, 0.05); g.tube(f.p(x, y - 1.4, 0), f.p(x + (x < cx ? 1.4 : -1.4), y - 0.25, 0), 0.04, 0.04, galv, 6); }
      else g.box(f, x, foot + 0.1, 0, 1.1, 0.8, 1.1, conc);
    }
    boxTruss(g, f.p(x0, y, 0), f.p(x1, y, 0), UP, Z, 0.28, galv, near ? 0.8 : 0);
    g.box(f, cx, y, 0, w + 0.08, h + 0.08, 0.7, dark, true);
  };
  draw(cell.far, false); cell.add((g) => draw(g, true));
  const gs = ctx.geo(s, 'sign'), o = { age: 0.4, tint: [0.9, 0.9, 0.88] as V3 };
  sign(gs, f.p(cx - w / 2, y - h / 2, 0.37), f.p(cx + w / 2, y - h / 2, 0.37), f.p(cx + w / 2, y + h / 2, 0.37), f.p(cx - w / 2, y + h / 2, 0.37), img, 0.12, 0, o);
  sign(gs, f.p(cx + w / 2, y - h / 2, -0.37), f.p(cx - w / 2, y - h / 2, -0.37), f.p(cx - w / 2, y + h / 2, -0.37), f.p(cx + w / 2, y + h / 2, -0.37), img, 0.12, 0, o);
  ctx.claim(pi, 1, s - 3, s + 3); ctx.claim(pi, -1, s - 3, s + 3);
  ctx.count('kit:gantries');
}

/** Peaked event tent with a counter. +z faces the road. */
function tent(g: Geo, f: Frame, col: number, near: boolean) {
  const W = 1.9, cloth = mat(0xcfcfc9, { pat: P.cloth, rough: 0.9 }), acc = mat(col, { pat: P.cloth, rough: 0.9 });
  const C: [number, number][] = [[-W, W], [W, W], [W, -W], [-W, -W]];
  const apex = f.p(0, 4.1, 0);
  C.forEach(([x, z], i) => {
    const [x2, z2] = C[(i + 1) % 4]!, a = f.p(x, 2.6, z), b = f.p(x2, 2.6, z2);
    g.tube(f.p(x * 0.97, 0, z * 0.97), f.p(x * 0.97, 2.6, z * 0.97), 0.04, 0.04, galv, near ? 6 : 3);
    g.tri3(a, b, apex, cloth); g.tri3(b, a, apex, shade(cloth, 0.7));
    g.quad2(add(a, UP, -0.3), add(b, UP, -0.3), b, a, acc);
    if (near) g.box(f, x * 0.97, 0.1, z * 0.97, 0.25, 0.2, 0.25, dark);
  });
  g.quad2(f.p(W, 0, -W), f.p(-W, 0, -W), f.p(-W, 2.3, -W), f.p(W, 2.3, -W), shade(cloth, 0.9));
  g.box(f, 0, 0.5, 1.2, 3, 1, 0.6, acc);
  if (near) {
    const r = rng(Math.floor(Math.abs(f.o[0] * 10)) + 1);
    bevelBox(g, f, 0, 1.02, 1.2, 3.1, 0.05, 0.7, cloth, 0.015);
    g.box(f, 0, 2.4, 0, 1.2, 0.05, 0.15, mat(lin(0xffe6c8), { glow: 2, mode: E.night }), true);
    for (let i = 0; i < 4; i++) g.box(f, -1.1 + i * 0.7, 1.15, 1.2, 0.35, 0.2 + r() * 0.1, 0.3, shade(acc, 0.7 + r() * 0.6));
    g.box(f, 0.8, 0.4, -1.3, 1.0, 0.8, 0.6, dark);
  }
}
