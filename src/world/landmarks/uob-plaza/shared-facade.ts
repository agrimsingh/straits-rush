// Shared facade shader and tower massing helpers for the Raffles Place towers.
import * as THREE from 'three';
import { extendUber, surface, ringEdges, offsetRing, pointInRing, type Edge, type MeshBuilder, type Ring, type Surface, type SurfaceSpec, type Vec2, type Vec3 } from '../_kit/kit';

export interface Facade {
  wall: number;
  glass: number;
  /** Bay width and storey height in metres. */
  cell: readonly [number, number];
  /** Glazed fraction of the bay. */
  fill: readonly [number, number];
  /** Vertical centre of the opening within the storey, 0..1. */
  centre?: number;
  recess?: number;
  rough?: number;
  metal?: number;
  reflect?: number;
  /** Cladding panel joints per bay [across, up]; 0 = none. */
  joints?: readonly [number, number];
  /** Mullions inside each opening. */
  mullions?: number;
  lit?: number;
  light?: number;
  light2?: number;
  glow?: number;
  /** Bays that switch on together. */
  cluster?: number;
  flood?: number;
  /** Share of the lit glass visible by day. */
  day?: number;
  /** Darker band across each storey: [centre 0..1, half height 0..1, brightness]. */
  band?: readonly [number, number, number];
  variation?: number;
  /** Tall ground-floor glazing with a lit hall behind. */
  lobby?: boolean;
  /** Passed to the layout hook. */
  tag?: number;
  /** Scan, bake and free parameters for the underlying surface. */
  surface?: Pick<SurfaceSpec, 'scan' | 'scanScale' | 'scanStrength' | 'scanMacro' | 'bake' | 'params'>;
}

