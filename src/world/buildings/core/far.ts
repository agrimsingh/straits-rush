// Distant (LOD2) versions of buildings. Towers are reduced from the kit's own LOD1 output.
import { facadeFrom, roofMaterial, rgbOf } from './facade';
import type { FacadeSpec } from './facade';
import { Rng, clamp, obbCorners, simplify } from './geom';
import type { BuildCtx, Kit, RoofRegion, RooftopLayer } from './kit';
import { pitchedRoof, roofHeight, wallSurf } from './shapes';
import type { SkylineLook } from './skyline-look';
import { K_FACADE, K_LIGHT, K_PANE, K_PLAIN, Sink } from './sink';
import type { Frame, MeshData, SignOpts } from './sink';
import type { Building, Frontage, KitId, Params, Part } from './types';

/** Plain extruded mass for small buildings and kits that compose their own far view. */
export function farMass(ctx: BuildCtx, part: Part, slot = ctx.spec(part.p, { height: part.top })) {
  const { g } = ctx, p = part.p;
  const poly = part.poly.length > 8 && part.area / (4 * part.obb.hu * part.obb.hv) > 0.75 ? obbCorners(part.obb) : part.poly.length > 12 ? simplify(part.poly, Math.max(2, part.obb.hv * 0.2)) : part.poly;
  const rh = /gable|hip/.test(p.roofline) ? roofHeight(part) : 0;
  g.facade(slot); g.walls(poly, part.onGround ? ctx.skirtY : part.y0, part.y1 - rh, 0, 1, 1, part.y0);
  if (rh > 0) pitchedRoof(ctx, part.obb, part.y1 - rh, rh, true, { mat: roofMaterial(p.roofMat), color: p.roof }, wallSurf(p), 0);
  else { g.surf(p.roofMat === 'glass' ? 'metal' : roofMaterial(p.roofMat), p.roof); g.cap(poly, part.y1, poly === part.poly ? part.holes : []); }
}

/** Kits whose legacy coarse `customFar` output core replaces on towers. */
const REPLACED: ReadonlySet<KitId> = new Set<KitId>(['glass', 'condo', 'concrete']);
const MIN_TOWER = 40;

const massOf = (p: Part) => Math.sqrt(Math.max(0, p.area)) * Math.max(0, p.top - p.base);

/** Centre of the Marina Bay track; towers around it get the fuller allowance. */
const FOCUS: [number, number] = [250, -400];

/** Whether core derives this group's LOD2 from LOD1. `kit.deriveFar` overrides the default. */
export function derivesFar(kit: Kit, parts: Part[]): boolean {
  const mode = kit.deriveFar ?? (!kit.customFar ? kit.id !== 'utility' && kit.id !== 'shophouse' : REPLACED.has(kit.id));
  if (!mode) return false;
  let top = 0; for (const p of parts) if (p.top > top && p.area > 20) top = p.top;
  return top >= MIN_TOWER;
}

/** Split a kit's parts into the groups LOD0/LOD1 build, so both levels draw the same thing. */
export function midGroups(b: Building, parts: Part[], all: Part[]): Part[][] {
  const split = all.length > 1, main = b.parts[b.main].p.kit, shared: Part[] = [], out: Part[][] = [];
  for (const p of parts) {
    if (split && p.onGround && p.index !== b.main && main === p.p.kit) out.push([p]);
    else { if (!shared.length) out.push(shared); shared.push(p); }
  }
  return out;
}

