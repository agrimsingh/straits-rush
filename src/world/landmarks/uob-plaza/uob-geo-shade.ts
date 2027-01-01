// Facade shading for the remodelled UOB Plaza. Rides in the landmark's own material and keeps the
// shared facade pattern, so night light starts from the same levels as the rest of the skyline.
import { surface, type BakeSurface, type Surface } from '../_kit/kit';
import { matsWith, WARM, type Mats } from './mats';
import type { Facade, Palette } from './shared-facade';
import { G1, G2 } from './uob-geo-plan';
import { GF_COMMON, GF_GLASS, GF_LAYOUT, GF_LIT, GF_PARS, GF_POST, GF_REST, gfRetune } from './uob-geo-relief';

const f = (v: number) => v.toFixed(2);

// Families in fTag: 11/12 Plaza One shaft/upper, 13/14 Plaza Two shaft/upper, 15 podium, 16/17 crown piers, 18 glazed strip, 19 crown glazing.
// lmU0: modelled, reveal, fill. lmU1: cell, centre, storey shift.
const PARS = /* glsl */`
// 0 photo share, joints, glass gain, spread. 1 stone tint, facet separation. 2 glass tint, saturation.
// 3 window growth, recess, daylight lift, strip gain. 4 lit share, lit gain, flood gain, saturation.
// 5 ambient fill, peak limit, reach, evenness. 6 flood tint, white frames. 7 depth, courses, daylight compression, filter width.
#define G_0 vec4(0.250, 0.700, 0.450, 0.350)
#define G_1 vec4(1.080, 1.030, 0.970, 1.050)
#define G_2 vec4(0.880, 1.020, 1.160, 1.000)
#define G_3 vec4(0.020, 0.900, 0.100, 1.500)
#define G_4 vec4(1.300, 0.700, 1.100, 0.850)
#define G_5 vec4(0.030, 0.500, 1.150, 0.500)
#define G_6 vec4(1.000, 1.000, 1.000, 0.600)
#define G_7 vec4(0.400, 0.650, 0.500, 0.750)
float gFam = 0.0;
vec3 gAmb = vec3(0.0);
// Uplight on a ledge: the fan of uFan with a longer tail, so the top of a tier keeps some light.
float gFan(float y, float x, float y0, float y1, float reach, float k) {
  if (y < y0 - 0.01 || y >= y1) return 0.0;
  float t = max(y - y0, 0.0) / (reach * G_5.z);
  float spread = mix(2.4, 7.0, sqrt(min(t, 1.0)));
  float across = exp(-(x * x) / (spread * spread));
  float body = pow(max(1.0 - t, 0.0), 1.5) * (0.5 + 0.5 * exp(-t * 3.0));
  float tail = 0.08 * exp(-t * 0.8);
  return k * (body * mix(0.25, 1.0, across) + tail * mix(0.5, 1.0, across));
}
`;