const STRIDE = 7;
const PARS = /* glsl */`
uniform vec4 uF[FA_N];
float fCov(float x, float lo, float hi, float w) {
  // coverage of periodic interval [lo, hi) (in periods) over a filter of width w periods
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
// coverage of [lo, hi]
float fIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
// Share of a floor's rooms that are lit: most floors stay dark, some are busy.
float fProb(float lit, float row, float seed) {
  float k = lmH(vec2(row * 1.31, 5.7 + seed));
  float zone = lmH(vec2(floor(row / 5.0) * 2.17, 1.3 + seed));
  return lit * (0.1 + 2.6 * k * k) * (0.45 + 1.1 * zone);
}
`;
const CODE = /* glsl */`
if (t7.x < 0.0) {
  int k = int(-t7.x - 1.0 + 0.5) * ${STRIDE};
  vec4 F0 = uF[k], F1 = uF[k + 1], F2 = uF[k + 2], F3 = uF[k + 3], F4 = uF[k + 4], F5 = uF[k + 5], F6 = uF[k + 6];
  vec2 uv = vLmUv;
  vec2 fw = max(fwidth(uv), vec2(1e-4));
  vec2 cell = F0.xy, fill = F0.zw;
  float cy = F1.w, fTag = F3.w, fPhase = vLmInfo.z;
  vec3 wall = vLmColor.rgb, glassC = F1.rgb;
  float mask = 1.0, lit = clamp(F3.z * uLmOccupancy, 0.0, 1.0), flood = vLmInfo.y;
  vec3 floodC = F5.rgb, extra = vec3(0.0), litC = F2.rgb;
  float occ = 1.0, blindsK = 1.0, weatherK = 1.0, scallopK = 1.0, revealK = 1.0, coatK = 0.0, ambK = 1.0, reflK = 1.0;
  float side = floor(atan(lmWorldN.z, lmWorldN.x) * 2.55 + 0.5) + floor(dot(vLmWorld.xz, lmWorldN.xz) / 7.0 + 0.25) * 13.0;
  //LAYOUT
  vec2 g = uv / cell;
  vec2 w = fw / cell;
  vec2 id = floor(g), f = fract(g);
  vec2 lo = vec2(0.5 - fill.x * 0.5, cy - fill.y * 0.5);
  float aa = 1.0 - smoothstep(0.3, 0.8, max(w.x, w.y));
  aa *= uLmDetail > 0.5 ? 1.0 : 0.75;
  float gx = fCov(g.x, lo.x, lo.x + fill.x, w.x);
  float gy = fCov(g.y, lo.y, lo.y + fill.y, w.y);
  // sub-cell detail in metres inside the opening
  vec2 pane = max(cell * fill, vec2(0.05));
  vec2 pm = (f - lo) * cell;
  vec2 pf = clamp(pm / pane, 0.0, 1.0);
  float nm = F6.w + 1.0;
  float mw = 0.035;
  float mulMask = 1.0;
  if (F6.w > 0.5) {
    float q = pm.x / pane.x * nm, qw = fw.x / pane.x * nm;
    float h = mw / pane.x * nm;
    float m = fCov(q, -h, h, qw);
    mulMask = 1.0 - m;
  }
  float cov = gx * gy * mask * mulMask;

  // interior and recess parallax
  vec3 V = normalize(vViewPosition);
  vec3 rv = vec3(dot(-V, lmTg), dot(-V, lmBt), max(dot(V, lmN0), 0.2));
  vec2 par = clamp(rv.xy / rv.z, vec2(-3.0), vec2(3.0));
  float rec = F3.x;
  vec2 ps = pm + par * rec;
  vec2 edge = min(ps, pane - ps);
  float inner = clamp(0.5 + min(edge.x, edge.y) / max(fw.x, fw.y), 0.0, 1.0);
  inner = rec < 0.001 ? 1.0 : mix(1.0 - min(0.45, 0.2 * min(rec * 3.0, 1.0) / revealK), inner, aa);
  vec3 reveal = wall * mix(0.55, ps.y > pane.y ? 0.4 : 0.6, aa) * revealK;

  // room
  vec2 sid = id + vec2(side * 3.1, side * 1.7);
  float grpN = max(F4.w, 1.0);
  vec2 grp = vec2(floor(id.x / grpN + lmH(vec2(id.y, side)) * 2.0), id.y) + side;
  float r1 = lmH(sid + 0.37), r2 = lmH(sid + 7.1), r3 = lmH(grp + 3.3);
  vec2 rm = vec2(mod(id.x, grpN) / grpN + f.x / grpN, f.y) * 2.0 - 1.0;
  vec2 room = rm + par * vec2(3.2 / (cell.x * grpN), 1.6 / cell.y) * 1.6;
  float ceil_ = step(abs(room.x), room.y) * step(1.0, room.y);
  float back = step(max(abs(room.x), abs(room.y)), 1.0);
  float lights = ceil_ * (fCov(g.x * 2.0 + par.x, 0.3, 0.7, w.x * 2.0) * 0.8 + 0.2);
  float inter = mix(mix(0.5, 0.75, back), 1.25, ceil_);
  inter *= 0.75 + 0.35 * pf.y;
  float desk = (1.0 - smoothstep(0.12, 0.22, pf.y)) * step(0.4, fCov(g.x * 1.7 + r1, 0.0, 0.6, 0.05));
  inter *= mix(1.0, 0.45, desk);
  inter = mix(0.7, inter, aa);
  if (t4.x > 0.5) {
    // double-height hall: view ray meets a back wall, pillars and a coffered ceiling
    vec2 hp = vec2(uv.x, mod(uv.y, 12.0)) + par * 7.0;
    float ceilH = step(9.0, hp.y);
    float pil = fCov(hp.x / 8.0, 0.0, 0.18, fw.x / 8.0 + 0.01);
    float cof = fCov(hp.x / 2.5, 0.3, 0.6, fw.x / 2.5 + 0.05) * fCov(hp.y / 2.5, 0.3, 0.6, fw.y / 2.5 + 0.05) * ceilH;
    float mezz = fCov(hp.y / 12.0, 0.36, 0.44, fw.y / 12.0 + 0.02);
    inter = mix(0.65, mix(0.55 + 0.5 * pil - 0.3 * mezz, 0.7 + 1.8 * cof, ceilH), 0.35 + 0.65 * aa);
  }
  float blindH = smoothstep(0.72, 1.0, lmH(grp + 9.1)) * 0.75 * (0.8 + 0.4 * r1);
  float blind = fCov(g.y, lo.y + fill.y * (1.0 - blindH), lo.y + fill.y, w.y) * step(0.01, blindH);
  blind = t4.x > 0.5 ? 0.0 : mix(0.06, blind, aa) * blindsK;

  // cladding
  float macro = lmN(uv * 0.07 + side) * 0.65 + lmN(uv * 0.4 + side) * 0.35;
  wall *= 1.0 + (macro - 0.5) * 0.22 * F6.z;
  if (F6.x > 0.0) {
    vec2 jc = cell / F6.xy;
    vec2 jg = (uv - lo * cell) / jc;
    vec2 jw = fw / jc;
    vec2 jh = min(0.012 / jc, vec2(0.2));
    float jnt = max(fCov(jg.x, -jh.x, jh.x, jw.x), fCov(jg.y, -jh.y, jh.y, jw.y));
    float ja = 1.0 - smoothstep(0.3, 1.0, max(jw.x, jw.y));
    wall *= (1.0 - jnt * 0.42) * (1.0 + (lmH(floor(jg) + side) - 0.5) * 0.12 * F6.z * ja);
  }
  vec4 B = vec4(t5.xyz, 0.0);
  if (B.y > 0.0) wall *= mix(1.0, B.z, fCov(g.y, B.x - B.y, B.x + B.y, w.y));
  // rain streaking under sills and general weathering
  float below = fCov(g.y, lo.y - 0.25, lo.y, w.y) * gx * aa * mask * weatherK;
  wall *= 1.0 - 0.12 * below * lmN(vec2(uv.x * 5.0, id.y * 3.0)) * F6.z;
  wall *= 1.0 + (lmN(vec2(uv.x * 0.9 + side, uv.y * 0.06)) - 0.75) * 0.08 * weatherK;

  vec3 gl = glassC * (0.7 + 0.5 * inter) * (1.0 + (r2 - 0.5) * 0.35 * F6.z * mix(0.4, 1.0, aa));
  gl = mix(gl, vec3(0.32, 0.31, 0.29), blind * 0.55);
  vec3 opening = mix(reveal, gl, inner);
  vec3 col = mix(wall, opening, cov);
  float glassK = cov * inner;

  float rough = mix(F3.y + (macro - 0.5) * 0.12, mix(0.06 + 0.07 * r2, 0.06 + 0.03 * r2, coatK) + blind * 0.25, glassK);
  float coat = mix(F2.w, clamp(F2.w * 0.85 + 0.3 * pow(1.0 - clamp(dot(lmN0, V), 0.0, 1.0), 3.0), 0.0, 1.0), coatK) * reflK;
  float metal = mix(t0.y, min(coat, 1.0) * (1.0 - blind * 0.6), glassK);
  vec2 bump = (vec2(r1, r2) - 0.5) * 0.035 * glassK + (pf - 0.5) * 0.02 * glassK * aa;
  bump += (vec2(lmN(uv * 0.05 + side), lmN(uv * 0.05 + 11.0)) - 0.5) * 0.05 * glassK;
  bump *= 1.0 - 0.6 * coatK;
  occ *= mix(1.0, 0.8 + 0.2 * (1.0 - pf.y), cov * min(rec * 3.0, 1.0) * aa) * ambK;

  // lit offices
  float prob = fProb(lit, id.y, F3.w);
  float on = t4.x > 0.5 ? 1.0 : step(mix(r3, r1, 0.15), prob);
  float tone = lmH(grp + 17.0);
  vec3 lc = mix(litC, F4.rgb, smoothstep(0.55, 1.0, tone)) * (t4.x > 0.5 ? 0.9 : (0.35 + 0.85 * lmH(grp + 23.0)) * (0.85 + 0.3 * r1));
  vec3 near_ = lc * on * mix((inter + (t4.x > 0.5 ? 0.0 : lights) * 1.2) * 1.15, 0.55, blind);
  vec3 em = vec3(0.0);
  float gate = max(uLmNight, F5.w);
  if (gate > 0.001 && lit > 0.0) {
    // Keep whole lit rooms while they span a few pixels, then coarser clusters over a dim mass.
    float roomAA = t4.x > 0.5 ? aa : max(aa, 1.0 - smoothstep(0.45, 1.0, max(w.y, w.x / grpN)));
    vec3 far_ = vec3(0.0);
    if (roomAA < 1.0) {
      vec2 fs = vec2(grpN, 1.0) * exp2(max(ceil(log2(max(vec2(w.x / grpN * 1.5, w.y * 2.2), vec2(1e-3)))), 0.0));
      vec2 fg = g / fs - 0.5, fid = floor(fg), ffr = smoothstep(0.25, 0.75, fract(fg));
      for (int k = 0; k < 4; k++) {
        vec2 o = vec2(float(k & 1), float(k >> 1));
        vec2 wgt = mix(1.0 - ffr, ffr, o), c = (fid + o) * fs;
        float row = c.y + floor(fs.y * 0.5);
        float pr = fProb(lit, row, F3.w);
        float onF = t4.x > 0.5 ? 1.0 : step(lmH(c + side + 3.3), pr);
        far_ += wgt.x * wgt.y * onF * mix(litC, F4.rgb, smoothstep(0.55, 1.0, lmH(c + side + 17.0))) * (t4.x > 0.5 ? 0.6 : 0.25 + 0.5 * lmH(c + side + 23.0));
      }
    }
    em = mix(far_, near_ * mix(0.7, 1.0, aa), roomAA) * glassK * gate;
  }
  // floodlight, broken into soft scallops
  float scal = mix(1.0, 0.7 + 0.55 * pow(0.5 + 0.5 * cos(uv.x * 1.2), 2.0), scallopK);
  em += floodC * flood * scal * wall * (1.0 - cov * 0.8) * uLmNight + extra * uLmNight;

#ifndef SR_LIT
  float wk = uLmWetU;
  col *= 1.0 - 0.25 * wk * (1.0 - glassK);
  rough = mix(rough, min(rough, 0.3), wk);
#endif
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal *= 0.35; rough = max(rough, 0.3);
#endif
  diffuseColor.rgb = col;
  roughnessFactor = clamp(rough, 0.04, 1.0);
  metalnessFactor = clamp(metal, 0.0, 1.0);
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  totalEmissiveRadiance += em * uLmGlow;
  lmOcc = occ;
  lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#ifdef SR_LIT
  srPorosity = (1.0 - metal) * smoothstep(0.2, 0.9, rough);
#endif
//POST
} else if (t5.w < 0.0) {
  totalEmissiveRadiance += t3.rgb * diffuseColor.rgb * vLmInfo.y * uLmNight * uLmGlow - lmEmit;
}
`;