export function farBudget(b: Building, parts: Part[], top: number): number {
  let n = clamp(40 + (top - MIN_TOWER) * 1.6, 40, 220);
  n += Math.min(20, Math.max(0, parts.length - 1) * 6);
  // complexes holding several towers share a larger allowance
  const towers = parts.filter((p) => p.top > top * 0.6 && p.area > 400 && p.top - p.base > 30).length;
  const extra = Math.min(120, Math.max(0, towers - 1) * 60);
  n += extra;
  const [x, z] = b.src.c;
  if (Math.hypot(x - FOCUS[0], z - FOCUS[1]) > 2200) n *= top < 120 ? 0.55 : 0.75;
  if (parts.length < b.parts.length) {
    let mine = 0, tot = 0; for (const p of parts) mine += massOf(p); for (const p of b.parts) tot += massOf(p);
    n = Math.max(40, n * clamp((mine / (tot || 1)) * 1.25, 0.3, 1));
  }
  return Math.round(Math.min(n, 250 + extra));
}

interface Sign { f: Frame; s0: number; h0: number; s1: number; h1: number; d: number; o: SignOpts }
class Recorder extends Sink {
  specs: FacadeSpec[] = [];
  signs: Sign[] = [];
  override sign(f: Frame, s0: number, h0: number, s1: number, h1: number, d: number, o: SignOpts) {
    super.sign(f, s0, h0, s1, h1, d, o);
    this.signs.push({ f, s0, h0, s1, h1, d, o });
  }
  override addFacade(spec: FacadeSpec) { const i = super.addFacade(spec); this.specs[i] = spec; return i; }
}

export interface MidGroup { parts: Part[]; lead: Part; plan: BuildCtx['plan']; frontages: Frontage[] }

/**
 * Build the kit at LOD1 into a scratch sink and emit a reduced copy into ctx.g.
 * Returns false (emitting nothing) when the kit produced nothing usable.
 */
export function deriveFar(ctx: BuildCtx, kit: Kit, groups: MidGroup[], roofs: RooftopLayer, look: SkylineLook | null = null): boolean {
  const b = ctx.b, ox = Math.round(b.src.c[0]), oz = Math.round(b.src.c[1]);
  const rec = new Recorder(ox, oz); rec.groundY = b.groundY;
  const cache = new Map<string, number>();
  const spec = (p: Params, over: Partial<FacadeSpec> = {}) => {
    let s = facadeFrom(p, b.groundY, b.h, b.seed, over); if (look) s = look.spec(s);
    const key = JSON.stringify(s);
    let i = cache.get(key); if (i === undefined) { i = rec.addFacade(s); cache.set(key, i); }
    return i;
  };
  let top = 0; for (const p of ctx.parts) top = Math.max(top, p.top);
  const budget = farBudget(b, ctx.parts, top);
  for (const { parts, lead, plan, frontages } of groups) {
    const decks: RoofRegion[] = [];
    const mid: BuildCtx = { b, lod: 1, g: rec, rng: new Rng(b.seed + lead.index * 31), detail: 0.8, parts, plan, frontages, spec, addRoof: (r) => { decks.push(r); }, ownFrontage: () => {}, skirtY: ctx.skirtY, hostFrom: rec.indexCount };
    rec.baseSlot = spec(lead.p); rec.surf('concrete', lead.p.wall);
    kit.build(mid); rec.endInfill();
    for (const r of decks) {
      if (r.y - b.groundY < top * 0.5) continue;
      const m = rec.mark(); mid.rng = new Rng(b.seed + r.part.index * 7919);
      try { rec.surf('concrete', '#8a8a88'); roofs.build(mid, r, decks); rec.endInfill(); } catch { rec.rollback(m); }
    }
  }
  const d = rec.build();
  if (!d.idx.length) return false;
  const signs = majorSigns(rec.signs, b.groundY, top);
  reduce(d, rec, ctx.g, budget - signs.length * 2, b.groundY, top);
  for (const q of signs) {
    // the board, if any, is already in the reduced geometry; replay only the lettering
    const board = !q.o.cutout, pad = board ? (q.o.pad ?? 0.12) * (q.o.vertical ? q.s1 - q.s0 : q.h1 - q.h0) : 0;
    ctx.g.sign(q.f, q.s0 + pad, q.h0 + pad, q.s1 - pad, q.h1 - pad, q.d + 0.15, { ...q.o, cutout: true });
  }
  return true;
}