const LAYOUT = /* glsl */`
scallopK = 0.0; weatherK = 0.5; revealK = 0.7; coatK = 0.8; ambK = 0.95; blindsK = 0.5;
if (fTag > 10.5) {
  gFam = fTag;
  fill = lmU0.zw; cell = lmU1.xy; cy = lmU1.z;
  float y = vLmWorld.y - 4.0, x = fPhase;
  uv.y -= lmU1.w;
  F3.x = lmU0.x > 1.5 ? 0.0 : F3.x * G_3.y;
  F3.w = fTag < 12.5 ? 1.0 : fTag < 14.5 ? 5.0 : 2.0;
  if (fTag < 17.5 && lmU0.x < 0.5 && fill.y > 0.1) fill = min(fill + G_3.x * vec2(0.7, 1.0), vec2(0.85));
  // a narrower filter keeps the grid readable at race distance
  fw *= G_7.w;
  bool dusk = uLmNight > 0.0;
  float fit = dusk ? 0.94 + 0.12 * lmH(vec2(floor(dot(lmWorldN.xz, vec2(3.1, 7.3)) * 2.0), floor(y / 40.0))) : 1.0;
  float above = 99.0;
  if (fTag < 12.5 || abs(fTag - 16.0) < 0.5) {
    if (dusk) flood *= fit * (gFan(y, x, ${f(G1.bay)}, ${f(G1.s1)}, 32.0, 1.1) + gFan(y, x, ${f(G1.s1)}, ${f(G1.d1)}, 26.0, 1.4)
      + gFan(y, x, ${f(G1.d1)}, ${f(G1.s2)}, 14.0, 1.1) + gFan(y, x, ${f(G1.s2)}, 400.0, 22.0, 0.75)
      + uFan(y, x, ${f(G1.lobby)}, 10.0, 0.1)
      + 0.27 * uSoft(y, 58.0, 17.0) * (0.22 + 0.78 * exp(-x * x / 16.0)));
    above = y < ${f(G1.bay)} ? 99.0 : y < ${f(G1.s1)} ? y - ${f(G1.bay)} : y < ${f(G1.d1)} ? y - ${f(G1.s1)} : y < ${f(G1.s2)} ? y - ${f(G1.d1)} : y - ${f(G1.s2)};
  } else if (fTag < 14.5 || abs(fTag - 17.0) < 0.5) {
    if (dusk) flood *= fit * (gFan(y, x, ${f(G2.oct)}, ${f(G2.d)}, 18.0, 1.05) + gFan(y, x, ${f(G2.d)}, ${f(G2.s)}, 14.0, 0.9)
      + gFan(y, x, ${f(G2.s)}, 400.0, 12.0, 0.6) + uFan(y, x, ${f(G2.lobby)}, 10.0, 0.12)
      + 0.3 * uSoft(y, 48.0, 17.0) * (0.22 + 0.78 * exp(-x * x / 24.0)));
    above = y < ${f(G2.oct)} ? 99.0 : y < ${f(G2.d)} ? y - ${f(G2.oct)} : y < ${f(G2.s)} ? y - ${f(G2.d)} : y - ${f(G2.s)};
  } else if (abs(fTag - 18.0) < 0.5) {
    float row = floor(y / 4.0);
    float run = lmH(vec2(floor((y + side * 3.0) / 12.0), side));
    flood = (0.2 + 0.3 * uSoft(y, 58.0, 22.0)) * step(0.45, run) * (0.6 + 0.6 * lmH(vec2(row, side + 5.0)));
  } else if (abs(fTag - 19.0) < 0.5) {
    flood = 0.0;
    extra += vec3(1.0, 0.7, 0.42) * 0.06 * (0.4 + 0.8 * lmN(vec2(uv.x / 9.0, 2.0)));
  }
  occ *= 1.0 - 0.3 * exp(-above / 5.0);
  flood *= G_4.z;
  floodC *= G_6.rgb;
  // offices inside the flood stay mostly dark, as in the photos
  lit = clamp(lit * G_4.x, 0.0, 1.0) * (gFam < 17.5 ? 1.0 - 0.7 * smoothstep(0.05, 0.3, flood) : 1.0);
  litC *= G_4.y; F4.rgb *= G_4.y;
}
if (lmU0.y > 0.5) { mask = 0.0; occ *= 0.85; }
`;

const POST = /* glsl */`
{
  float stoneK = 1.0 - glassK;
  bool gWall = gFam > 10.5 && gFam < 17.5;
  if (gWall && fill.y > 0.1 && lmU0.y < 0.5) {
    float bh = 0.16 / cell.y;
    float course = max(fCov(g.y, lo.y - bh, lo.y, w.y), fCov(g.y, lo.y + fill.y, lo.y + fill.y + bh, w.y)) * stoneK;
    diffuseColor.rgb *= 1.0 - 0.2 * course;
    totalEmissiveRadiance *= 1.0 - 0.2 * course;
  }
  if (gFam > 10.5 && uLmNight > 0.001) {
    vec3 e = totalEmissiveRadiance;
    // keep openings dark against the flood so the grid reads
    e *= mix(1.0, 0.7, glassK * smoothstep(0.2, 0.8, flood));
    // a second, unclustered set of lit rooms evens out the dark floors
    if (gWall && glassK > 0.0 && G_5.w > 0.0) {
      float on2 = step(mix(r3, r1, 0.6), lit * 0.8 * G_5.w);
      float near2 = 1.0 - smoothstep(0.5, 1.1, max(w.y, w.x / grpN));
      vec3 c2 = mix(litC, F4.rgb, smoothstep(0.4, 1.0, tone)) * (0.3 + 0.45 * lmH(grp + 51.0));
      e = max(e, c2 * on2 * near2 * (1.0 - smoothstep(0.15, 0.5, flood)) * glassK * uLmNight * uLmGlow * mix(0.7, 1.0, aa));
    }
    e = pSat(e, G_4.w);
    float lim = G_5.y, pk = max(e.r, max(e.g, e.b));
    if (pk > lim) e *= (lim + (pk - lim) / (1.0 + (pk - lim) * 2.5 / lim)) / pk;
    totalEmissiveRadiance = e;
    if (gFam < 18.5) {
      // faint city glow on the stone so unlit floors keep their grid
      float turnK = 0.7 + 0.3 * dot(normalize(lmWorldN.xz + 1e-4), normalize(vec2(0.8, -0.6)));
      gAmb = vec3(0.95, 0.9, 0.85) * G_5.x * turnK * (1.0 - cov) * (0.6 + 0.4 * occ) * clamp(vLmColor.a, 0.4, 1.0) * (gWall ? 1.0 : 0.4);
    }
  }
  lmScanMask = stoneK;
}
`;