export interface Palette {
  /** Kit surface routed through the same draw call. */
  s(spec: SurfaceSpec): Surface;
  f(spec: Facade): Surface;
  /** Kit surface whose albedo is also floodlit at night, scaled by per-vertex glow. Base glow must be unset. */
  wash(spec: SurfaceSpec, color: number, intensity?: number): Surface;
}

const lin = (hex: number, k = 1) => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };
const cache = new Map<string, Palette>();

/**
 * One material for a whole tower. `layout` is GLSL run before the facade pattern; it may read uv, fw, fTag, fPhase,
 * side and write cell, fill, cy, mask, wall, glassC, lit, litC, flood, floodC, extra, occ, blindsK, uv.
 * Also weatherK, scallopK, revealK (reveal brightness), coatK (0..1 calmer coated glass), ambK (ambient occlusion) and reflK.
 * `pars` adds GLSL helper functions for the layout. `post` runs after a facade fragment is shaded and may adjust
 * the outputs; `rest` runs for every other surface of the palette.
 */
export function palette(id: string, layout = '', slots = 16, pars = '', hooks: { post?: string; rest?: string; lit?: string; uniforms?: Record<string, THREE.IUniform> } = {}): Palette {
  const hit = cache.get(id);
  if (hit) return hit;
  const data = Array.from({ length: slots * STRIDE }, () => new THREE.Vector4());
  const uber = extendUber({
    id: 'raffles-towers-' + id,
    pars: PARS.replace('[FA_N]', `[${slots * STRIDE}]`) + pars,
    code: (hooks.post ? CODE.replace('//POST', hooks.post) : CODE).replace('//LAYOUT', layout) + (hooks.rest ? `if (t7.x >= 0.0) {
${hooks.rest}
}` : ''),
    lit: hooks.lit,
    uniforms: { uF: { value: data }, ...hooks.uniforms },
  });
  const known = new Map<string, Surface>();
  const p: Palette = {
    s: (spec) => surface({ ...spec, uber }),
    wash: (spec, color, intensity = 1) => surface({ ...spec, uber, glow: { mode: 'emit', color, intensity, day: -1 } }),
    f(o) {
      const key = JSON.stringify(o), h = known.get(key);
      if (h) return h;
      const i = known.size;
      if (i >= slots) throw new Error('too many facades in ' + id);
      const G = o.glow ?? 1;
      const set = (n: number, a: number[]) => data[i * STRIDE + n].set(a[0], a[1], a[2], a[3]);
      set(0, [o.cell[0], o.cell[1], o.fill[0], o.fill[1]]);
      set(1, [...lin(o.glass), o.centre ?? 0.5]);
      set(2, [...lin(o.light ?? 0xffd7a0, G), o.reflect ?? 0.6]);
      set(3, [o.recess ?? 0.2, o.rough ?? 0.6, o.lit ?? 0.3, o.tag ?? 0]);
      set(4, [...lin(o.light2 ?? 0xd6e4ff, G), o.cluster ?? 3]);
      set(5, [...lin(o.flood ?? 0xffc480), o.day ?? 0]);
      set(6, [o.joints?.[0] ?? 0, o.joints?.[1] ?? 1, o.variation ?? 0.6, o.mullions ?? 0]);
      const b = o.band ?? [0, 0, 1];
      const s = surface({
        ...o.surface,
        color: o.wall, pattern: 'plain', cell: o.cell, roughness: o.rough ?? 0.6, metalness: o.metal ?? 0, variation: 0, grime: 0, uber, shift: b[0], seed: i,
        glow: { mode: 'emit', intensity: 0, base: b[1], reach: b[2], speed: -(i + 1), lit: o.lobby ? 1 : 0 },
      });
      known.set(key, s);
      return s;
    },
  };
  cache.set(id, p);
  return p;
}

