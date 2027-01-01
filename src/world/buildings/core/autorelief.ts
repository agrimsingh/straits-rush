// Adds close-tier relief to geometry that kits emitted: modelled facades, window joinery and thicker trim.
import { emitJoinery, emitModelled, louvres, modelDepth, modelKind, trimBox, windowFrame } from './detail';
import { FACADE_FLOATS, facadeLayout, matId } from './facade';
import type { FacadeLayout } from './facade';
import { clamp, shadeHex } from './geom';
import type { Opening } from './shapes';
import { F_BOTTOM, F_LEFT, F_NOBACK, F_RIGHT, F_TOP, K_FACADE, K_LIGHT, K_PANE, K_PLAIN } from './sink';
import type { Frame, Sink } from './sink';

export const AUTO_RELIEF = {
  /** height above ground that receives relief */
  height: 48,
  /** triangles per building at detail 1 */
  budget: 10000,
  /** triangles per tile */
  tileBudget: 200000,
};

interface Quad { i: number; v: number; f: Frame; w: number; h: number; kind: number }
interface Cand extends Quad { uv: [number, number, number]; slot: number; L: FacadeLayout; ao: number }

/** Placed wear on a wall quad, in the quad's 0..1 coordinates. Emitted after occlusion is baked. */
export interface Wear { v: [number, number, number, number]; s0: number; s1: number; t0: number; t1: number; stain: number; shade: number; soft: number }

/** Emit collected wear as overlays, grouped by neighbourhood. */
export function emitWear(g: Sink, list: Wear[]) {
  const groups = new Map<number, Wear[]>(), P = g.raw().pos;
  for (const w of list) {
    const k = Math.floor(P[w.v[0] * 3] / 32) * 4096 + Math.floor(P[w.v[0] * 3 + 2] / 32);
    const l = groups.get(k); if (l) l.push(w); else groups.set(k, [w]);
  }
  for (const l of groups.values()) {
    g.beginClose([], 'none');
    for (const w of l) {
      const [a, b, c, e] = w.v, f = Math.min(w.soft, (w.s1 - w.s0) * 0.3);
      const cols = f > 0 ? [w.s0, w.s0 + f, w.s1 - f, w.s1] : [w.s0, w.s1], base = g.vertexCount;
      cols.forEach((s, i) => {
        const k = f > 0 && (i === 0 || i === 3) ? 0 : 1;
        g.wearVtx(a, b, c, e, s, w.t0, 0, 0); g.wearVtx(a, b, c, e, s, w.t1, w.stain * k, w.shade * k);
      });
      for (let i = 0; i + 1 < cols.length; i++) { const p = base + i * 2; g.tri(p, p + 2, p + 3); g.tri(p, p + 3, p + 1); }
    }
    g.endClose();
  }
}

const WEARABLE = new Set((['concrete', 'plaster', 'stone', 'granite', 'brick', 'tile', 'rustic'] as const).map(matId));
const RAISED = new Set((['plaster', 'concrete', 'stone', 'tile', 'paint', 'timber'] as const).map(matId));
const M_SHUTTER = matId('shutter'), M_PAINT = matId('paint'), M_TIMBER = matId('timber'), M_METAL = matId('metal');