/** The few largest elevated signs on a tower. */
function majorSigns(all: Sign[], ground: number, top: number): Sign[] {
  const size = (q: Sign) => (q.o.vertical ? q.s1 - q.s0 : q.h1 - q.h0), area = (q: Sign) => (q.s1 - q.s0) * (q.h1 - q.h0);
  return all.filter((q) => size(q) >= 1.5 && area(q) >= 8 && q.f.y + q.h0 - ground >= Math.min(30, top * 0.5))
    .sort((a, c) => area(c) - area(a)).slice(0, 4);
}

interface El {
  /** corner vertices in order */
  v: number[]; n: [number, number, number];
  A: number; L: number; W: number; y: number; yMax: number; cx: number; cz: number;
  key: string; kind: number; lit: boolean; slot: number; score: number;
  /** rectangle frame for vertical or horizontal rects */
  r?: Rect; dead?: boolean;
}
interface Rect { tx: number; tz: number; ox: number; oz: number; plane: number; s0: number; s1: number; h0: number; h1: number; vert: boolean;
  /** uv at (s0,h0) and gradients */ u0: number; v0: number; dus: number; duh: number; dvs: number; dvh: number; ao0: number; ao1: number; src: number }

const q = (x: number, k: number) => Math.round(x * k);

function reduce(d: MeshData, rec: Recorder, g: Sink, budget: number, ground: number, top: number) {
  const P = d.pos, N = d.nrm, U = d.uv, C = d.tint, K = d.kind, S = d.slot, I = d.idx;
  const same = (a: number, b: number) => S[a] === S[b] && K[a * 4] === K[b * 4] && K[a * 4 + 1] === K[b * 4 + 1] && K[a * 4 + 2] === K[b * 4 + 2] && K[a * 4 + 3] === K[b * 4 + 3] && C[a * 4] === C[b * 4] && C[a * 4 + 1] === C[b * 4 + 1] && C[a * 4 + 2] === C[b * 4 + 2];
  const keyOf = (a: number) => `${K[a * 4]},${K[a * 4 + 1]},${K[a * 4 + 2]},${K[a * 4 + 3]},${C[a * 4]},${C[a * 4 + 1]},${C[a * 4 + 2]},${S[a]}`;
  const tn = (a: number, b: number, c: number): [number, number, number, number] => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2];
    const vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
    return l < 1e-8 ? [0, 0, 0, 0] : [x / l, y / l, z / l, l / 2];
  };

  const els: El[] = [];
  const add = (v: number[], n: [number, number, number], A: number) => {
    let y = 0, ym = -1e9, cx = 0, cz = 0, L = 0;
    for (let i = 0; i < v.length; i++) {
      const a = v[i] * 3, b = v[(i + 1) % v.length] * 3;
      cx += P[a]; y += P[a + 1]; cz += P[a + 2]; ym = Math.max(ym, P[a + 1]);
      L = Math.max(L, Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]));
    }
    const k = v.length, a = v[0], kind = K[a * 4];
    const lit = kind === K_LIGHT || (kind === K_PLAIN && K[a * 4 + 2] > 20);
    const e: El = { v, n, A, L, W: A / (L || 1), y: y / k - ground, yMax: ym - ground, cx: cx / k, cz: cz / k, key: keyOf(a), kind, lit, slot: S[a], score: 0 };
    if (k === 4 && kind !== K_PANE) e.r = rectOf(e);
    els.push(e);
  };

  const rectOf = (e: El): Rect | undefined => {
    const [nx, ny, nz] = e.n, vert = Math.abs(ny) < 0.002;
    if (!vert && ny < 0.999) return undefined;
    const hl = vert ? Math.hypot(nx, nz) : 1, fx = nx / hl, fz = nz / hl;
    const tx = vert ? fz : 1, tz = vert ? -fx : 0;
    const a0 = e.v[0];
    const sc = e.v.map((i) => P[i * 3] * tx + P[i * 3 + 2] * tz), hc = e.v.map((i) => (vert ? P[i * 3 + 1] : -P[i * 3 + 2]));
    const s0 = Math.min(...sc), s1 = Math.max(...sc), h0 = Math.min(...hc), h1 = Math.max(...hc);
    const ws = s1 - s0, wh = h1 - h0;
    if (ws < 1e-3 || wh < 1e-3 || Math.abs(ws * wh - e.A) > 0.01 * e.A + 0.002) return undefined;
    let i00 = -1, i10 = -1, i01 = -1;
    for (let i = 0; i < 4; i++) {
      const lo = Math.abs(sc[i] - s0) < 0.01, bot = Math.abs(hc[i] - h0) < 0.01;
      if ((!lo && Math.abs(sc[i] - s1) > 0.01) || (!bot && Math.abs(hc[i] - h1) > 0.01)) return undefined;
      if (lo && bot) i00 = i; else if (!lo && bot) i10 = i; else if (lo) i01 = i;
    }
    if (i00 < 0 || i10 < 0 || i01 < 0) return undefined;
    const A0 = e.v[i00] * 2, A1 = e.v[i10] * 2, A2 = e.v[i01] * 2;
    return {
      tx, tz, ox: fx, oz: fz, plane: vert ? P[a0 * 3] * fx + P[a0 * 3 + 2] * fz : P[a0 * 3 + 1], s0, s1, h0, h1, vert,
      u0: U[A0], v0: U[A0 + 1], dus: (U[A1] - U[A0]) / ws, dvs: (U[A1 + 1] - U[A0 + 1]) / ws, duh: (U[A2] - U[A0]) / wh, dvh: (U[A2 + 1] - U[A0 + 1]) / wh,
      ao0: C[e.v[i00] * 4 + 3], ao1: C[e.v[i01] * 4 + 3], src: a0,
    };
  };

  for (let i = 0; i < I.length; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2], t = tn(a, b, c);
    if (t[3] <= 0) continue;
    const n: [number, number, number] = [t[0], t[1], t[2]];
    if (i + 5 < I.length) {
      const e0 = I[i + 3], e1 = I[i + 4], e2 = I[i + 5];
      // find the shared directed edge reversed in the next triangle
      let quad: number[] | null = null;
      if (I[i + 3] === a && e1 === c) quad = [a, b, c, e2];
      else if (e0 === b && e1 === a) quad = [a, e2, b, c];
      else if (e0 === c && e1 === b) quad = [a, b, e2, c];
      else if (e1 === c && e2 === b) quad = [a, b, e0, c];
      else if (e2 === a && e0 === c) quad = [a, b, c, e1];
      if (quad && same(a, e2) && same(a, e0)) {
        const t2 = tn(e0, e1, e2);
        if (t2[3] > 0 && t[0] * t2[0] + t[1] * t2[1] + t[2] * t2[2] > 0.995) { add(quad, n, t[3] + t2[3]); i += 3; continue; }
      }
    }
    add([a, b, c], n, t[3]);
  }

  mergeRects(els);
  const live = els.filter((e) => !e.dead);
  let total = 0; for (const e of live) total += e.v.length - 2;

  let chosen = live;
  if (total > budget) chosen = select(live, budget, Math.max(top, 1), P);
  emit(chosen, d, rec, g);
}

