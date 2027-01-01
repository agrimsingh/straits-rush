// Runtime side of photo glazing: a shader variant for heroes that opt in.
// Reflections come from the renderer's local probes where they cover the glass; the photo panorama stands in elsewhere.
import * as THREE from 'three';
import { extendMaterial } from '../../../render/lighting/shared/shader';
import { leanTextures } from '../render/texpack';
import { loadAtlas } from './atlas';
import type { AtlasTextures } from './atlas';
import { RIG_CLEAR, RIG_GLAZE, RIG_GLAZE_F0 } from './dayrig-glsl';
import type { Decoded } from './decode';
import type { HeroEntry } from './format';
import { GLAZE_MAX, GLAZE_TEXELS } from './photoglaze-api';

const W = 1024;

function patch(src: string, edits: [string, string][]) {
  for (const [a, b] of edits) { if (!src.includes(a)) throw new Error(`hero photo glazing shader: '${a}' missing`); src = src.replace(a, b); }
  return src;
}

const VERT_PARS = /* glsl */ `
uniform highp sampler2D pgSlots; uniform vec4 pgStyles[${GLAZE_MAX * GLAZE_TEXELS}]; flat varying float vPg;
`;
const VERT = /* glsl */ `
vPg = texelFetch(pgSlots, ivec2(hs % ${W}, hs / ${W}), 0).r * 255.0;
if (vPg > 0.5 && vS0.w < 199.5) {
  float rt = -pgStyles[(int(vPg + 0.5) - 1) * ${GLAZE_TEXELS} + 10].w;
  if (rt > 0.0) {
    // thin parts slide back along the view ray until the glazing covers them
    vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz, away = wp - cameraPosition; float dl = length(away);
    transformed += away / max(dl, 1e-3) * 0.6 * smoothstep(rt * 0.7, rt, dl);
    vPg = 0.0;
  }
}
`;
const PARS = /* glsl */ `
uniform vec4 pgStyles[${GLAZE_MAX * GLAZE_TEXELS}]; uniform vec4 pgC; uniform vec4 pgO; uniform vec4 pgW; flat varying float vPg;
vec4 pgS(int i) { return pgStyles[(int(vPg + 0.5) - 1) * ${GLAZE_TEXELS} + i]; }
// sample inside a region; u wraps, v clamps. g is the footprint in region units.
vec3 pgTap(vec4 r, vec2 q, vec2 g) {
  vec2 sz = r.zw - r.xy, px = 1.0 / vec2(textureSize(pgImg, 0));
  g = min(max(g, vec2(1e-5)) * sz, sz * 0.06);
  vec2 inset = min(px * 3.0 + g * 0.5, sz * 0.2);
  vec2 uv = r.xy + inset + vec2(fract(q.x), clamp(q.y, 0.0, 1.0)) * (sz - 2.0 * inset);
  return textureGrad(pgImg, vec2(uv.x, 1.0 - uv.y), vec2(g.x, 0.0), vec2(0.0, g.y)).rgb;
}
// dust on glass: broad smudges over fine vertical runs. m in metres.
float pgDust(vec2 m, float foot) {
  float lod = clamp(log2(max(foot * 40.0, 1.0)), 0.0, 6.0);
  return textureLod(hNoise, m / vec2(7.0, 9.0), lod).a * 0.6 + textureLod(hNoise, m / vec2(5.0, 11.0) + 0.37, lod).g * 0.4;
}
// per-pane tilt and a gentle bow inside each pane
vec2 pgTilt(vec2 id, vec2 q, float k) {
  vec2 t = (vec2(hH(id + 3.1), hH(id + 17.7)) - 0.5) * 1.6 + q * vec2(1.4, 1.0) * (hH(id + 9.3) - 0.3);
  return t * k;
}
vec2 pgWarp(vec2 m, float pitch, float k, float foot) {
  vec2 c = m / vec2(pitch, pitch * 1.6);
  return pgTilt(floor(c), fract(c) - 0.5, k * (1.0 - smoothstep(0.15, 0.8, foot / pitch)));
}
vec3 pgFresnel(vec3 f0, float nv, float hue, float k) {
  float c1 = 1.0 - clamp(nv, 0.0, 1.0), c2 = c1 * c1;
  vec3 top = mix(vec3(0.9), 0.9 * f0 / max(max(f0.r, f0.g), max(f0.b, 0.01)), hue);
  return f0 + max(top - f0, 0.0) * c2 * c2 * c1 * k;
}
vec3 pgEnv(vec3 P, vec3 R, float foot) {
  vec4 e = pgS(2); float rep = pgS(5).w;
  float az, el, span = e.z - e.y;
  if (e.w > 0.0) {
    // surroundings on a cylinder around the building
    vec3 Q = P + R * e.w; vec2 d = Q.xz - pgC.xy + 1e-3;
    az = atan(d.x, d.y); el = atan(Q.y - pgC.z - 1.7, max(length(d), 1.0));
  } else { az = atan(R.x, R.z); el = asin(clamp(R.y, -1.0, 1.0)); }
  vec2 q = vec2(-az / 6.2831853 * rep + pgS(9).z, (el - e.y) / span);
  return pgTap(pgS(1), q, vec2(foot / 6.2831853 * rep, foot / span)) * e.x;
}
`;
// Declared after the lighting hooks so their probe lookup is in scope.
const LATE = /* glsl */ `
// Radiance seen along R: rgb, with a the weight over the stock reflection.
vec4 pgRadiance(vec3 P, vec3 N, vec3 R, float foot, float dust) {
  foot += dust * 0.012;
  vec4 g0 = pgS(0); float pk = pgS(8).x, w = 0.0;
  vec4 pr = vec4(0.0), o = vec4(0.0);
#ifdef SR_PROBES
  if (SR_PR0.x > 0.5 && pk > 0.0) {
    pr = srProbeSample(P, N, R, 0.07 + dust * 0.25);
    pr.rgb *= pgS(9).x; w = pr.a * pk;
  }
#endif
  if (g0.w > 0.0 && w < 0.99) {
    vec3 sky = bEnvAt(normalize(vec3(R.x, 0.35, R.z + 1e-4)), 0.7);
    float lvl = clamp(hLum(sky), 0.0, 4.0);
    o = vec4(pgEnv(P, R, foot) * lvl * 1.8 * (1.0 - 0.93 * hEnv.x), g0.w);
  }
  if (w > 0.0) {
    o = vec4(o.w > 0.0 ? mix(o.rgb, pr.rgb, w) : pr.rgb, mix(o.w, 1.0, w));
  }
  return o;
}
`;