/** Triangles of one building bucketed on the ground plane. */
class Soup {
  T: Uint32Array; bb: Float32Array; n: number; nt: number;
  private head: Int32Array; private items: Int32Array; private gx: number; private gz: number; private x0: number; private z0: number; private inv: number;
  private seen: Uint32Array; private stamp = 0;
  constructor(readonly P: Float32Array, I: Uint32Array, from: number, to: number, cuts: number[], yLo: number, yHi: number) {
    this.nt = (to - from) / 3;
    const T = (this.T = new Uint32Array(this.nt * 3 + cuts.length)); T.set(I.subarray(from, to)); T.set(cuts, this.nt * 3);
    const n = (this.n = T.length / 3), bb = (this.bb = new Float32Array(n * 6));
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let t = 0; t < n; t++) {
      const a = T[t * 3] * 3, b = T[t * 3 + 1] * 3, c = T[t * 3 + 2] * 3, o = t * 6;
      let A = P[a + 1], B = P[b + 1], C = P[c + 1];
      const lo = A < B ? (A < C ? A : C) : B < C ? B : C, hi = A > B ? (A > C ? A : C) : B > C ? B : C;
      bb[o + 1] = lo; bb[o + 4] = hi;
      if (lo > yHi || hi < yLo) { bb[o + 1] = 1e9; continue; }
      A = P[a]; B = P[b]; C = P[c];
      bb[o] = A < B ? (A < C ? A : C) : B < C ? B : C; bb[o + 3] = A > B ? (A > C ? A : C) : B > C ? B : C;
      A = P[a + 2]; B = P[b + 2]; C = P[c + 2];
      bb[o + 2] = A < B ? (A < C ? A : C) : B < C ? B : C; bb[o + 5] = A > B ? (A > C ? A : C) : B > C ? B : C;
      if (bb[o] < x0) x0 = bb[o]; if (bb[o + 3] > x1) x1 = bb[o + 3]; if (bb[o + 2] < z0) z0 = bb[o + 2]; if (bb[o + 5] > z1) z1 = bb[o + 5];
    }
    if (x0 > x1) { x0 = z0 = x1 = z1 = 0; }
    const size = Math.max(1.5, Math.max(x1 - x0, z1 - z0) / 40);
    this.x0 = x0; this.z0 = z0; this.inv = 1 / size;
    const gx = (this.gx = Math.floor((x1 - x0) * this.inv) + 1), gz = (this.gz = Math.floor((z1 - z0) * this.inv) + 1);
    const head = (this.head = new Int32Array(gx * gz + 1)), inv = this.inv;
    for (let t = 0; t < n; t++) {
      const o = t * 6; if (bb[o + 1] > 1e8) continue;
      const i0 = ((bb[o] - x0) * inv) | 0, i1 = ((bb[o + 3] - x0) * inv) | 0, j1 = ((bb[o + 5] - z0) * inv) | 0;
      for (let j = ((bb[o + 2] - z0) * inv) | 0; j <= j1; j++) for (let i = i0; i <= i1; i++) head[j * gx + i + 1]++;
    }
    for (let i = 0; i < gx * gz; i++) head[i + 1] += head[i];
    const items = (this.items = new Int32Array(head[gx * gz])), cur = head.slice(0, gx * gz);
    for (let t = 0; t < n; t++) {
      const o = t * 6; if (bb[o + 1] > 1e8) continue;
      const i0 = ((bb[o] - x0) * inv) | 0, i1 = ((bb[o + 3] - x0) * inv) | 0, j1 = ((bb[o + 5] - z0) * inv) | 0;
      for (let j = ((bb[o + 2] - z0) * inv) | 0; j <= j1; j++) for (let i = i0; i <= i1; i++) items[cur[j * gx + i]++] = t;
    }
    this.seen = new Uint32Array(n);
  }
  /** Triangles whose bounds touch the box. */
  near(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: number[]) {
    out.length = 0; const st = ++this.stamp, bb = this.bb, inv = this.inv, gx = this.gx;
    const i0 = Math.max(0, Math.floor((x0 - this.x0) * inv)), i1 = Math.min(gx - 1, Math.floor((x1 - this.x0) * inv));
    const j0 = Math.max(0, Math.floor((z0 - this.z0) * inv)), j1 = Math.min(this.gz - 1, Math.floor((z1 - this.z0) * inv));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const c = j * gx + i;
      for (let m = this.head[c], e = this.head[c + 1]; m < e; m++) {
        const t = this.items[m]; if (this.seen[t] === st) continue; this.seen[t] = st;
        const o = t * 6;
        if (bb[o + 1] > y1 || bb[o + 4] < y0 || bb[o] > x1 || bb[o + 3] < x0 || bb[o + 2] > z1 || bb[o + 5] < z0) continue;
        out.push(t);
      }
    }
    return out;
  }
}