// ---------- massing ----------
export type Flood = number | ((x: number, y: number, z: number) => number);
export interface FaceOpts {
  /** Solid margin kept at each end of a face, in metres. */
  margin?: number | ((e: Edge) => [number, number]);
  plain?: Surface;
  /** Night flood strength; facades only. */
  flood?: Flood;
  /** Heights at which to split faces so gradients resolve. */
  rows?: readonly number[];
  ao?: (x: number, y: number, z: number) => number;
  /** Pick a surface per edge; null skips the edge. */
  face?: (e: Edge, i: number) => Surface | null;
  /** Fit whole bays (default) or use metres along the face plane so grid lines stay put across tiers. */
  fit?: boolean | 'world';
  /** Use this many bays regardless of length. */
  bays?: (e: Edge) => number;
  /** 0..1 along each face in the phase channel, or a function. */
  phase?: boolean | ((e: Edge, t: number, y: number) => number);
  crease?: number;
  /** Added to u on every face. */
  uOffset?: number;
  /** Multiplier on flood per face. */
  floodFace?: (e: Edge) => number;
  /** Called for each glazed run, to build geometry aligned with its bays. */
  onFace?: (f: FaceRun) => void;
}
export interface FaceRun {
  e: Edge; surf: Surface; y0: number; y1: number;
  /** Metres along the edge covered by the run, and the number of bays fitted into it. */
  t0: number; t1: number; bays: number;
  /** u at distance t along the edge. */
  u: (t: number) => number;
  flood: number; phase: (t: number, y: number) => number;
}