/** Join touching coplanar rectangles of one appearance. */
function mergeRects(els: El[]) {
  const planes = new Map<string, El[]>();
  for (const e of els) if (e.r) {
    const r = e.r, k = `${e.key}|${r.vert ? q(r.tx, 200) + ',' + q(r.tz, 200) : 'h'}|${q(r.plane, 20)}`;
    const l = planes.get(k); if (l) l.push(e); else planes.set(k, [e]);
  }
  const eq = (a: number, b: number) => Math.abs(a - b) < 0.03;
  const fits = (e: El, A: Rect, B: Rect, ds: number, dh: number) => e.kind !== K_FACADE ||
    (Math.abs(A.dus - B.dus) < 0.02 && Math.abs(A.dvh - B.dvh) < 0.02 && Math.abs(A.u0 + A.dus * ds + A.duh * dh - B.u0) < 0.6 && Math.abs(A.v0 + A.dvs * ds + A.dvh * dh - B.v0) < 0.1);
  for (const l of planes.values()) {
    if (l.length < 2 || l.length > 400) continue;
    for (let pass = 0; pass < 2; pass++) {
      l.sort((x, y) => x.r!.h0 - y.r!.h0 || x.r!.s0 - y.r!.s0);
      let cur: El | null = null;
      for (const e of l) {
        if (e.dead) continue;
        const B = e.r!, A = cur?.r;
        if (cur && A && eq(A.h0, B.h0) && eq(A.h1, B.h1) && eq(A.s1, B.s0) && fits(e, A, B, B.s0 - A.s0, 0)) { A.s1 = B.s1; e.dead = true; grow(cur, e); }
        else cur = e;
      }
      l.sort((x, y) => q(x.r!.s0, 20) - q(y.r!.s0, 20) || x.r!.h0 - y.r!.h0);
      cur = null;
      for (const e of l) {
        if (e.dead) continue;
        const B = e.r!, A = cur?.r;
        if (cur && A && eq(A.s0, B.s0) && eq(A.s1, B.s1) && eq(A.h1, B.h0) && fits(e, A, B, 0, B.h0 - A.h0)) { A.h1 = B.h1; A.ao1 = B.ao1; e.dead = true; grow(cur, e); }
        else cur = e;
      }
    }
  }
  function grow(a: El, b: El) {
    const t = b.A / (a.A + b.A); a.y += (b.y - a.y) * t; a.cx += (b.cx - a.cx) * t; a.cz += (b.cz - a.cz) * t; a.yMax = Math.max(a.yMax, b.yMax);
    a.A += b.A; const r = a.r!, w = r.s1 - r.s0, h = r.h1 - r.h0; a.L = Math.max(w, h); a.W = Math.min(w, h);
  }
}