/** Retune the daylight constants and add the remodel's own touches. */
function photo(src: string) {
  let s = src;
  const swap = (a: string | RegExp, b: string) => { s = s.replace(a, () => b); };
  swap(/const vec4 P_LOOK = [^;]*;/, '#define P_LOOK G_0');
  swap(/const vec4 P_TINT = [^;]*;/, '#define P_TINT G_1');
  swap(/const vec4 P_GLASS = [^;]*;/, '#define P_GLASS G_2');
  swap(/const float P_DEPTH = [^;]*;/, '#define P_DEPTH G_7.x\nconst float P_WEAR = 0.12;');
  swap('st *= 1.0 - 0.3 * course * P_LOOK.y * (1.0 - 0.6 * plate);', `st *= 1.0 - 0.3 * course * G_7.y * (1.0 - 0.6 * plate);
        // pale surrounds on a few windows
        if (gFam > 10.5 && gFam < 15.5) {
          float blk = floor(id.y / 11.0), at = 2.0 + floor(lmH(vec2(blk, side)) * 7.0);
          float pick = cell.y < 6.0 ? step(abs(mod(id.y, 11.0) - at), 0.5) * step(0.5, mod(id.x, 2.0)) * step(lmH(vec2(blk, side + 4.0)), 0.6) : 0.0;
          if (gFam > 14.5) pick = cell.y > 8.0 ? step(abs(mod(id.x, 15.0) - 1.5), 1.0) + step(abs(mod(id.x, 15.0) - 12.5), 1.0) : 0.0;
          vec2 fe = vec2(0.3) / cell;
          float outer = fCov(g.x, lo.x - fe.x, hi.x + fe.x, w.x) * fCov(g.y, lo.y - fe.y, hi.y + fe.y, w.y);
          st = mix(st, base * 1.45, pick * outer * G_6.w);
        }`);
  swap('st = mix(st, reveal * P_TINT.rgb * 1.1, cov);', `if (abs(gFam - 15.0) < 0.5 && y < 21.0) {
        // grey courses below the podium windows
        float pc = max(fIn(y, 12.8, 13.3, fw.y), fIn(y, 15.2, 15.45, fw.y));
        st *= 1.0 - 0.22 * pc;
      }
      st = mix(st, reveal * P_TINT.rgb * 1.1, cov);`);
  swap('gl2 *= P_LOOK.z;', `if (gFam > 10.5 && gFam < 14.5 && cell.y > 6.0) gl2 *= 1.0 - 0.7 * fIn(pf.y, 0.47, 0.53, fw.y / pane.y);
  if (abs(gFam - 18.0) < 0.5) gl2 = pSat(gl2, 0.7) * G_3.w * (0.8 + 0.4 * lmN(vec2(y * 0.03, side)));
  gl2 *= P_LOOK.z;`);
  return s;
}

const LIT = /* glsl */`
if (gFam > 10.5) {
  if (uLmNight < 0.99 && (G_3.z != 0.0 || G_7.z > 0.0)) {
    vec3 l0 = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
    float E = max(pL(l0) / max(pL(diffuseColor.rgb), 0.02) / lmDisplay(), 1e-3);
    // compression works on the light before facet separation, so facets keep their contrast
    float E0 = E / max(pF, 0.3);
    float k = mix(1.0, pow(clamp(0.6 / E0, 0.3, 4.0), G_7.z) * (1.0 + G_3.z), 1.0 - uLmNight);
    // lifted shade loses some of its sky blue
    vec3 kc = mix(vec3(1.0), pL(l0) / max(l0, vec3(1e-4)), 0.5 * clamp(k - 1.0, 0.0, 1.0)) * k;
    reflectedLight.directDiffuse *= kc; reflectedLight.indirectDiffuse *= kc;
  }
  totalEmissiveRadiance += gAmb * uLmNight * lmDisplay() * lmCalmGain();
}
`;