/** Facade walls around a ring (or open polyline with `open`). */
export function faces(b: MeshBuilder, s: Surface, ring: Ring, y0: number, y1: number, o: FaceOpts & { open?: boolean; roofAt?: (x: number, z: number) => number } = {}) {
  const list: Edge[] = o.open ? ring.slice(0, -1).map((a, i) => edgeOf(a, ring[i + 1])) : ringEdges(ring);
  const concave = list.map((e, i) => {
    if (o.open && i === 0) return 0;
    const p = list[(i + list.length - 1) % list.length];
    // turning right (clockwise) is a concave corner
    const d1 = [p.n[1], -p.n[0]], d2 = [e.n[1], -e.n[0]];
    return Math.min(1, Math.max(0, d1[0] * d2[1] - d1[1] * d2[0]) * 1.3);
  });
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const surf = o.face ? o.face(e, i) : s;
    if (!surf) continue;
    const dx = (e.b[0] - e.a[0]) / e.len, dz = (e.b[1] - e.a[1]) / e.len;
    const cw = surf.cell[0];
    let [m0, m1] = typeof o.margin === 'function' ? o.margin(e) : [o.margin ?? 0, o.margin ?? 0];
    if (!o.plain || b.lod === 2) m0 = m1 = 0;
    if (o.plain && e.len - m0 - m1 < cw * 0.55) { m0 = e.len; m1 = 0; }
    const core = e.len - m0 - m1;
    const bays = o.bays ? o.bays(e) : Math.max(1, Math.round(core / cw));
    const world = o.fit === 'world';
    const u0 = world ? e.a[0] * dx + e.a[1] * dz : 0;
    const sc = world || o.fit === false || core <= 0 ? 1 : (bays * cw) / core;
    const c0 = concave[i] * (o.crease ?? 0.35), c1 = (o.open && i === list.length - 1 ? 0 : concave[(i + 1) % list.length]) * (o.crease ?? 0.35);
    const fk = o.floodFace ? o.floodFace(e) : 1;
    const ys = [y0];
    for (const y of o.rows ?? []) if (y > ys[ys.length - 1] + (b.lod === 2 ? 12 : 0.04) && y < y1 - 0.05) ys.push(y);
    ys.push(y1);
    const strip = (sf: Surface, t0: number, t1: number, U: (t: number) => number, wall: boolean) => {
      if (t1 - t0 < 0.01) return;
      const ts = [t0];
      if (b.lod < 2) { if (t0 < 3 && t1 > 3.2 && c0 > 0) ts.push(3); if (e.len - t1 < 3 && e.len - t0 > 3.5 && c1 > 0) ts.push(e.len - 3); }
      ts.push(t1);
      let ao = 1, gl = 0, ph = 0;
      b.shade({ ao: () => ao, glow: () => gl, phase: () => ph }, () => {
        b.begin(sf);
        let prev: number[] = [];
        for (const t of ts) {
          const x = e.a[0] + dx * t, z = e.a[1] + dz * t;
          const ca = 1 - c0 * Math.max(0, 1 - t / 3) - c1 * Math.max(0, 1 - (e.len - t) / 3);
          const top = o.roofAt ? o.roofAt(x, z) : y1;
          const cur = ys.map((yy, j) => {
            const y = o.roofAt ? (j === ys.length - 1 ? top : Math.min(yy, top)) : yy;
            ao = ca * (o.ao ? o.ao(x, y, z) : 1);
            const fl = (typeof o.flood === 'function' ? o.flood(x, y, z) : o.flood ?? 0) * fk;
            gl = wall || (sf.spec.glow?.day ?? 0) < 0 ? fl : 1;
            ph = o.phase === true ? t / e.len : typeof o.phase === 'function' ? o.phase(e, t, y) : 0;
            return b.vert(x, y, z, e.n[0], 0, e.n[1], U(t), y);
          });
          for (let j = 1; j < cur.length && prev.length; j++) { b.tri(prev[j - 1], cur[j - 1], cur[j]); b.tri(prev[j - 1], cur[j], prev[j]); }
          prev = cur;
        }
      });
    };
    const custom = (surf.spec.glow?.speed ?? 1) < 0;
    if (o.plain) { strip(o.plain, 0, m0, (t) => t, false); strip(o.plain, e.len - m1, e.len, (t) => t, false); }
    if (core > 0) strip(surf, m0, e.len - m1, (t) => (world ? u0 + t : (t - m0) * sc) + (o.uOffset ?? 0), custom);
    if (core > 0 && o.onFace) o.onFace({
      e, surf, y0, y1, t0: m0, t1: e.len - m1, bays, u: (t) => (world ? u0 + t : (t - m0) * sc) + (o.uOffset ?? 0),
      flood: (typeof o.flood === 'number' ? o.flood : 0) * fk,
      phase: (t, y) => (o.phase === true ? t / e.len : typeof o.phase === 'function' ? o.phase(e, t, y) : 0),
    });
  }
}