/** Obstacle boxes in a wall frame: [s0, h0, s1, h1, d0, d1, tri] each. */
const OB = 7;
class Local {
  o: number[] = [];
  private loc = new Float32Array(9); private tmp: number[] = [];
  constructor(private S: Soup, private ox: number, private oz: number) {}
  gather(f: Frame, s0: number, h0: number, s1: number, h1: number, dLo: number, dHi: number, self: number) {
    const { P, T } = this.S, loc = this.loc, out = this.o; out.length = 0;
    const ox = f.x - this.ox, oz = f.z - this.oz;
    const ax = ox + f.tx * s0, az = oz + f.tz * s0, bx = ox + f.tx * s1, bz = oz + f.tz * s1;
    const ex0 = Math.min(f.nx * dLo, f.nx * dHi), ex1 = Math.max(f.nx * dLo, f.nx * dHi), ez0 = Math.min(f.nz * dLo, f.nz * dHi), ez1 = Math.max(f.nz * dLo, f.nz * dHi);
    const list = this.S.near(Math.min(ax, bx) + ex0, f.y + h0, Math.min(az, bz) + ez0, Math.max(ax, bx) + ex1, f.y + h1, Math.max(az, bz) + ez1, this.tmp);
    for (let m = 0; m < list.length; m++) {
      const t = list[m]; if (t === self || t === self + 1) continue;
      for (let q = 0; q < 3; q++) {
        const v = T[t * 3 + q] * 3, dx = P[v] - ox, dz = P[v + 2] - oz;
        loc[q * 3] = dx * f.tx + dz * f.tz; loc[q * 3 + 1] = P[v + 1] - f.y; loc[q * 3 + 2] = dx * f.nx + dz * f.nz;
      }
      const da = Math.min(loc[2], loc[5], loc[8]), db = Math.max(loc[2], loc[5], loc[8]);
      if (db < dLo || da > dHi) continue;
      let sa = Math.min(loc[0], loc[3], loc[6]), sb = Math.max(loc[0], loc[3], loc[6]);
      let ha = Math.min(loc[1], loc[4], loc[7]), hb = Math.max(loc[1], loc[4], loc[7]);
      if (sb < s0 || sa > s1 || hb < h0 || ha > h1) continue;
      // clip long crossing faces to the slab so neighbours at a corner don't block the whole face
      if (db - da > 0.5) {
        let lo = 1e9, hi = -1e9, l2 = 1e9, h2 = -1e9;
        for (let q = 0; q < 3; q++) {
          const r = (q + 1) % 3, d0 = loc[q * 3 + 2], d1 = loc[r * 3 + 2], p0 = loc[q * 3], p1 = loc[r * 3], y0 = loc[q * 3 + 1], y1 = loc[r * 3 + 1];
          if (d0 >= dLo && d0 <= dHi) { lo = Math.min(lo, p0); hi = Math.max(hi, p0); l2 = Math.min(l2, y0); h2 = Math.max(h2, y0); }
          for (let e = 0; e < 2; e++) {
            const pl = e ? dHi : dLo;
            if ((d0 - pl) * (d1 - pl) < 0) { const u = (pl - d0) / (d1 - d0), s = p0 + (p1 - p0) * u, y = y0 + (y1 - y0) * u; lo = Math.min(lo, s); hi = Math.max(hi, s); l2 = Math.min(l2, y); h2 = Math.max(h2, y); }
          }
        }
        if (lo > hi) continue; sa = lo; sb = hi; ha = l2; hb = h2;
      }
      out.push(sa, ha, sb, hb, da, db, t);
    }
    return out;
  }
}
const hits = (obs: number[], q: Opening, e = 0.02) => {
  for (let m = 0; m < obs.length; m += 4) if (obs[m] < q.s1 - e && obs[m + 2] > q.s0 + e && obs[m + 1] < q.h1 - e && obs[m + 3] > q.h0 + e) return true;
  return false;
};
/** Overlap test over many boxes, bucketed by height. */
function tester(obs: number[], e: number) {
  if (!obs.length) return undefined;
  if (obs.length < 64) return (q: Opening) => hits(obs, q, e);
  const rows = new Map<number, number[]>();
  for (let m = 0; m < obs.length; m += 4) for (let r = Math.floor(obs[m + 1] / 2); r <= Math.floor(obs[m + 3] / 2); r++) {
    let l = rows.get(r); if (!l) rows.set(r, (l = [])); l.push(obs[m], obs[m + 1], obs[m + 2], obs[m + 3]);
  }
  return (q: Opening) => {
    for (let r = Math.floor(q.h0 / 2); r <= Math.floor(q.h1 / 2); r++) { const l = rows.get(r); if (l && hits(l, q, e)) return true; }
    return false;
  };
}