function select(live: El[], budget: number, top: number, P: Float32Array): El[] {
  for (const e of live) {
    const rel = clamp(e.y / top, 0, 1), ny = e.n[1];
    // the upper mass dominates the skyline; street level is mostly hidden
    let w = rel < 0.12 && e.yMax < Math.min(20, top * 0.3) ? 0.35 : 0.8 + rel * 0.6;
    if (e.yMax > top * 0.85) w *= 1.6;
    let s = e.A;
    if (e.kind === K_FACADE) s *= 2.2;
    else if (e.kind === K_PANE) s *= 0.8;
    else if (e.lit) s = Math.max(s * 3, e.L >= 4 ? e.L * 6 : e.L * 1.5) + (e.yMax > top * 0.8 ? 6 : 0);
    else {
      // masts and fins seen against the sky count by length
      if (e.W < 1.5 && e.L > 5) s = e.yMax > top * 0.9 ? Math.max(s, e.L * 2.5) : s * 0.6;
      if (Math.abs(ny) > 0.08 && Math.abs(ny) < 0.97) s *= 1.5; // sloped roofs and tapers
    }
    if (ny < -0.5) w *= e.lit ? 0.15 : 0.12; else if (ny > 0.9) w *= 0.7;
    if (e.n[1] > -0.08 && e.n[1] < 0.08 && e.kind === K_FACADE && e.A < 150) s *= 1.4; // segments of curved walls
    e.score = (s * w) / (e.v.length === 4 ? 2 : 1.3);
  }

  // Shells of small connected facets (domes, curved crowns) are kept or dropped whole.
  const comps = shells(live, P);
  type Unit = { els: El[]; cost: number; score: number; lit: boolean };
  const units: Unit[] = comps.map((els) => {
    let cost = 0, sc = 0; for (const e of els) { const c = e.v.length - 2; cost += c; sc += e.score * c; }
    return { els, cost, score: sc / cost, lit: els[0].kind === K_LIGHT };
  });
  units.sort((a, b) => b.score - a.score);
  const out: El[] = []; let used = 0, lights = 0; const lightCap = Math.max(8, budget * 0.22);
  for (const u of units) {
    if (used + u.cost > budget) {
      if (u.els.length > 1 && u.cost > budget * 0.5) for (const e of u.els.sort((a, b) => b.score - a.score)) { const c = e.v.length - 2; if (used + c <= budget) { used += c; out.push(e); } }
      continue;
    }
    if (u.lit) { if (lights + u.cost > lightCap) continue; lights += u.cost; }
    used += u.cost; for (const e of u.els) out.push(e);
  }
  return out;
}