// Inside the window branch, after the stock result.
const WIN = /* glsl */ `
  if (vPg > 0.5) {
    vec4 g0 = pgS(0), g3 = pgS(3), g4 = pgS(4), g5 = pgS(5), g6 = pgS(6), g8 = pgS(8);
    float mw = pgS(9).w, pwall = wall; vec3 pwallC = wallC;
    float np = max(1.0, floor(os.x / g3.x + 0.5)), pm = os.x / np, mx = oq.x * np, fwm = max(fw.x * cs.x, 1e-4);
    if (mw > 0.0) {
      // filtered mullions on the pane grid of this opening
      float md = abs(fract(mx + 0.5) - 0.5) * pm;
      float mb = clamp((mw - md) / fwm + 0.5, 0.0, 1.0) * min(1.0, 2.0 * mw / fwm);
      mb = mix(mb, min(1.0, 2.0 * mw / pm), smoothstep(0.25, 0.7, fwm / pm));
      pwallC = mix(pgS(10).rgb, wallC, wall); pwall = max(wall, mb);
      ho.glass = 1.0 - pwall;
    }
    vec2 wm = vec2(dot(vHWorld, T), vHWorld.y);
    float row = floor((vHWorld.y - oq.y * os.y) / 2.0 + 0.5);
    vec3 inner = room * 0.8;
    if (g4.z > g4.x) {
      vec2 par = rd.xy / max(rd.z, 0.4) * g5.z;
      float u0 = hH1(row * 1.37 + 0.5);
      vec2 iq = vec2((wm.x + par.x) / g5.x + u0, oq.y * 0.84 + 0.08 + clamp(par.y / os.y, -0.6, 0.6) * 0.13);
      inner = pgTap(g4, iq, vec2(pw / g5.x, pw / g5.y));
#ifdef PG_HIGH
      // a nearer layer of desks and partitions
      vec3 nearL = pgTap(g4, vec2((wm.x + par.x * 0.25) / g5.x + u0 + 0.43, iq.y), vec2(pw / g5.x, pw / g5.y));
      inner *= mix(1.0, 0.45 + 2.2 * hLum(nearL), (1.0 - smoothstep(0.25, 0.5, oq.y)) * 0.6);
#endif
      inner = mix(inner, room * 0.8, g8.w);
    }
    float il = hLum(inner);
    vec3 coat = g0.rgb / max(max(g0.r, g0.g), max(g0.b, 0.01));
    vec3 body = inner * mix(vec3(1.0), coat, 0.65) * g3.z;
    vec4 g11 = pgS(11);
    vec2 pid2 = vec2(floor((wm.x - fract(mx) * pm) / pm + 0.5), row);
    float nearP = 1.0 - smoothstep(0.3, 1.2, pw / pm);
    if (g11.y > 0.0) {
      float dz = g11.y * (0.5 + pgDust(wm, pw)) * (1.0 + 0.8 * (1.0 - smoothstep(0.0, 0.35, oq.y)) * nearP);
      body += mix(vec3(0.5), coat * 0.7, 0.5) * 0.06 * dz;
    }
    // even out blinds and open panes by day, keeping the mullions
    ${RIG_GLAZE}
    ho.alb = mix(mix(body, bcol2 * (0.85 + 0.3 * clamp(il * 2.5, 0.0, 1.0)), bd), pwallC, pwall);
    float L = farK > 0.0 ? mix(lit, vS1.x * share * 0.85, smoothstep(0.6, 3.0, max(fw.x, fw.y))) : lit;
    if (g8.z > 0.0) {
      float pc = floor(wm.x / g3.x), r1 = hH(vec2(pc, row)), r2 = hH(vec2(floor(pc / 3.0) + 7.0, row));
      float on1 = step(g8.z, r1 * 0.55 + r2 * 0.45) * (0.55 + 0.9 * hH(vec2(pc + 31.0, row)));
      L *= mix(on1, 1.0 - g8.z, smoothstep(0.35, 1.1, pw / g3.x));
    }
    float spot = pgS(10).w;
    if (spot > 0.0) {
      // small patches of light: a lit desk or a ceiling fitting inside the pane
      float pc2 = floor(wm.x / g3.x);
      vec2 sq = vec2(fract(wm.x / g3.x), oq.y), c0 = vec2(0.35 + 0.3 * hH(vec2(pc2, row + 3.0)), 0.4 + 0.3 * hH(vec2(pc2 + 5.0, row)));
      vec2 hs = vec2(0.18 + 0.2 * hH(vec2(pc2, row + 8.0)), 0.1 + 0.1 * hH(vec2(pc2 + 2.0, row + 1.0)));
      vec2 e2 = (abs(sq - c0) - hs) * vec2(g3.x, os.y), fe = vec2(max(pw, 0.06));
      vec2 in2 = clamp(0.5 - e2 / fe, 0.0, 1.0);
      float sp = in2.x * in2.y * 1.7 + 0.14;
      L *= mix(1.0, mix(sp, 0.14 + 1.7 * 0.25, smoothstep(0.4, 1.2, pw / g3.x)), spot);
    }
    vec3 em = mix(inner * g3.w, g6.rgb * (0.35 + il) * g3.w * 0.6, bc * 0.85);
    ho.emit = em * lc * L * (groundRoom ? max(on, 0.25) : on) * es * (1.0 - pwall);
    float pv = (hH(pid2 + 41.0) - 0.5) * 0.7 + (hH(vec2(floor(pid2.x / 4.0), row) + 5.0) - 0.5) * 0.6;
    ho.f0 = g0.rgb * mix(1.0, 0.6, bd) * (1.0 + pv * g11.x * nearP);
    ${RIG_GLAZE_F0}
    ho.tilt = pgTilt(pid2, vec2(fract(mx), oq.y) - 0.5, g3.y * (1.0 - smoothstep(0.15, 0.8, pw / pm)));
    ho.n = normalize(mix(normalize(N + T * ho.tilt.x + B * ho.tilt.y), RN, pwall));
  }
`;
const SURF = /* glsl */ `
  if (pgW.x > 0.0 && mi != 22 && vS1.z <= 0.0) {
    float wk = pgW.x * (1.0 - encl * 0.8), wl = clamp(log2(max(foot * 12.0, 1.0)), 0.0, 6.0);
    vec4 w1 = textureLod(hNoise, wp / 47.0 + 0.21, wl), w2 = textureLod(hNoise, wp / vec2(11.0, 17.0) + 0.63, wl + 2.0);
    float drift = (w1.r - 0.5) * 0.16 + (w2.a - 0.5) * 0.07;
    float run = horiz ? 0.3 * smoothstep(0.4, 0.8, w2.b) : smoothstep(0.5, 0.9, w2.g) * smoothstep(0.35, 0.75, w1.b) * 0.55;
    run += (1.0 - smoothstep(0.0, 0.6 + w2.a * 1.4, hag)) * 0.6 + (1.0 - vHLight.a) * 0.35;
    run = clamp(run * wk, 0.0, 0.6);
    ho.alb = ho.alb * (1.0 + drift * wk) * mix(vec3(1.0), vec3(0.72, 0.7, 0.66), run);
    ho.rough = clamp(ho.rough + ((w2.b - 0.5) * 0.22 + (w1.a - 0.5) * 0.12) * wk + run * 0.25, 0.08, 1.0);
  }
  if (pgO.y > 0.5 && mi != 22 && vS3.w > 0.5 && vS1.z > 0.0) {
    // light boxes: hold the hue below the point where tone mapping bleaches it
    vec3 lb = vS2.rgb * a * vS1.z;
    float pk = max(max(lb.r, lb.g), lb.b);
    lb *= min(1.0, pgO.w / max(pk, 1e-3));
    ho.emit = mix(a * pgO.z, lb * es, on); emits = 1.0;
    ho.alb = a * mix(1.0, 0.3, on);
  }
  local = irr * es * 1.5 * mix(pgO.x, 1.0, smoothstep(0.15, 0.6, night));
`;
const AO = /* glsl */ `
  if (vPg > 0.5 && ho.glass > 0.0) {
    vec3 N0 = normalize(vHN), toE = cameraPosition - vHWorld; float dist = length(toE); vec3 Vv = toE / dist;
    vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
    vec3 R = reflect(-Vv, normalize(N0 + T0 * ho.tilt.x + cross(N0, T0) * ho.tilt.y));
    vec3 F = pgFresnel(ho.f0, dot(N0, Vv), pgS(8).y, mix(0.3, 0.55, ho.deep));
    float du = pgS(11).y; if (du > 0.0) du *= 0.5 + pgDust(vec2(dot(vHWorld, T0), vHWorld.y), dist * 0.0012);
    vec4 E = pgRadiance(vHWorld, N0, R, max(dist * 0.0012, 0.0008), du);
    vec3 refl = E.rgb * F;
    refl /= 1.0 + max(hLum(refl) - 1.5, 0.0) * 0.6;
    refl *= ho.glass * mix(1.0, vHLight.a, 0.4);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, refl, E.a * ho.glass);
  }
`;
const CLEAR = /* glsl */ `
if (vPg > 0.5) {
  vec4 g0 = pgS(0), g3 = pgS(3), g6 = pgS(6), g7 = pgS(7);
  vec3 N0 = normalize(vHN), toE = cameraPosition - vHWorld; float dist = length(toE); vec3 Vv = toE / dist;
  float front = dot(N0, Vv) < 0.0 ? 0.0 : 1.0;
  if (front < 0.5) N0 = -N0;
  vec3 T0 = abs(N0.y) > 0.98 ? vec3(1.0, 0.0, 0.0) : normalize(vec3(N0.z, 0.0, -N0.x));
  vec2 wm = vec2(dot(vHWorld, T0), vHWorld.y);
  vec2 tl = pgWarp(wm, g3.x, g3.y, dist * 0.0013);
  vec3 R = reflect(-Vv, normalize(N0 + T0 * tl.x + cross(N0, T0) * tl.y));
  vec3 F = pgFresnel(g0.rgb, dot(N0, Vv), pgS(8).y, 0.7);
  float night = hEnv.x;
  float lvl = clamp(hLum(bEnvAt(normalize(vec3(N0.x, 0.5, N0.z + 1e-4)), 0.8)), 0.0, 4.0);
  vec4 g11 = pgS(11);
  vec2 cid = floor(wm / vec2(g3.x, g3.x * 1.6));
  F *= 1.0 + (hH(cid + 23.0) - 0.5) * g11.x;
  float du = g11.y > 0.0 ? g11.y * (0.4 + 1.2 * pgDust(wm, dist * 0.0013)) * (1.0 + 1.0 - smoothstep(0.0, 1.5, vHWorld.y - pgC.z)) : 0.0;
  vec4 E = pgRadiance(vHWorld, N0, R, 0.0013, du);
  vec3 refl = mix(reflectedLight.indirectSpecular * 1.2, E.rgb * F, E.a) * mix(0.15, 1.0, front);
  refl /= 1.0 + max(hLum(refl) - 1.5, 0.0) * 0.6;
  refl += min(reflectedLight.directSpecular, vec3(2.0)) * 0.4 * (1.0 - night * 0.8);
  vec3 lit = vec3(lvl * 1.2) + reflectedLight.directDiffuse * 3.0 + vHLight.rgb * 0.15 * smoothstep(0.15, 0.6, night) * hEnv.z;
  vec3 film = g7.rgb * lit * g7.w * (1.0 + (hH(cid + 7.0) - 0.5) * g11.x * 0.5) + vec3(0.5, 0.5, 0.48) * lvl * du * 0.08;
  float nk = mix(1.0, pgS(9).y, night);
  float a = clamp(g6.w * nk + g7.w * mix(1.0, 0.6, night) + hLum(F) * 0.5 * nk, 0.0, 0.95);
  gl_FragColor = vec4(refl * (1.0 - g7.w * 0.5) + film, a);
}
`;