/** Model the facade quads in base index range [from, to) and dress the kit's own windows and trim. */
export function autoRelief(g: Sink, from: number, to: number, budget: number, height = AUTO_RELIEF.height, fine = false): Wear[] {
  const wear: Wear[] = [];
  if (budget < 200 || to - from < 6) return wear;
  const R = g.raw(), P = R.pos, N = R.nrm, U = R.uv, I = R.idx, K = R.kind, C = R.tint, SL = R.slot, F = R.fac;
  const taken = new Set<number>();
  for (const c of R.chunks) for (let q = 0; q < c.hide.length; q += 2) if (c.hide[q] >= from) for (let i = c.hide[q]; i < c.hide[q] + c.hide[q + 1]; i += 3) taken.add(i);
  for (const f of R.infill) if (f.istart >= from) for (let i = f.istart; i < f.istart + f.icount; i += 3) taken.add(i);
  const layouts = new Map<number, FacadeLayout>(), cands: Cand[] = [], panes: Quad[] = [], strips: Quad[] = [], walls: Quad[] = [], flats: Quad[] = [];
  const layout = (slot: number) => { let L = layouts.get(slot); if (!L) { L = facadeLayout(F, slot); layouts.set(slot, L); } return L; };
  const maxY = g.groundY + height;
  for (let i = from; i + 5 < to; i += 3) {
    const a = I[i], b = I[i + 1], c = I[i + 2], e = I[i + 5], kind = K[a * 4];
    if (kind > K_PANE || N[a * 4 + 3] !== 0 || I[i + 3] !== a || I[i + 4] !== c || Math.abs(N[a * 4 + 1]) > 2) continue;
    const ax = P[a * 3], ay = P[a * 3 + 1], az = P[a * 3 + 2], bx = P[b * 3], bz = P[b * 3 + 2], cy = P[c * 3 + 1];
    if (ay > maxY - 2) continue;
    const w = Math.sqrt((bx - ax) ** 2 + (bz - az) ** 2), h = cy - ay;
    if (kind === K_PLAIN && ay < g.groundY + 30 && K[a * 4 + 2] < 12 && w > 0.04 && h > 0.04
      && Math.abs(P[b * 3 + 1] - ay) < 0.01 && Math.abs(P[e * 3 + 1] - cy) < 0.01 && Math.abs(P[c * 3] - bx) + Math.abs(P[c * 3 + 2] - bz) < 0.01 && Math.abs(P[e * 3] - ax) + Math.abs(P[e * 3 + 2] - az) < 0.01
      && !taken.has(i) && !(Math.round(F[SL[a] * FACADE_FLOATS + 41]) & (1 << 19))) {
      const mt = K[a * 4 + 1], tx = (bx - ax) / w, tz = (bz - az) / w;
      const wall = w > 0.6 && h > 0.45 && WEARABLE.has(mt);
      const nx2 = i + 6 < to ? I[i + 6] : -1;
      const boxed = nx2 === a + 4 && K[nx2 * 4] === K_PLAIN && C[nx2 * 4] === C[a * 4] && C[nx2 * 4 + 1] === C[a * 4 + 1] && (N[nx2 * 4] !== N[a * 4] || N[nx2 * 4 + 1] !== N[a * 4 + 1] || N[nx2 * 4 + 2] !== N[a * 4 + 2]);
      const flat = !boxed && RAISED.has(mt) && w < 12 && h < 5 && Math.max(w, h) > 0.3 && ay > g.groundY + 2.5;
      if (wall || flat) {
        const Q: Quad = { i, v: a, f: { x: ax + g.ox, y: ay, z: az + g.oz, tx, tz, nx: -tz, nz: tx, len: w }, w, h, kind };
        if (wall) walls.push(Q);
        if (flat) flats.push(Q);
        if (wall) { i += 3; continue; }
      }
    }
    if (kind === K_PLAIN) {
      const mt = K[a * 4 + 1], thin = Math.min(w, h);
      if (ay > g.groundY + 24 || K[a * 4 + 2] > 12) continue;
      if (mt === M_SHUTTER ? w < 0.3 || w > 3 || h < 0.5 || h > 4 : thin < 0.025 || thin > 0.16 || Math.max(w, h) < 0.4 || (mt !== M_PAINT && mt !== M_TIMBER && mt !== M_METAL)) continue;
      // a box emits its sides right after its front
      const nx2 = I[i + 6];
      if (i + 6 < to && nx2 === a + 4 && K[nx2 * 4] === K_PLAIN && C[nx2 * 4] === C[a * 4] && C[nx2 * 4 + 1] === C[a * 4 + 1] && (N[nx2 * 4] !== N[a * 4] || N[nx2 * 4 + 1] !== N[a * 4 + 1] || N[nx2 * 4 + 2] !== N[a * 4 + 2])) continue;
    } else if (kind === K_PANE ? w < 0.4 || h < 0.5 || w > 8 || h > 5 || ay < g.groundY + 2.5 : w < 0.6 || h < 0.6) continue;
    if (Math.abs(P[b * 3 + 1] - ay) > 0.01 || Math.abs(P[e * 3 + 1] - cy) > 0.01 || Math.abs(P[c * 3] - bx) + Math.abs(P[c * 3 + 2] - bz) > 0.01 || Math.abs(P[e * 3] - ax) + Math.abs(P[e * 3 + 2] - az) > 0.01) continue;
    if (taken.has(i)) continue;
    const tx = (bx - ax) / w, tz = (bz - az) / w, slot = SL[a];
    const Q: Quad = { i, v: a, f: { x: ax + g.ox, y: ay, z: az + g.oz, tx, tz, nx: -tz, nz: tx, len: w }, w, h, kind };
    i += 3;
    if (kind !== K_FACADE) { if (!(Math.round(F[slot * FACADE_FLOATS + 41]) & (1 << 19))) (kind === K_PANE ? panes : strips).push(Q); continue; }
    const k = (U[b * 2] - U[a * 2]) / w, kv = (U[e * 2 + 1] - U[a * 2 + 1]) / h;
    if (k < 0.5 || k > 2 || Math.abs(kv - 1) > 0.02 || Math.abs(U[b * 2 + 1] - U[a * 2 + 1]) > 0.01 || Math.abs(U[e * 2] - U[a * 2]) > 0.01) continue;
    const L = layout(slot);
    if (!L.auto || !modelKind(L) || L.inter === 7) continue;
    cands.push({ ...Q, uv: [U[a * 2], U[a * 2 + 1], k], slot, L, ao: (C[a * 4 + 3] + C[c * 4 + 3]) / 510 });
  }
  if (!cands.length && !panes.length && strips.length < 4 && !walls.length && !flats.length) return wear;

  const cuts: number[] = [], v0 = I[from];
  for (let i = 0; i < R.cut.length; i += 3) if (R.cut[i] >= v0) cuts.push(R.cut[i], R.cut[i + 1], R.cut[i + 2]);
  let yLo = 1e9, yHi = -1e9;
  for (const l of [cands, panes, strips, walls, flats]) for (const c of l) { yLo = Math.min(yLo, c.f.y - 0.5); yHi = Math.max(yHi, Math.min(maxY, c.f.y + c.h) + 0.5); }
  const soup = new Soup(P, I, from, to, cuts, yLo, yHi), loc = new Local(soup, g.ox, g.oz), nt = soup.nt;
  const kindOf = (t: number) => K[soup.T[t * 3] * 4];
  const start = g.closeTris, left = () => budget - (g.closeTris - start);
  const st = g.save(), base0 = g.baseSlot;

  // ---- the kit's own windows and flat trim
  const own = cands.length ? budget * 0.4 : budget;
  const ownLeft = () => own - (g.closeTris - start);
  let open = false, anchor: Frame | null = null;
  const into = (f: Frame) => {
    if (open && anchor && Math.abs(f.x - anchor.x) + Math.abs(f.z - anchor.z) < 30) return;
    g.beginClose(); open = true; anchor = f;
  };
  panes.sort((p, q) => p.f.y - q.f.y);
  for (const c of panes.slice(0, fine ? 500 : 200)) {
    if (ownLeft() < 60) break;
    const a = c.v, e = I[c.i + 5], b = I[c.i + 1];
    if (U[a * 2] > 0.01 || U[a * 2 + 1] > 0.01 || U[b * 2] < 0.99 || U[e * 2 + 1] < 0.99) continue; // part of a larger glazed run
    const L = layout(SL[a]), { w, h, f } = c;
    const ob = loc.gather(f, -0.3, -0.4, w + 0.3, h + 0.3, -0.05, 0.7, (c.i - from) / 3);
    // depth of the surrounding wall and anything covering the glass
    let wall = 0, wallV = -1, covered = 0;
    const front: number[] = [];
    for (let m = 0; m < ob.length; m += OB) {
      const sa = ob[m], ha = ob[m + 1], sb = ob[m + 2], hb = ob[m + 3], da = ob[m + 4], db = ob[m + 5], t = ob[m + 6];
      const ov = Math.max(0, Math.min(sb, w) - Math.max(sa, 0)) * Math.max(0, Math.min(hb, h) - Math.max(ha, 0));
      if (ov > 0 && da > 0.005) covered += ov * 0.5;
      if (db - da < 0.01 && kindOf(t) === K_PLAIN && ha <= -0.05 && hb >= -0.05 && sa <= w / 2 && sb >= w / 2 && da >= -0.04 && (wallV < 0 || da > wall)) { wall = da; wallV = soup.T[t * 3]; }
    }
    if (covered > w * h * 0.35) continue;
    into(f);
    const bars = K[a * 4 + 3] > 0, fw = clamp(0.032 * Math.max(0.8, F[SL[a] * FACADE_FLOATS + 36]), 0.03, 0.045);
    const cols = bars ? Math.min(5, Math.max(1, F[SL[a] * FACADE_FLOATS + 6] * Math.max(1, Math.floor(w / 1.5)))) : 1;
    const rows = bars ? Math.min(3, F[SL[a] * FACADE_FLOATS + 7]) : 1;
    g.baseSlot = SL[a];
    g.surf({ mat: 'paint', color: shadeHex(L.frameCol, 0.75) });
    windowFrame(g, f, 0, 0, w, h, 0, fw, 0.05, cols, rows);
    if (wallV >= 0 && wall > 0.04 && w < 5) {
      for (let m = 0; m < ob.length; m += OB) if (ob[m + 5] > wall + 0.008 && ob[m + 4] < wall + 0.2) front.push(ob[m], ob[m + 1], ob[m + 2], ob[m + 3]);
      g.baseSlot = SL[wallV]; g.surf({ mat: 'plaster', color: L.trim });
      if (!hits(front, { s0: -0.08, h0: -0.14, s1: w + 0.08, h1: 0 }, 0.01)) trimBox(g, f, -0.06, -0.1, wall, w + 0.06, 0.01, wall + 0.12, F_NOBACK);
    }
  }
  strips.sort((p, q) => p.f.y - q.f.y);
  for (const c of strips.slice(0, fine ? 400 : 160)) {
    if (ownLeft() < 20) break;
    const { w, h, f } = c, a = c.v, self = (c.i - from) / 3;
    const ob = loc.gather(f, -0.02, -0.02, w + 0.02, h + 0.02, -0.3, 0.1, self);
    let gap = 1, attached = false, twin = false;
    for (let m = 0; m < ob.length; m += OB) {
      const sa = ob[m], ha = ob[m + 1], sb = ob[m + 2], hb = ob[m + 3], da = ob[m + 4], db = ob[m + 5];
      const mid = sa <= w / 2 && sb >= w / 2 && ha <= h / 2 && hb >= h / 2;
      if (db - da < 0.006) {
        if (mid && da < -0.004) { if (-da < gap) gap = -da; if (da > -0.06 && Math.abs(sb - sa - w) < 0.02 && Math.abs(hb - ha - h) < 0.02) twin = true; }
        else if (mid && da > 0.004 && da < 0.05 && sb - sa > w * 0.9 && hb - ha > h * 0.9) attached = true;
      } else if (da > -0.02 && da < 0.02 && db - da > 0.02 && ((sb - sa < 0.01 && hb - ha > h * 0.8) || (hb - ha < 0.01 && sb - sa > w * 0.8))) attached = true;
    }
    if (attached) continue;
    if (K[a * 4 + 1] === M_SHUTTER) {
      const span = U[I[c.i + 1] * 2] - U[a * 2];
      if (Math.abs(span - 0.5) > 0.02 && Math.abs(span - 1) > 0.02) continue;
      into(f); g.surfFrom(a); g.surf({ mat: 'paint', glow: K[a * 4 + 2] / 60 });
      windowFrame(g, f, 0, 0, w, h, 0, 0.06, 0.035, span > 0.9 ? 2 : 1, 1);
      if (f.y < g.groundY + (fine ? 20 : 11) && ownLeft() > 200) { g.ao = 0.7; louvres(g, f, { s0: 0.06, h0: 0.06, s1: w - 0.06, h1: h - 0.06 }, 0.03, fine ? 0.09 : 0.14, 0.03, false, true); g.ao = 1; }
      continue;
    }
    if (twin || gap < 0.008 || (gap <= 0.05 && RAISED.has(K[a * 4 + 1]))) continue;
    into(f); g.surfFrom(a);
    const th = Math.min(gap, w > h ? 0.05 : 0.04);
    trimBox(g, f, 0, 0, -th, w, h, 0, w > h ? F_TOP | F_BOTTOM : F_LEFT | F_RIGHT, 0.75);
  }
  // flat appliqués just off a wall become shallow relief
  flats.sort((p, q) => p.f.y - q.f.y);
  for (const c of flats.slice(0, fine ? 400 : 160)) {
    if (ownLeft() < 20) break;
    const { w, h, f } = c, a = c.v;
    const ob = loc.gather(f, -0.02, -0.02, w + 0.02, h + 0.02, -0.05, 0.08, (c.i - from) / 3);
    let gap = 0, skip = false;
    for (let m = 0; m < ob.length && !skip; m += OB) {
      const sa = ob[m], ha = ob[m + 1], sb = ob[m + 2], hb = ob[m + 3], da = ob[m + 4], db = ob[m + 5], t = ob[m + 6];
      const mid = sa <= w / 2 && sb >= w / 2 && ha <= h / 2 && hb >= h / 2;
      if (t >= nt) skip = true;
      else if (db - da < 0.006) {
        if (!mid) continue;
        if (da > 0.003) skip = true;
        else if (da < -0.006 && kindOf(t) === K_PLAIN) {
          const o = soup.T[t * 3] * 4;
          if (N[o] * N[a * 4] + N[o + 2] * N[a * 4 + 2] > 15000 && (Math.abs(C[o] - C[a * 4]) + Math.abs(C[o + 1] - C[a * 4 + 1]) + Math.abs(C[o + 2] - C[a * 4 + 2]) > 12 || K[o + 1] !== K[a * 4 + 1])) gap = gap ? Math.min(gap, -da) : -da;
        }
      } else if (da > -0.02 && da < 0.02 && db - da > 0.02 && ((sb - sa < 0.01 && hb - ha > h * 0.8) || (hb - ha < 0.01 && sb - sa > w * 0.8))) skip = true;
    }
    if (skip || !gap) continue;
    into(f); g.surfFrom(a);
    trimBox(g, f, 0, 0, -gap, w, h, 0.035, F_NOBACK, 0.6);
  }
  if (open) { g.endClose(); open = false; }

  // ---- flat facades
  cands.sort((p, q) => Math.floor(p.f.y / 6) - Math.floor(q.f.y / 6) || q.w * q.h - p.w * p.h);
  let area = 0; for (const c of cands) area += c.w * Math.min(c.h, maxY - c.f.y);
  const reach = clamp(height * Math.min(1, (left() * 0.4) / Math.max(1, area)), 12, height);
  for (const c of cands.length > 400 ? cands.slice(0, 400) : cands) {
    const rem = left(); if (rem < 100) break;
    const upTo = Math.min(c.h, g.groundY + reach - c.f.y); if (upTo < 0.6) continue;
    const L = c.L, caps = modelKind(L) === 'caps';
    // glazing set inside the kit's own openings, or behind its piers, gets joinery in front
    const flush = !caps && L.pat !== 11 && (L.recess < 0.04 || c.w < 1.2 || c.h < 1.5 || (c.w < L.bay * 1.05 && c.h < L.floor * 1.05 && (L.x1 - L.x0) * L.bay > c.w * 0.9));
    if (caps && (c.w < 1.2 || c.h < 1.5)) continue;
    const depth = caps || flush ? 0 : Math.min(modelDepth(L), L.pat === 11 ? 1.2 : 0.6);
    const dLo = caps || flush ? -0.02 : -depth - 0.04, dHi = caps ? 0.6 : 0.5;
    const f = c.f;
    const ob = loc.gather(f, -0.3, -0.3, c.w + 0.3, upTo, dLo, dHi, (c.i - from) / 3);
    const obs: number[] = [], crowd: number[] = [], hug: number[] = [];
    for (let m = 0; m < ob.length; m += OB) {
      const sa = ob[m], ha = ob[m + 1], sb = ob[m + 2], hb = ob[m + 3], da = ob[m + 4], db = ob[m + 5], t = ob[m + 6];
      if (t >= nt) { hug.push(sa - 0.3, ha - 0.3, sb + 0.3, hb + 0.3); obs.push(sa - 0.3, ha - 0.3, sb + 0.3, hb + 0.3); crowd.push(sa - 0.3, ha - 0.3, sb + 0.3, hb + 0.3); continue; }
      if (!caps && db > 0.005 && da < 0.14 && sb > -0.1 && sa < c.w + 0.1 && hb > -0.15 && ha < upTo) hug.push(sa, ha, sb, hb);
      if (sb < 0.03 || sa > c.w - 0.03 || hb < 0.03 || ha > upTo - 0.03) continue;
      if (caps) {
        // kit fins and ledges standing in front of a curtain wall can coexist with caps unless they cover it
        if (da > -0.01 && kindOf(t) !== K_LIGHT && (sb - sa < 0.5 || hb - ha < 0.5) && db > 0.15) continue;
        obs.push(sa, ha, sb, hb); continue;
      }
      if (db > 0.01) crowd.push(sa, ha, sb, hb);
      // surfaces wholly in front only matter where they hug the wall
      if (da > 0.12) continue;
      obs.push(sa, ha, sb, hb);
    }
    g.baseSlot = c.slot;
    if (flush) {
      into(f);
      emitJoinery(g, f, c.slot, 0, 0, c.w, c.h, 0, c.uv, { upTo, budget: rem, blocked: tester(hug, 0.08) });
      continue;
    }
    if (open) { g.endClose(); open = false; }
    const blocked = tester(obs, 0.04);
    const crowded = tester(crowd, 0.03) ?? (() => false);
    g.beginClose([c.i, 6]);
    const before = g.closeTris;
    const ok = emitModelled(g, f, c.slot, 0, 0, c.w, c.h, 0, c.uv, { upTo, budget: rem, blocked, crowded, rich: true, fine, fixtures: true, bevel: 0.03, ...(caps ? {} : { depth }) }, c.ao);
    const extra = ok && blocked && !caps;
    if (extra) emitJoinery(g, f, c.slot, 0, 0, c.w, c.h, 0, c.uv, { upTo, budget: rem, only: blocked, blocked: tester(hug, 0.08) });
    if (!ok || g.closeTris - before <= 4) g.cancelClose(); else g.endClose();
  }
  if (open) g.endClose();
  g.baseSlot = base0; g.restore(st);

  // ---- wear under ledges, sills and eaves on plain walls
  walls.sort((p, q) => p.f.y - q.f.y || q.w * q.h - p.w * p.h);
  const cap = fine ? 160 : 70;
  for (const c of walls.slice(0, fine ? 300 : 140)) {
    if (wear.length >= cap) break;
    const { w, h, f } = c, top = Math.min(h, g.groundY + 34 - f.y);
    const ob = loc.gather(f, 0, 0, w, top + 0.05, -0.03, 1.6, (c.i - from) / 3);
    // undersides of things projecting from the wall
    const ledges: number[][] = [];
    for (let m = 0; m < ob.length; m += OB) {
      const sa = Math.max(0, ob[m]), ha = ob[m + 1], sb = Math.min(w, ob[m + 2]), hb = ob[m + 3], da = ob[m + 4], db = ob[m + 5];
      if (da > 0.12 || db < 0.04 || hb - ha > 0.08 || ha < 0.5 || ha > top + 0.05 || sb - sa < 0.35) continue;
      if (N[soup.T[ob[m + 6] * 3] * 4 + 1] > -100) continue;
      const L = ledges.find((q) => Math.abs(q[1] - ha) < 0.06 && sa < q[2] + 0.05 && sb > q[0] - 0.05);
      if (L) { L[0] = Math.min(L[0], sa); L[2] = Math.max(L[2], sb); L[3] = Math.max(L[3], db); } else ledges.push([sa, ha, sb, db]);
    }
    const v: Wear['v'] = [c.v, I[c.i + 1], I[c.i + 2], I[c.i + 5]];
    if (top >= h - 0.01) {
      // windows sitting on the top edge of this piece
      const up = loc.gather(f, 0, h - 0.02, w, h + 0.25, -0.6, 0.05, (c.i - from) / 3).slice();
      for (let m = 0; m < up.length; m += OB) {
        if (kindOf(up[m + 6]) !== K_PANE || up[m + 1] < h - 0.05) continue;
        const sa = Math.max(0, up[m]), sb = Math.min(w, up[m + 2]);
        if (sb - sa > 0.3 && !ledges.some((q) => Math.abs(q[1] - h) < 0.2 && sa < q[2] && sb > q[0])) ledges.push([sa, h, sb, 0.06]);
      }
    }
    for (const [sa, ha, sb, db] of ledges) {
      const len = Math.min(ha, clamp(1.0 + db * 2.5, 1.1, 2.6)), full = sa < 0.1 && sb > w - 0.1;
      wear.push({ v, s0: sa / w, s1: sb / w, t0: (ha - len) / h, t1: Math.min(1, ha / h), stain: db > 0.5 ? 0.45 : 0.9, shade: clamp(0.35 + db * 1.5, 0.4, 1), soft: full ? 0 : 0.12 / w });
    }
    // eaves and parapet tops with nothing above
    if (!ledges.length && h > 2.5 && w > 2 && f.y + h < g.groundY + 34) {
      const up = loc.gather(f, w * 0.3, h + 0.1, w * 0.7, h + 0.6, -0.1, 0.3, (c.i - from) / 3);
      if (!up.length) wear.push({ v, s0: 0, s1: 1, t0: 1 - Math.min(h, 1.8) / h, t1: 1, stain: 0.8, shade: 0.15, soft: 0 });
    }
  }
  return wear;
}
