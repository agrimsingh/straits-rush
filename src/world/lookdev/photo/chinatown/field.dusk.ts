// Traced light inside the live dusk stage on Maxwell Road. The field sits in extra rows of the city
// data texture, so it needs no sampler, and every surface the stage lights receives it.
import { setSlot } from '../../../../render/lighting/shared/state';
import type { DuskExtension } from '../../../../render/lighting/step/dusk-live/api';

/** Layout of the field, in texels. `GW` x `GH` ground samples cover `LEN` metres and `REACH` either side. */
export const F = { N: 64, ROUTE: 301, GW: 96, GH: 300, LEN: 300, REACH: 22, ND: 16, NS: 75, PREACH: 30, FADE: 16 };
const IDX = 4, ROUTE = IDX + F.N * F.N, GROUND = ROUTE + F.ROUTE * 2, PROBE = GROUND + F.GW * F.GH, END = PROBE + F.ND * F.NS * 36;
export const AT = { IDX, ROUTE, GROUND, PROBE };
/** Free slot of the shared uniforms: x is the weight of the traced light. */
const SLOT = 49;

const MEAN = 1.118, SIDE = 0.3755, UP = 1.0592, WALL = 1.15, FAR = 0.15, SHEEN = 1.5;
const g = (v: number) => v.toFixed(4);

export const field = {
  data: null as Float32Array | null,
  upload: () => {},
  show: (w: number) => setSlot(SLOT, w),
};

/**
 * Light on the crowns between `from` and `to` metres into the stretch, where replanted trees no longer stand in the
 * shade the bake holds. `even` pulls that shade toward `level`; `left` and `right` scale it on either side; `lamp`
 * scales lamp light; `top` brightens the upper crown against its underside; `sat` scales colour; `glow` adds warm fill.
 */
export interface CrownLight { from: number; to: number; even: number; level: number; left: number; right: number; lamp: number; top: number; sat: number; glow: number }
let crowns: CrownLight | null = null;
// Texels 1 to 3 of the header are free.
function writeCrowns() {
  const c = crowns;
  if (!field.data) return;
  field.data.set(c ? [c.to, c.from, c.even, c.level, c.left, c.right, c.lamp, c.top, c.sat, c.glow, 0, 0] : new Array(12).fill(0), 4);
  field.upload();
}
export function lightCrowns(c: CrownLight | null) { crowns = c; writeCrowns(); }