export interface Wall { s: Surface; skin: Surface; glass: Surface; jamb: Surface; cell: [number, number]; fill: [number, number]; centre: number; shift: number }
export interface WallSpec { cell: [number, number]; fill: [number, number]; centre?: number; shift?: number; fam: number }

export interface GeoMats {
  m: Mats;
  wall: (o: WallSpec) => Wall;
  plain: (fam: number) => Surface;
  kind: (o: WallSpec) => Surface;
  /** Plain stone of a family, marked for the daylight layer. */
  part: (fam: number, code: number) => Surface;
  /** Street-level surface marked for the daylight layer. */
  mark: (s: Surface, code: number) => Surface;
}

let cached: GeoMats | undefined;
export function geoMats(): GeoMats {
  if (cached) return cached;
  let P!: Palette, base!: Facade;
  const m = matsWith({ id: 'uob-plaza-geo', day: { pars: GF_PARS, layout: GF_LAYOUT, retune: gfRetune, post: GF_POST, rest: GF_REST, lit: GF_LIT, glassPars: GF_COMMON, glass: GF_GLASS }, pars: PARS, layout: LAYOUT, post: POST, lit: LIT, photo, take: (p, b) => { P = p; base = b; } });
  const { scan, scanScale, scanStrength, scanMacro } = base.surface!;
  const fams = new Map<number, Surface>();
  const fam = (t: number) => {
    let s = fams.get(t);
    if (s) return s;
    const o: Facade = t === 18 ? { wall: 0x8e9294, glass: 0x5a6872, cell: [1.1, 2], fill: [0.9, 0.9], recess: 0.05, lit: 0.12, cluster: 2, glow: 0.6, reflect: 0.65, flood: WARM, metal: 0.3, rough: 0.45 }
      : t === 19 ? { wall: 0x5c6166, glass: 0x2a333b, cell: [1.5, 4], fill: [0.93, 0.86], recess: 0, metal: 0.4, rough: 0.4, reflect: 0.5, lit: 0.25, cluster: 3, glow: 0.45, light: 0xffc27a, light2: 0xffd7a0 }
      : t === 15 ? { ...base, joints: [4, 4], lit: 0.35, cluster: 2, glow: 0.6 }
      : { ...base, lit: t % 2 === 0 ? 0.18 : 0.22, variation: 0.4 };
    s = P.f({ ...o, tag: t, surface: undefined });
    fams.set(t, s);
    return s;
  };
  // mode: 0 flat wall, 1 modelled skin, 2 glass behind it, 3 reveal
  const make = (o: WallSpec, mode: number, bake: BakeSurface | false) => surface({
    ...fam(o.fam).spec, ...(o.fam < 18 ? { scan, scanScale, scanStrength, scanMacro } : {}),
    cell: o.cell, bake, params: [mode === 2 ? 2 : mode ? 1 : 0, mode === 3 ? 1 : 0, o.fill[0], o.fill[1], o.cell[0], o.cell[1], o.centre ?? 0.52, o.shift ?? 0],
  });
  const trim: BakeSurface = { inherit: true, light: 0.15, opacity: 0 };
  const wallBake = (t: number): BakeSurface => (t === 15 ? { light: 0.4, density: 0.7 } : { light: 0.15, density: 0.25 });
  return (cached = {
    m,
    kind: (o) => make(o, 0, false),
    wall: (o) => ({
      s: make(o, 0, wallBake(o.fam)), skin: make(o, 1, trim), glass: make(o, 2, { light: 0.15, density: 0.5 }), jamb: make(o, 3, trim),
      cell: o.cell, fill: o.fill, centre: o.centre ?? 0.52, shift: o.shift ?? 0,
    }),
    plain: (t) => make({ cell: [3, 4], fill: [0.5, 0], fam: t }, 0, wallBake(t)),
    part: (t, code) => make({ cell: [3, 4], fill: [0.5, 0], centre: 10 + code, fam: t }, 0, wallBake(t)),
    mark: (s, code) => { const q = [...(s.spec.params ?? [])]; while (q.length < 4) q.push(0); q[4] = code; return surface({ ...s.spec, params: q }); },
  });
}