export function glazeShaders(v: string, f: string, clear: boolean, high = false, shared = false): [string, string] {
  // the lit hero shader is close to the 16 texture unit limit, so share the atlas sampler when possible
  const img = shared && !clear ? '#define pgImg hAtA\n' : 'uniform sampler2D pgImg;\n';
  v = patch(v, [['attribute vec2 hUv;', `${VERT_PARS}attribute vec2 hUv;`], ['vHUv = hUv;', `${VERT}vHUv = hUv;`]]);
  f = patch(f, [['mat2 hRot(float a)', `${high ? '#define PG_HIGH\n' : ''}${img}${PARS}mat2 hRot(float a)`], ['#include <clipping_planes_pars_fragment>', `#include <clipping_planes_pars_fragment>\n${LATE}`]]);
  if (clear) f = patch(f, [['hFrost * 0.75, 0.0, 0.95));\n}', `hFrost * 0.75, 0.0, 0.95));\n}${CLEAR}${RIG_CLEAR}`]]);
  else if (shared) {
    // with probes and baked light the atlas shader alone fills every texture unit; relief adds little here
    f = f.replace('uniform sampler2D hRelief;', '').replace(/if \(hBld\.z > 0\.5 && vHRel\.x > 0\.0[^\n]*\n/, '');
    if (f.includes('hRelief')) throw new Error('hero photo glazing shader: relief lookup not found');
  }
  if (!clear) f = patch(f, [
    ['  local = vec3(0.0);\n}', `  local = vec3(0.0);${WIN}}`],
    ['  local = irr * es * 1.5;', SURF],
    ['srLocalIrradiance = local + indoor * vec3(0.6, 0.58, 0.55) * (1.0 - night);', 'srLocalIrradiance = local + indoor * vec3(0.6, 0.58, 0.55) * (1.0 - night) * pgO.x;'],
    ['(1.0 + 0.6 * mirror * night);\n  }', `(1.0 + 0.6 * mirror * night);\n  }${AO}`],
  ]);
  return [v, f];
}

const cache = new Map<string, { p: Promise<AtlasTextures>; n: number; styles: Float32Array }>();
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);