function pars(base: number) {
  const b = (o: number) => base + o;
  return /* glsl */ `
// Route coordinates of p: metres from the start, lateral, height above the road, coverage.
vec4 clLoc(vec3 p) {
  float on = srEnv[${SLOT}].x;
  if (on <= 0.0) return vec4(0.0);
  vec4 H = srDuskAt(${b(0)});
  ivec2 c = ivec2(floor((p.xz - H.xy) * H.z));
  if (c.x < 0 || c.y < 0 || c.x >= ${F.N} || c.y >= ${F.N}) return vec4(0.0);
  int i = int(srDuskAt(${b(IDX)} + c.y * ${F.N} + c.x).x);
  if (i < 0) return vec4(0.0);
  vec4 A = srDuskAt(${b(ROUTE)} + i * 2), B = srDuskAt(${b(ROUTE) + 1} + i * 2);
  int j = clamp(i + int(floor(dot(p.xz - A.xz, B.zw))), 0, ${F.ROUTE - 1});
  if (j != i) { A = srDuskAt(${b(ROUTE)} + j * 2); B = srDuskAt(${b(ROUTE) + 1} + j * 2); }
  vec2 r = p.xz - A.xz;
  float s = float(j) + dot(r, B.zw), d = dot(r, B.xy);
  float w = smoothstep(0.0, ${g(F.FADE)}, min(s, ${g(F.LEN)} - s)) * (1.0 - smoothstep(${g(F.REACH - 5)}, ${g(F.REACH)}, abs(d)));
  return vec4(s, d, p.y - A.y, w * on);
}
vec3 clBil(int o, vec2 f, ivec2 n) {
  f = clamp(f, vec2(0.0), vec2(n - 1));
  ivec2 i = min(ivec2(f), n - 2); vec2 u = f - vec2(i); int k = o + i.y * n.x + i.x;
  return mix(mix(srDuskAt(k).rgb, srDuskAt(k + 1).rgb, u.x), mix(srDuskAt(k + n.x).rgb, srDuskAt(k + n.x + 1).rgb, u.x), u.y);
}
vec3 clGround(vec4 r) {
  return clBil(${b(GROUND)}, vec2(r.y * ${g(0.5 / F.REACH)} + 0.5, r.x / ${g(F.LEN)}) * vec2(${g(F.GW)}, ${g(F.GH)}) - 0.5, ivec2(${F.GW}, ${F.GH}));
}
float clH(float h) {
  return h < 1.6 ? (h - 0.4) / 1.2 : h < 3.5 ? 1.0 + (h - 1.6) / 1.9 : h < 6.5 ? 2.0 + (h - 3.5) / 3.0 : h < 11.0 ? 3.0 + (h - 6.5) / 4.5 : 4.0 + (h - 11.0) / 7.0;
}
vec3 clFace(int face, vec3 f) {
  const int st = ${F.ND * F.NS};
  int k = min(int(f.z), 4), at = ${b(PROBE)} + (face * 6 + k) * st;
  return mix(clBil(at, f.xy, ivec2(${F.ND}, ${F.NS})), clBil(at + st, f.xy, ivec2(${F.ND}, ${F.NS})), f.z - float(k));
}
vec3 clGrid(vec4 r) { return vec3(vec2(r.y * ${g(0.5 / F.PREACH)} + 0.5, r.x / ${g(F.LEN)}) * vec2(${g(F.ND)}, ${g(F.NS)}) - 0.5, clamp(clH(r.z), 0.0, 5.0)); }
vec3 clProbe(vec4 r, vec3 nw) {
  vec4 B = srDuskAt(${b(ROUTE) + 1} + clamp(int(r.x), 0, ${F.ROUTE - 1}) * 2);
  vec3 n = vec3(dot(nw.xz, B.xy), nw.y, dot(nw.xz, B.zw)), w = n * n, f = clGrid(r), e = vec3(0.0);
  if (w.x > 0.02) e += w.x * clFace(n.x > 0.0 ? 0 : 1, f);
  if (w.y > 0.02) e += w.y * clFace(n.y > 0.0 ? 2 : 3, f);
  if (w.z > 0.02) e += w.z * clFace(n.z > 0.0 ? 4 : 5, f);
  return e;
}
// Foliage keeps its own colour and takes the traced occlusion.
void clLeaf(vec3 p, inout vec3 c, inout vec3 lamp) {
  vec4 r = clLoc(p);
  if (r.w <= 0.0) return;
  float e = dot(clFace(2, clGrid(r)), SRD_W) / ${g(UP)};
  float k = clamp(e, 0.55, 1.4);
  vec4 T = srDuskAt(${b(1)});
  if (T.x > 0.0) {
    float w = smoothstep(T.y, T.y + 10.0, r.x) * (1.0 - smoothstep(T.x, T.x + 10.0, r.x)) * smoothstep(3.0, 5.0, r.z);
    if (w > 0.0) {
      vec4 U = srDuskAt(${b(2)}), V = srDuskAt(${b(3)});
      float q = mix(k, T.w, T.z) * mix(U.y, U.x, smoothstep(-3.0, 3.0, r.y)) * (1.0 + U.w * (smoothstep(5.0, 14.0, r.z) * 2.0 - 1.0));
      k = mix(k, q, w);
      c = srDuskSat(c, mix(1.0, V.x, w));
      lamp = lamp * mix(1.0, U.z, w) + vec3(1.0, 0.9, 0.78) * (V.y * w * r.w);
    }
  }
  c *= mix(1.0, k, r.w);
}
// People and karts take the level and colour of the light around them.
void clBody(vec3 p, vec3 n, inout vec3 c, inout vec3 lamp) {
  vec4 r = clLoc(p);
  if (r.w <= 0.0) return;
  vec3 e = clProbe(r, normalize(n + vec3(0.0, 0.5, 0.0)));
  float l = max(dot(e, SRD_W), 1e-3), o = clamp(l / ${g(SIDE + (UP - SIDE) * 0.4)}, 0.65, 1.35);
  vec3 own = c + lamp;
  float lo = max(dot(own, SRD_W), 1e-3);
  vec3 traced = dot(own, SRD_W) * o * mix(own / lo, e / l, 0.5);
  c = mix(c, traced, r.w * 0.8); lamp *= 1.0 - r.w * 0.8;
}
`;
}