export function edgeOf(a: Vec2, c: Vec2): Edge {
  const len = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1e-9, dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len;
  return { a, b: c, len, mid: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2], n: [-dz, dx], rotY: Math.atan2(-dz, dx), heading: Math.atan2(dz, -dx) };
}

/** Uplights standing on ledges: each entry is [ledge height, reach, strength]. */
export function uplights(list: readonly (readonly [number, number, number])[], floor = 0): Flood {
  return (_x, y) => {
    let v = floor;
    for (const [base, reach, k] of list) if (y >= base - 0.01 && y < base + reach * 3) v += k * Math.exp(((base - y) / reach) * 1.4);
    return v;
  };
}
/** Split heights that resolve uplights. */
export const uplightRows = (list: readonly (readonly [number, number, number])[]) =>
  list.flatMap(([base, r]) => [base - 0.05, base, base + r * 0.35, base + r * 0.9, base + r * 1.8, base + r * 3]).sort((a, b) => a - b);

/** Parapet or cornice ring along each edge. */
export function ledge(b: MeshBuilder, s: Surface, ring: Ring, y: number, out = 0.2, h = 0.5, inset = 0.3, keep?: (x: number, z: number) => boolean) {
  const o = offsetRing(ring, out), i = inset > 0 ? offsetRing(ring, -inset) : [];
  if (!keep) { b.extrude(s, o, y, y + h, { holes: inset > 0 ? [i] : [], bottom: out > 0, smooth: 0 }); return; }
  for (const e of ringEdges(ring)) {
    if (!keep(e.mid[0] + e.n[0] * 0.3, e.mid[1] + e.n[1] * 0.3)) continue;
    b.at(e.mid[0], 0, e.mid[1], e.rotY, () => b.box(s, [-e.len / 2 - out * 0.4, y, -inset], [e.len / 2 + out * 0.4, y + h, out], { bottom: out > 0 }));
  }
}