function shells(live: El[], P: Float32Array): El[][] {
  const parent = live.map((_, i) => i);
  const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const seen = new Map<string, number>();
  live.forEach((e, i) => {
    const ny = Math.abs(e.n[1]);
    if (e.r || e.lit || ny < 0.08 || ny > 0.985 || e.A > 60) return;
    for (const v of e.v) {
      const k = `${e.key}|${q(P[v * 3], 10)},${q(P[v * 3 + 1], 10)},${q(P[v * 3 + 2], 10)}`;
      const j = seen.get(k);
      if (j === undefined) { seen.set(k, i); continue; }
      const a = find(i), b = find(j); if (a !== b) parent[a] = b;
    }
  });
  const m = new Map<number, El[]>();
  live.forEach((e, i) => { const r = find(i); const l = m.get(r); if (l) l.push(e); else m.set(r, [e]); });
  return [...m.values()];
}

function specDist(a: FacadeSpec, b: FacadeSpec, plain: boolean) {
  const cd = (x: string, y: string) => { const A = rgbOf(x), B = rgbOf(y); return (Math.abs(A[0] - B[0]) + Math.abs(A[1] - B[1]) + Math.abs(A[2] - B[2])) / 255; };
  const glow = (a.glowMode !== b.glowMode ? 3 : 0) + (a.glowMode !== 'none' ? cd(a.glow, b.glow) + Math.abs(a.height - b.height) / 20 : 0);
  if (plain) return glow + Math.abs(a.wear - b.wear) * 0.5;
  return glow + cd(a.wall, b.wall) * 2 + cd(a.glass, b.glass) + (a.pattern !== b.pattern ? 1.5 : 0) + Math.abs(a.win[0] * a.win[1] - b.win[0] * b.win[1]) * 2 + Math.abs(a.lit - b.lit) * 1.5 + (a.interior !== b.interior ? 0.5 : 0) + Math.abs(Math.log(a.bay / b.bay)) + Math.abs(Math.log(a.floor / b.floor)) * 3 + (a.glowMode === 'edges' || a.glowMode === 'bands' ? 2 : 0);
}