function late(src: string) {
  let s = src;
  const swap = (a: string, b: string) => {
    if (!s.includes(a)) { console.warn('[china-light] dusk stage changed near', a); return; }
    s = s.replace(a, () => b);
  };
  const after = (a: string, b: string) => swap(a, a + '\n' + b);
  after('vec3 dE = srDuskKnee(srDuskLamps(dP, vec3(0.0, 1.0, 0.0), 1.0, 0.0, Q_spread) * Q_leafLamp, Q_knee);', '  clLeaf(dP, dC, dE);');
  after('vec3 dE = srDuskKnee(srDuskLamps(dP, dN, 0.6, 0.0, Q_spread) * Q_leafLamp, Q_knee);', '  clLeaf(dP, dC, dE);');
  for (const k of ['Q_bodyLamp', 'Q_kartLamp']) after(`vec3 dE = srDuskKnee(srDuskLamps(dP, dN, 0.3, 0.0, Q_spread) * ${k}, Q_knee);`, '  clBody(dP, dN, dSky, dE);');
  // Where the traced light covers fully, the stock sky and lamps are replaced, so skip them.
  swap('  if (dShade > 0.0) dSky *= mix(1.0, srDuskKart(dP, vec3(0.0, 1.0, 0.0)), dShade * 0.6);', `  vec4 cr = clLoc(dP + dG * 0.2);
  cr.w *= 1.0 - smoothstep(16.0, 26.0, cr.z);
  if (dShade > 0.0 && cr.w < 1.0) dSky *= mix(1.0, srDuskKart(dP, vec3(0.0, 1.0, 0.0)), dShade * 0.6);`);
  swap('  vec3 dE = srDuskLamps(dP + dG * 0.05, dLN, 0.1, dShade, mix(Q_wallSpread, Q_spread, dGnd)) * Q_lamp * mix(1.0, srAO, 0.6);',
    '  vec3 dE = cr.w < 1.0 ? srDuskLamps(dP + dG * 0.05, dLN, 0.1, dShade, mix(Q_wallSpread, Q_spread, dGnd)) * Q_lamp * mix(1.0, srAO, 0.6) : vec3(0.0);');
  swap('  vec3 dView = normalize(cameraPosition - dP);', `  float cSheen = 1.0;
  if (cr.w > 0.0) {
    vec3 ce = vec3(0.0);
    if (dGnd > 0.01) ce = clGround(cr) * (1.0 + ${g(FAR)} * smoothstep(6.0, 80.0, length(dP - cameraPosition)));
    if (dGnd < 0.99) {
      // Upright faces keep the stage's mean level; the probes give direction and occlusion.
      vec3 pe = clProbe(cr, dN) / mix(${g(SIDE)}, ${g(UP)}, dUp);
      float o = max(dot(pe, SRD_W), 1e-3);
      pe *= clamp(o, 0.45, 1.8) / o * mix(Q_wall * ${g(0.62 * WALL)}, 0.45, dUp);
      ce = mix(pe, ce, dGnd);
    }
    ce *= dRel * mix(1.0, srAO, 0.7);
#ifdef SRD_PAVE
    ce *= Q_paveSky;
#endif
    if (dShade > 0.0) ce *= mix(1.0, srDuskKart(dP, vec3(0.0, 1.0, 0.0)), dShade * 0.7);
    dSky = mix(dSky, ce, cr.w); dE *= 1.0 - cr.w;
    dOcc = mix(dOcc, clamp(dot(ce, SRD_W) / ${g(MEAN)}, 0.4, 1.4), cr.w);
    cSheen = mix(1.0, ${g(SHEEN)}, cr.w);
  }
  vec3 dView = normalize(cameraPosition - dP);`);
  swap('vec3 dGraze = dS * (Q_graze * dFr * dGnd)', 'vec3 dGraze = dS * (Q_graze * cSheen * dFr * dGnd)');
  return s;
}

const on = typeof location !== 'undefined' && new URLSearchParams(location.search).get('photo') !== '0';

const ext: DuskExtension = {
  rows: Math.ceil(END / 512),
  pars: (base) => pars(base),
  late,
  attach(data, upload) { field.data = data; field.upload = upload; writeCrowns(); },
};
export default on ? ext : null;