export interface Tier extends FaceOpts { ring: Ring; top: number; surf: Surface }
/** Stack shrinking tiers bottom to top. */
export function stack(b: MeshBuilder, bottom: number, tiers: readonly Tier[], roof: Surface, parapet?: { s: Surface; h?: number; glow?: number }) {
  let y = bottom;
  tiers.forEach((t, i) => {
    faces(b, t.surf, t.ring, y, t.top, t);
    b.cap(roof, t.ring, t.top);
    const next = tiers[i + 1];
    if (parapet && b.lod < 2) b.shade({ glow: parapet.glow ?? 1 }, () => ledge(b, parapet.s, t.ring, t.top, 0.08, parapet.h ?? 1, 0.35, next ? (x, z) => outside(next.ring, x, z) : undefined));
    y = t.top;
  });
}
const outside = (r: Ring, x: number, z: number) => !pointInRing(x, z, r);

/** Vertical polygon in a facade frame: shape in (x, y), extruded from z0 to z1. Convex only. */
export function slab(b: MeshBuilder, s: Surface, pts: readonly Vec2[], z0: number, z1: number, back = true) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q2 = pts[(i + 1) % pts.length]; a += p[0] * q2[1] - q2[0] * p[1]; }
  const P = a < 0 ? pts.slice().reverse() : pts;
  b.poly(s, P.map(([x, y]) => [x, y, z1]));
  if (back) b.poly(s, P.map(([x, y]): Vec3 => [x, y, z0]).reverse());
  for (let i = 0; i < P.length; i++) {
    const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length];
    b.quad(s, [x0, y0, z1], [x0, y0, z0], [x1, y1, z0], [x1, y1, z1]);
  }
}

/** Wall with a round- or flat-headed opening in the current facade frame. */
export function archWall(b: MeshBuilder, s: Surface, w: number, y0: number, y1: number, ow: number, spring: number, rise: number, z0: number, z1: number, seg = 8, foot = y0) {
  const hw = w / 2, ho = ow / 2;
  if (foot > y0) b.box(s, [-hw, y0, z0], [hw, foot, z1]);
  b.box(s, [-hw, foot, z0], [-ho, y1, z1]);
  b.box(s, [ho, foot, z0], [hw, y1, z1]);
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI, a1 = ((i + 1) / seg) * Math.PI;
    const x0 = -Math.cos(a0) * ho, x1 = -Math.cos(a1) * ho, h0 = spring + Math.sin(a0) * rise, h1 = spring + Math.sin(a1) * rise;
    b.quad(s, [x0, h0, z1], [x1, h1, z1], [x1, y1, z1], [x0, y1, z1]);
    b.quad(s, [x1, h1, z0], [x0, h0, z0], [x0, y1, z0], [x1, y1, z0]);
    b.quad(s, [x0, h0, z0], [x1, h1, z0], [x1, h1, z1], [x0, h0, z1]);
  }
  b.quad(s, [-ho, y1, z1], [ho, y1, z1], [ho, y1, z0], [-ho, y1, z0]);
}

/** Flat polygon with any winding, turned to face `n`. */
export function faceTo(b: MeshBuilder, s: Surface, pts: readonly Vec3[], n: Vec3) {
  const [a, c, d] = [pts[0], pts[1], pts[2]];
  const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
  const cr = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  b.poly(s, cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] < 0 ? pts.slice().reverse() : pts);
}
