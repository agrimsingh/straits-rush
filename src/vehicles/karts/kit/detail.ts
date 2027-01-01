/**
 * Per-kart data for the surface detail drawn by the uber shader, and small fittings placed
 * by hand on bodywork.
 */
import type { Builder, Rec } from './builder';
import { Geo, isHero, lathe, madd, mul, type projector, type V3 } from './geo';
import { EMIT, PATTERN, type MaterialRef } from './roles';

/** Flag added to the packed mode channel for every piece of tyre rubber. */
export const TYRE_FLAG = 8;
/** Flag for chassis bodywork. */
export const BODY_FLAG = 16;

/** How the bodywork is finished and kept. */
export type Finish = 'gloss' | 'satin' | 'work' | 'coat';
const FINISH: Record<Finish, number> = { gloss: 0, satin: 1, work: 2, coat: 3 };

/**
 * Marks parts and returns the 16 floats read by the shader:
 * [0] finish, [1] night, [2] brake, [3] rear axle z, [4] rear wheel |x|,
 * [8..11] and [12..15] the front and rear lids.
 */
export function layoutDetail(recs: Rec[], o: { finish?: Finish; wheel?: { c: V3; r: number }; lids?: readonly Lid[] } = {}): Float32Array {
  const d = new Float32Array(16);
  for (const r of recs) {
    if (r.glass) continue;
    const tag = r.o.tag ?? '', pat = r.id[1];
    if (pat === PATTERN.tread || pat === PATTERN.knobby || pat === PATTERN.sidewall) { r.detail = TYRE_FLAG; continue; }
    if (r.bone !== 0) {
      if (tag === 'wheels' && pat === PATTERN.rubber && r.srf[1] < 0.3) r.detail = TYRE_FLAG;
      continue;
    }
    if (tag === 'seat' || tag === 'seatFill' || tag === 'glider' || tag === 'foils' || r.o.fitExempt || r.id[2] !== EMIT.none) continue;
    r.detail = BODY_FLAG;
  }
  d[0] = FINISH[o.finish ?? 'gloss'];
  const w = o.wheel ?? { c: [0.62, 0.25, 0.68] as V3, r: 0.25 };
  d[3] = w.c[2]; d[4] = Math.abs(w.c[0]);
  for (const l of o.lids ?? []) d.set(l, l[0] < 0 ? 8 : 12);
  return d;
}

export interface OnSurface { p: V3; n: V3 }
type Proj = ReturnType<typeof projector>;

/** Point on the top of a body at plan position (x, z). */
export function onDeck(pr: Proj, x: number, z: number): OnSurface | null {
  const h = pr.hit([x, 2, z], [0, -1, 0]);
  return h && { p: h.p, n: h.n[1] < 0 ? mul(h.n, -1) : h.n };
}

/** Flush quarter-turn fasteners on the hero build, mirrored in pairs across x = 0. */
export function fasteners(b: Builder, pts: readonly (OnSurface | null)[], m: MaterialRef = 'steel', r = 0.008) {
  if (!b.hi || !isHero()) return;
  const heads = new Geo(), rings = new Geo();
  for (const s of pts) {
    if (!s) continue;
    const at = madd(s.p, s.n, -0.001);
    rings.merge(lathe([[r * 1.4, 0], [r * 1.35, 0.0025], [r * 0.9, 0.0025]], 10, { crease: 60 }).orient([0, 1, 0], s.n, at));
    heads.merge(lathe([[r, 0.001], [r, 0.0035], [r * 0.75, 0.0048], [0, 0.005]], 10, { crease: 50 }).orient([0, 1, 0], s.n, at));
  }
  b.pair('void', rings, { noOcclude: true }); b.pair(m, heads, { noOcclude: true });
}

/** Removable deck lid centred on x = 0, drawn by the shader: [z0, z1, half-width at z0, half-width at z1]. */
export type Lid = readonly [number, number, number, number];

/** A fastener pair just inside each end of every lid. */
export function lidFasteners(b: Builder, pr: Proj, lids: readonly Lid[], m?: MaterialRef) {
  const k = 0.026;
  fasteners(b, lids.flatMap(([z0, z1, w0, w1]) => [onDeck(pr, w0 - k, z0 + k), onDeck(pr, w1 - k, z1 - k)]), m);
}

/** Per-vertex convex curvature 0..1, where paint rubs first. */
export function edgeMask(g: Geo): Float32Array {
  const n = g.count, P = g.pos, N = g.nrm, I = g.idx, out = new Float32Array(n);
  const key = new Map<number, number>(), id = new Int32Array(n), acc: number[] = [];
  for (let i = 0; i < n; i++) {
    const k = (Math.round(P[i * 3] * 2000) + 8000) * 2.6e8 + (Math.round(P[i * 3 + 1] * 2000) + 8000) * 16000 + Math.round(P[i * 3 + 2] * 2000) + 8000;
    let j = key.get(k);
    if (j === undefined) { j = key.size; key.set(k, j); acc.push(0, 0, 0); }
    id[i] = j;
    for (let c = 0; c < 3; c++) acc[j * 3 + c] += N[i * 3 + c];
  }
  for (let j = 0; j < acc.length; j += 3) { const l = Math.hypot(acc[j], acc[j + 1], acc[j + 2]) || 1; acc[j] /= l; acc[j + 1] /= l; acc[j + 2] /= l; }
  const m = new Float32Array(key.size);
  for (let t = 0; t < I.length; t++) {
    const a = I[t], b = I[t % 3 === 2 ? t - 2 : t + 1], A = id[a], B = id[b];
    if (A === B) continue;
    const e = [0, 1, 2].map((c) => P[b * 3 + c] - P[a * 3 + c]), l = Math.hypot(e[0], e[1], e[2]);
    if (l < 1e-4) continue;
    const dn = [0, 1, 2].map((c) => acc[B * 3 + c] - acc[A * 3 + c]);
    const s = (dn[0] * e[0] + dn[1] * e[1] + dn[2] * e[2]) / l;
    // Long edges would smear the mask across a whole face.
    const v = Math.min(1, Math.max(0, (s / Math.max(l, 0.01) - 12) / 30)) * (1 - Math.min(1, Math.max(0, (l - 0.06) / 0.1)));
    if (v > m[A]) m[A] = v;
    if (v > m[B]) m[B] = v;
  }
  for (let i = 0; i < n; i++) out[i] = m[id[i]];
  return out;
}