/** Applies photo glazing to one built LOD. Returns null when the LOD doesn't use it. */
export async function attachGlaze(e: HeroEntry, d: Decoded, group: THREE.Group, renderer: THREE.WebGLRenderer | null, level: number, lod: number, atlas?: THREE.IUniform) {
  const G = e.photoGlaze, runs = d.header.photoGlaze;
  if (!G || !runs || (!G.file && !atlas)) return null;
  const shared = !G.file, key = shared ? `${e.id}:${lod}` : `${G.file}:${lod ? 1 : 0}`;
  let c = cache.get(key);
  if (!c) {
    const max = (level >= 2 ? 4096 : level >= 1 ? 2048 : 512) >> (lod ? 1 : 0), styles = new Float32Array(GLAZE_MAX * GLAZE_TEXELS * 4);
    styles.set(G.styles.slice(0, styles.length));
    c = { n: 0, p: G.file ? loadAtlas({ albedo: G.file, maps: 1, bytes: G.bytes }, renderer, max, blank, leanTextures(level)) : Promise.resolve({ uniforms: { hAtA: atlas! }, bytes: 0, dispose() {} }), styles };
    cache.set(key, c);
  }
  const held = c; held.n++;
  let tex: AtlasTextures;
  try { tex = await held.p; } catch (err) { cache.delete(key); console.warn(`[hero] ${e.id} photo glazing`, err); return null; }
  const rows = Math.max(1, Math.ceil(d.header.nslots / W)), data = new Uint8Array(rows * W);
  for (let i = 0, o = 0; i < runs.length; i += 2) { data.fill(runs[i], o, o + runs[i + 1]); o += runs[i + 1]; }
  const slots = new THREE.DataTexture(data, W, rows, THREE.RedFormat, THREE.UnsignedByteType); slots.needsUpdate = true;
  const uniforms = { pgSlots: { value: slots }, pgStyles: { value: held.styles }, pgImg: shared ? atlas! : tex.uniforms.hAtA,
    pgO: { value: new THREE.Vector4().fromArray(G.opts ?? [1, 0, 0, 0]) }, pgW: { value: new THREE.Vector4(G.opts?.[4] ?? 0, 0, 0, 0) },
    pgC: { value: new THREE.Vector4((e.min[0] + e.max[0]) / 2, (e.min[2] + e.max[2]) / 2, e.ground, 0) } };
  const high = level >= 2;
  for (const m of group.children as THREE.Mesh[]) {
    const clear = m.name === 'hero-clear';
    extendMaterial(m.material as THREE.Material, { id: `hero-photoglaze-${high ? 'h' : ''}${shared ? 's' : ''}1`, order: -5, uniforms, apply: (s) => { [s.vertexShader, s.fragmentShader] = glazeShaders(s.vertexShader, s.fragmentShader, clear, high, shared); } });
  }
  return { bytes: tex.bytes, dispose: () => { slots.dispose(); if (--held.n === 0) { cache.delete(key); tex.dispose(); } } };
}