function emit(els: El[], d: MeshData, rec: Recorder, g: Sink) {
  const P = d.pos, N = d.nrm, U = d.uv, C = d.tint, K = d.kind, S = d.slot;
  // keep the dominant facade slots
  const use = new Map<number, number>(), base = new Map<number, number>();
  for (const e of els) { const m = e.kind === K_FACADE || e.kind === K_PANE ? use : base; m.set(e.slot, (m.get(e.slot) ?? 0) + e.A); }
  const ranked = [...use].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const tot = [...use.values()].reduce((a, b) => a + b, 0);
  const kept: number[] = [], map = new Map<number, number>();
  const nearest = (s: number, plain: boolean) => { let best = kept[0], bd = Infinity; for (const k of kept) { const v = specDist(rec.specs[s], rec.specs[k], plain); if (v < bd) { bd = v; best = k; } } return [best, bd]; };
  for (const s of ranked) {
    if (kept.length && (kept.length >= 7 || (kept.length >= 3 && use.get(s)! < tot * 0.03))) { const [k, dist] = nearest(s, false); if (kept.length >= 7 || dist < 2.5) { map.set(s, map.get(k)!); continue; } }
    kept.push(s); map.set(s, g.addFacade(rec.specs[s]));
  }
  const bmap = new Map<number, number>();
  for (const [s] of [...base].sort((a, b) => b[1] - a[1])) {
    if (map.has(s)) { bmap.set(s, map.get(s)!); continue; }
    if (kept.length) { const [k, dist] = nearest(s, true); if (dist < 1 || kept.length >= 9) { bmap.set(s, map.get(k)!); continue; } }
    const t = g.addFacade(rec.specs[s]); kept.push(s); map.set(s, t); bmap.set(s, t);
  }

  const st = [0, 0, 0, 0, 0, 1, 0, 0, 0];
  const state = (v: number) => {
    const k = K[v * 4];
    st[0] = k; st[1] = K[v * 4 + 1]; st[6] = K[v * 4 + 2]; st[7] = K[v * 4 + 3];
    st[2] = C[v * 4]; st[3] = C[v * 4 + 1]; st[4] = C[v * 4 + 2];
    st[8] = (k === K_FACADE || k === K_PANE ? map : bmap).get(S[v]) ?? 0;
    g.restore(st);
  };
  const put = (v: number) => g.vtx(P[v * 3] + d.ox, P[v * 3 + 1], P[v * 3 + 2] + d.oz, N[v * 4] / 127, N[v * 4 + 1] / 127, N[v * 4 + 2] / 127, U[v * 2], U[v * 2 + 1], Math.min(1, (C[v * 4 + 3] + 0.5) / 255));

  for (const e of els) {
    state(e.v[0]);
    const r = e.r;
    if (r) {
      let { s0, s1, h0, h1 } = r, off = 0;
      const corner = (s: number, h: number, ao: number) => {
        const ds = s - r.s0, dh = h - r.h0, u = r.u0 + r.dus * ds + r.duh * dh, v = r.v0 + r.dvs * ds + r.dvh * dh, a = Math.min(1, (ao + 0.5) / 255);
        if (r.vert) { const pl = r.plane + off; return g.vtx(r.tx * s + r.ox * pl + d.ox, h, r.tz * s + r.oz * pl + d.oz, r.ox, 0, r.oz, u, v, a); }
        return g.vtx(s + d.ox, r.plane, -h + d.oz, 0, 1, 0, u, v, a);
      };
      if (e.kind === K_LIGHT && r.vert) {
        // hold thin light lines near a pixel wide at range
        const w = s1 - s0, h = h1 - h0, min = 0.7, grow = (x: number) => clamp(min / x, 1, 2.2);
        if (w < min && h > w * 4) { const k = grow(w), c = (s0 + s1) / 2; s0 = c - (w * k) / 2; s1 = c + (w * k) / 2; st[6] = Math.max(1, Math.round(st[6] / Math.sqrt(k))); g.restore(st); }
        else if (h < min && w > h * 4) { const k = grow(h), c = (h0 + h1) / 2; h0 = c - (h * k) / 2; h1 = c + (h * k) / 2; st[6] = Math.max(1, Math.round(st[6] / Math.sqrt(k))); g.restore(st); }
        off = 0.12;
      }
      const i = corner(s0, h0, r.ao0); corner(s1, h0, r.ao0); corner(s1, h1, r.ao1); corner(s0, h1, r.ao1);
      g.tri(i, i + 1, i + 2); g.tri(i, i + 2, i + 3);
    } else {
      const i = put(e.v[0]); put(e.v[1]); put(e.v[2]); g.tri(i, i + 1, i + 2);
      if (e.v.length === 4) { put(e.v[3]); g.tri(i, i + 2, i + 3); }
    }
  }
  g.ao = 1;
}
