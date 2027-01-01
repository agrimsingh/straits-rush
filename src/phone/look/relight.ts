import * as THREE from 'three';
import { GLOW_GLSL } from './glow';
import { SHOW_GLSL } from './grove';
import { MASS_GLSL } from './mass';

/**
 * Spatial light for materials drawn by other content: sun shadows and sky occlusion by day,
 * pools of lamp light after dark. Shaders that read the shared light uniforms get those terms
 * scaled per pixel. Where a known shader exposes its lighting terms they are refined in place;
 * anything unrecognised falls back to the general path.
 */
export type Role = 'ground' | 'solid' | 'foliage' | 'baked' | 'actor';

export function relightUniforms(blank: THREE.Texture, blankShadow: THREE.Texture) {
  const v3 = (k = 0) => ({ value: new THREE.Vector3(k, k, k) }), v4 = () => ({ value: new THREE.Vector4() });
  return {
    plInvVP: { value: new THREE.Matrix4() },
    plView: { value: new THREE.Vector4(1, 1, 0, 0) }, // 1/w, 1/h, on, mode (0 shadow, 1 lamps)
    plShadowMap: { value: blankShadow },
    plShadowM: { value: new THREE.Matrix4() },
    plShadowP: v4(), // x texel uv, y normal offset, z depth bias, w strength
    plSunDir: { value: new THREE.Vector3(0, 1, 0) },
    plCeil: { value: blank }, plCeilR: v4(), plCeilP: v4(), // x ceiling scale, y strength
    plMass: { value: blank }, plMassR: v4(), plMassY: { value: new THREE.Vector4(0, 1, 1, 0) }, plMassSun: { value: new THREE.Vector2() },
    plField: { value: blank },
    plRect: v4(),
    plY: v4(), // y0, span, height falloff, floor
    plWarm: v3(), plCool: v3(), plDim: v3(1),
    plHaze: v4(), // rgb, density
    plHazeSun: v4(),
    plKnee: { value: 1 },
    plShowP: v4(), // xyz grove centre, w strength
    plMisc: v4(), // x time, y baked gain, z form shading, w occlusion
    plGlow: v4(), // x mark strength, y threshold
    plLm: { value: new THREE.Vector4(1, 1, 1, 1) }, // x landmark ambient, y landmark sun, z night facade fill, w foliage at night
  };
}
export type RelightUniforms = ReturnType<typeof relightUniforms>;

const PARS = /* glsl */ `
uniform mat4 plInvVP;
uniform vec4 plView;
uniform highp sampler2DShadow plShadowMap;
uniform mat4 plShadowM;
uniform vec4 plShadowP;
uniform vec3 plSunDir;
uniform sampler2D plField;
uniform vec4 plRect;
uniform vec4 plY;
uniform vec3 plWarm, plCool, plDim;
uniform vec4 plHaze, plHazeSun, plShowP, plMisc, plGlow, plLm;
uniform vec4 plRole; // x shadow weight, y lamp weight, z foliage, w haze weight
uniform vec4 plForm; // x form shading, y occlusion, z glow weight, w 1 when the material brings its own light
uniform sampler2D plCeil;
uniform vec4 plCeilR, plCeilP;
uniform float plKnee;
${SHOW_GLSL}
${MASS_GLSL}
${GLOW_GLSL}
vec3 plKey = vec3(1.0);
vec3 plAmb = vec3(1.0);
vec3 plLamp = vec3(0.0);
vec3 plP = vec3(0.0);
vec3 plN = vec3(0.0, 1.0, 0.0);
float plGrove = 0.0;
float plD = 0.0;
float plSky = 1.0;
float plSide = 0.0;
float plMark = 0.0;
float plUp = 1.0;
float plLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float plHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }

float plSunVis(vec3 n) {
  float leaf = step(0.5, plRole.z);
  float facing = leaf > 0.5 ? 1.0 : smoothstep(0.0, 0.2, dot(n, plSunDir));
  if (facing <= 0.0) return 1.0;
  float edge = 0.0, v = 1.0;
  if (plCeilP.y > 0.0) {
    // The city's own baked shadow ceiling, shared so every surface agrees.
    vec2 a = (plP.xz + n.xz * (plRole.w <= 0.0 ? 0.0 : 2.5) * (1.0 - leaf) - plCeilR.xy) / plCeilR.zw;
    vec2 e = min(a, 1.0 - a);
    float enc = textureLod(plCeil, a, 0.0).r, c = enc * enc * plCeilP.x;
    v = enc < 0.02 ? 1.0 : smoothstep(c - 0.6, c + 0.6, plP.y + 0.5);
    v = mix(1.0, v, smoothstep(0.0, 0.03, min(e.x, e.y)) * plCeilP.y);
    return mix(1.0, v, facing * plRole.x);
  }
  if (plShadowP.w > 0.0) {
    vec3 q = (plShadowM * vec4(plP + (leaf > 0.5 ? plSunDir * 1.5 : n * plShadowP.y), 1.0)).xyz;
    vec2 e = abs(q.xy - 0.5);
    edge = 1.0 - smoothstep(0.36, 0.48, max(e.x, e.y));
    if (edge > 0.0) {
      float z = q.z - plShadowP.z, o = plShadowP.x * 0.8;
      v = (texture(plShadowMap, vec3(q.xy + vec2(o, o * 0.4), z)) + texture(plShadowMap, vec3(q.xy + vec2(-o * 0.4, o), z))
        + texture(plShadowMap, vec3(q.xy + vec2(-o, -o * 0.4), z)) + texture(plShadowMap, vec3(q.xy + vec2(o * 0.4, -o), z))) * 0.25;
      v = mix(1.0, v, plShadowP.w);
    }
  }
  if (edge < 1.0 && plMassY.w > 0.0) v = mix(plMassLit(plP, leaf > 0.5 ? vec3(0.0) : n), v, edge);
  return mix(1.0, v, facing * plRole.x);
}

void plSetup(vec3 p, vec3 n) {
  if (plView.z < 0.5) return;
  plP = p;
  vec3 toP = p - cameraPosition;
  plD = length(toP);
  n = normalize(n + vec3(0.0, 1e-7, 0.0));
  plN = n;
  float wall = 1.0 - abs(n.y);
  // Faces turned different ways take different fill.
  vec2 sd = normalize(plSunDir.xz + vec2(1e-4));
  sd = mat2(0.5, 0.866, -0.866, 0.5) * sd;
  plSide = dot(n.xz, sd) * wall;
  if (plMassR.w > 0.0 && plForm.y > 0.0) plSky = mix(1.0, plOpen(p, plRole.z > 0.5 ? vec3(0.0, 1.0, 0.0) : n), plForm.y * plMisc.w);
  float form = 1.0 + plMisc.z * plSide * plForm.x;
  // Undersides and the foot of walls sit in shade.
  form *= mix(1.0, 0.7, smoothstep(0.2, 0.8, -n.y) * plForm.x);
  // Walls brighten as they climb out of the street.
  float climb = smoothstep(3.0, 45.0, p.y);
  form *= mix(1.0, mix(0.85, 1.15, climb), wall * plForm.x);
  plAmb = vec3(form * plSky);
  if (plView.w < 0.5) {
    if (plForm.w < 0.5) plKey = vec3(plSunVis(n));
    // Shade keeps a cool cast.
    // Low on a shaded wall, warm light bounces up from the street.
    float shade = 1.0 - max(dot(n, plSunDir), 0.0) * plKey.r;
    plAmb *= mix(vec3(1.0), mix(vec3(1.18, 1.04, 0.9), vec3(0.95, 1.0, 1.1), climb), shade * wall * plForm.x);
  } else {
    vec4 f = textureLod(plField, (p.xz - plRect.xy) * plRect.zw, 0.0);
    float h = max(p.y - (plY.x + f.a * plY.y), 0.0);
    float fall = exp(-h / plY.z);
    float up = plRole.z > 0.5 ? 0.8 : mix(0.8, 1.0, clamp(n.y, 0.0, 1.0));
    vec3 acc = plCool;
    float fallA = fall;
    if (plShowP.w > 0.0) {
      vec2 g = p.xz - plShowP.xz;
      plGrove = (1.0 - smoothstep(90.0, 150.0, length(g))) * plShowP.w;
      acc = mix(acc, plShow(plShowT(plMisc.x, g, 0.0)) * (1.3 + 0.6 * plPulse(plMisc.x, g)), plGrove);
      fallA = mix(fall, exp(-h / 60.0), plGrove);
    }
    plLamp = (plWarm * f.r * fall + acc * f.g * fallA) * up;
    // Walls turned to the key stand out from those turned away.
    float turn = mix(1.0, 0.45 + 1.5 * max(dot(n, plSunDir), 0.0) + 0.35 * plSide, wall * plForm.x);
    vec3 k = plDim * mix(plY.w, 1.0, f.b) * turn + plLamp * mix(1.0, turn, 0.5);
    plKey = mix(vec3(1.0), k, plRole.y);
    plAmb *= mix(vec3(1.0), mix(vec3(0.75), vec3(1.0), f.b) * mix(vec3(1.0), plDim * 2.0, 0.5) * mix(1.0, turn, 0.6) + plLamp * 0.2, plRole.y);
  }
}

void plSetupDepth() {
  vec2 ndc = gl_FragCoord.xy * plView.xy * 2.0 - 1.0;
  vec4 w = plInvVP * vec4(ndc, gl_FragCoord.z * 2.0 - 1.0, 1.0);
  vec3 p = w.xyz / w.w;
  vec3 n = cross(dFdx(p), dFdy(p));
  if (dot(n, p - cameraPosition) > 0.0) n = -n;
  plSetup(p, n);
}

// The supertree light show over baked night colour.
vec3 plShowOn(vec3 c, float l) {
  vec2 g = plP.xz - plShowP.xz;
  float h = plP.y - plShowP.y, t = plMisc.x;
  float wave = 0.5 + 0.5 * sin(h * 0.28 - t * 2.0 + dot(g, vec2(0.05, 0.03)));
  wave = wave * wave * wave;
  float pulse = plPulse(t, g);
  vec3 show = plShow(plShowT(t, g, h));
  float e = smoothstep(0.02, 0.5, l);
  float crown = smoothstep(12.0, 26.0, h);
  // Trunks keep their planting and take climbing bands of colour; crowns burn brightest.
  vec3 lit = mix(c, show * l * 2.2, mix(0.25 + 0.4 * wave, 0.85, crown));
  lit *= mix(0.5 + 0.7 * wave, 0.9 + 0.6 * wave + 0.5 * pulse, crown);
  lit += show * (0.008 + 0.2 * e * wave) * smoothstep(2.0, 14.0, h);
  // Twinkling points in the crowns.
  vec3 cell = floor(plP * 1.6);
  float r = plHash(cell);
  float tw = step(0.93, r) * pow(0.5 + 0.5 * sin(t * (2.0 + r * 3.0) + r * 400.0), 6.0);
  lit += mix(show, vec3(1.0), 0.5) * tw * 2.0 * crown * smoothstep(0.03, 0.2, l) * (1.0 - smoothstep(80.0, 220.0, plD));
  return lit / (1.0 + max(lit.r, max(lit.g, lit.b)) * 0.45);
}

// Authored supertree light: keep its colours and add movement.
vec3 plShowLive(vec3 c) {
  vec2 g = plP.xz - plShowP.xz;
  float h = plP.y - plShowP.y, t = plMisc.x, l = plLum(c);
  float wave = 0.5 + 0.5 * sin(h * 0.3 - t * 2.0 + dot(g, vec2(0.05, 0.03)));
  wave = wave * wave * wave;
  float crown = smoothstep(12.0, 26.0, h), pulse = plPulse(t, g);
  vec3 show = plShow(plShowT(t, g, h));
  // Rein in the authored glow so the crowns keep their violet and blue.
  float pk = max(c.r, max(c.g, c.b));
  vec3 o = c / (1.0 + pk * 1.4);
  o = mix(o, show * max(o.r, max(o.g, o.b)), 0.3 + 0.35 * crown);
  o *= mix(0.5 + 0.5 * wave, 0.85 + 0.6 * wave + 0.5 * pulse, crown);
  vec3 cell = floor(plP * 2.0);
  float r = plHash(cell);
  float tw = step(0.95, r) * pow(0.5 + 0.5 * sin(t * (2.0 + r * 3.0) + r * 400.0), 6.0);
  return o + mix(show, vec3(1.0), 0.5) * tw * 1.5 * crown * smoothstep(0.05, 0.3, l) * (1.0 - smoothstep(60.0, 160.0, plD));
}

vec3 plLive(vec3 c) {
  if (plView.z < 0.5 || plView.w < 0.5) return c;
  float l = plLum(c);
  vec3 held = c * plMisc.y / (1.0 + max(l - 0.4, 0.0) * plKnee);
  held *= mix(0.6 + 0.9 * max(dot(plN, plSunDir), 0.0) + 0.25 * plSide, 1.0, smoothstep(0.05, 0.4, l));
  if (plShowP.w > 0.0) {
    // The main grove and its two outlying clusters.
    vec2 o = plP.xz - plShowP.xz;
    float g = max(1.0 - smoothstep(110.0, 150.0, length(o)), 1.0 - smoothstep(40.0, 55.0, min(length(o - vec2(207.0, -52.0)), length(o - vec2(-50.0, -262.0))))) * plShowP.w;
    if (g > 0.0) held = mix(held, plShowLive(c), g);
  }
  return held;
}

vec3 plBaked(vec3 c) {
  if (plView.z < 0.5) return c;
  if (plView.w < 0.5) return c * mix(vec3(0.6, 0.65, 0.75), vec3(1.0), plKey.r) * mix(1.0, plAmb.r, 0.7);
  float l = plLum(c);
  // Hold back broad bright surfaces and let small lights carry.
  vec3 held = c * plMisc.y / (1.0 + max(l - 0.25, 0.0) * plKnee);
  held *= mix(1.0, 0.8 + 0.3 * plSide, 1.0 - smoothstep(0.1, 0.5, l));
  if (plGrove > 0.0) held = mix(held, plShowOn(c, l), plGrove);
  return held;
}

vec3 plFinish(vec3 c) {
  if (plView.z < 0.5) return c;
  if (plRole.z > 0.5 && plView.w > 0.5 && plForm.w < 0.5) {
    // Leaves lose their colour in dim light.
    float l = plLum(c);
    c = mix(vec3(l), c, 0.5) * (plRole.z - 0.5) * 2.0 * plLm.w;
  } else if (plRole.z > 0.5 && plView.w > 0.5) {
    float l = plLum(c);
    c = mix(vec3(l), c, 0.65) * 0.75 * plLm.w;
  } else if (plView.w > 0.5 && plRole.w > 0.0) {
    float l = plLum(c);
    float green = clamp((c.g - max(c.r, c.b)) / max(c.g, 1e-4) * 3.0, 0.0, 1.0) * (1.0 - smoothstep(0.3, 0.8, l));
    c = mix(c, vec3(l) * 0.7, green * 0.6);
  }
  if (plHaze.w > 0.0 && plRole.w > 0.0) {
    float a = (1.0 - exp(-max(plD - 40.0, 0.0) * plHaze.w)) * plRole.w * exp(-max(plP.y - 20.0, 0.0) / 400.0);
    float s = max(dot((plP - cameraPosition) / max(plD, 1e-3), plSunDir), 0.0);
    s *= s; s *= s;
    c = mix(c, plHaze.rgb + plHazeSun.rgb * s, min(a, plHazeSun.w));
  }
  if (plGlow.x > 0.0) plMark = phoneGlow(c, plGlow.y) * plGlow.x * plForm.z;
  return c;
}
`;

/** Refinements of known shaders, each applied only when its anchor is found. */
interface Hook { find: string; put: string }

const FACADE_PARS = /* glsl */ `
// Relief read from the facade atlas: windows sit back from the wall and catch shadow from their reveals.
void plRelief(vec2 uv, vec2 cells, float kind, float glass, vec3 tex, vec3 N, vec3 T, vec2 gx, vec2 gy, float dist, inout float sunK, inout float ambK) {
  float near = (1.0 - smoothstep(60.0, 220.0, dist)) * (plView.w > 0.5 ? 1.0 : 1.0 - 0.6 * plForm.w);
  if (plView.z < 0.5 || near <= 0.0 || abs(N.y) > 0.5 || kind > 4.5) return;
  // Atlas units per metre, taking a bay as about 3.5 m.
  vec2 m = 1.0 / (max(cells, vec2(1.0)) * 3.5);
  if (kind > 2.5) m = vec2(1.0 / 12.0, 1.0 / 5.0);
  if (kind < 0.5) m = vec2(1.0 / 6.0);
  float depth = kind > 1.5 && kind < 2.5 ? 0.2 : 0.6;
  glass = smoothstep(0.2, 0.7, glass);
  float l0 = plLum(tex);
  if (plView.w < 0.5) {
    float nl = dot(N, plSunDir);
    if (nl > 0.02) {
      vec2 o = vec2(dot(T, plSunDir), plSunDir.y) / max(nl, 0.35) * depth * m;
      vec2 a = atlasUv(fract(uv + o)), b = atlasUv(fract(uv + o * 0.45));
      float ga = textureGrad(uMask, a, gx, gy).r, gb = textureGrad(uMask, b, gx, gy).r;
      float occ = clamp(glass - smoothstep(0.2, 0.7, 0.5 * (ga + gb)), 0.0, 1.0);
      float la = plLum(textureGrad(uMap, b, gx, gy).rgb);
      float bump = clamp((l0 - la) / (l0 + la + 0.1) * 1.6, -0.4, 0.4);
      sunK *= mix(1.0, (1.0 - 0.85 * occ) * (1.0 + bump), near);
    }
  }
  if (plView.w > 0.5) {
    // Street light from below catches sills and the heads of recesses.
    vec2 dn = atlasUv(fract(uv - vec2(0.3, 1.0) * depth * m));
    float gd = smoothstep(0.2, 0.7, textureGrad(uMask, dn, gx, gy).r);
    float ld = plLum(textureGrad(uMap, dn, gx, gy).rgb);
    plUp = mix(1.0, (1.0 - 0.6 * clamp(glass - gd, 0.0, 1.0)) * (1.0 + clamp((l0 - ld) / (l0 + ld + 0.1) * 2.0, -0.5, 0.6)), near);
  }
  // Sky reaches the lower part of a recess more than the upper.
  vec2 u = atlasUv(fract(uv + vec2(0.0, depth * 1.6) * m));
  float gu = textureGrad(uMask, u, gx, gy).r;
  float lu = plLum(textureGrad(uMap, u, gx, gy).rgb);
  float cav = clamp(glass - smoothstep(0.2, 0.7, gu), 0.0, 1.0) * 0.55 + glass * 0.15;
  ambK *= mix(1.0, (1.0 - cav) * (1.0 + clamp((l0 - lu) / (l0 + lu + 0.1) * 1.2, -0.3, 0.3)), near);
}
`;

const CITY_SOLID: Hook[] = [
  { find: 'vec3 col = alb * (amb * ao + sunLight() * ndl * mix(0.55, 1.0, ao));', put: `float plS = 1.0, plA = 1.0;
  plRelief(vUv, vTile.zw, kind, m.r, tex, N, T, gx, gy, dist, plS, plA);
  ao = mix(ao, ao * ao, 0.6 * plView.z);
  vec3 col = alb * (amb * ao * plA + sunLight() * ndl * mix(0.45, 1.0, ao) * plS);` },
  { find: 'vec3 col = alb * (amb * ao + sunLight() * ndl * vis * mix(0.6, 1.0, ao));', put: `float plS = 1.0, plA = 1.0;
  plRelief(vUv, vTile.zw, kind, m.r, tex, N, T, gx, gy, dist, plS, plA);
  vec3 col = alb * (amb * ao * plA + sunLight() * ndl * vis * mix(0.6, 1.0, ao) * plS);` },
  { find: 'col = mix(col, refl * mix(0.6, 1.0, ao), clamp(k, 0.0, 0.85) * (1.0 - 0.6 * uNight));', put: `if (plView.z > 0.5) {
    // Each pane leans a little, and glass low among other buildings mirrors less sky.
    vec2 pc = floor(vUv * vTile.zw);
    float pr = hash12(pc + vInfo.y * 3.7);
    float az = atan(R.x, R.z) * 6.0;
    float skyline = 0.05 + 0.3 * hash12(vec2(floor(az), 7.0)) - vWorld.y * 0.004;
    float ry = R.y + (pr - 0.5) * 0.12;
    float band = smoothstep(skyline - 0.03, skyline + 0.03, ry);
    vec3 open = mix(uFogColor * 1.25, uSkyColor * 1.5, smoothstep(0.1, 0.8, ry)) * mix(vec3(1.0), vCol * 1.6, 0.5);
    vec3 shut = uGroundColor * (0.35 + 0.5 * hash12(vec2(floor(az), 3.0))) * mix(vec3(1.0), vCol * 1.6, 0.5);
    refl = mix(shut, open, band) * (0.8 + 0.4 * pr) * mix(0.7, 1.0, plSky) * (1.0 + 0.3 * plSide);
    if (kind == 2.0) k = max(k, m.r * 0.5);
  }
  col = mix(col, refl * mix(0.6, 1.0, ao) * mix(1.0, plS * plA, 0.7), clamp(k, 0.0, 0.85) * (1.0 - 0.6 * uNight));` },
  { find: 'col += alb * fill * uGain.w * uNight * mix(0.5, 1.0, ao);', put: `if (plView.z > 0.5 && plView.w > 0.5) {
    float turn = clamp(dot(N.xz, normalize(plSunDir.xz + vec2(1e-4))), 0.0, 1.0);
    // Cool fill follows the key; warm street light climbs from below in scallops.
    float up = smoothstep(4.0, 40.0, vWorld.y);
    float lowK = exp(-max(vWorld.y - 5.0, 0.0) / 6.0);
    float along = dot(vWorld.xz, vec2(-N.z, N.x));
    float scallop = 0.55 + 0.9 * pow(0.5 + 0.5 * sin(along * 0.45 + vInfo.y), 2.0);
    vec3 coolF = vec3(0.5, 0.62, 1.0) * (0.035 + 0.12 * turn + 0.03 * plSide) * mix(0.6, 1.6, up) * plLm.z;
    vec3 warmF = max(fill - vec3(0.5, 0.6, 0.9) * 0.08, 0.0) * (0.3 + 1.5 * lowK * scallop) * plUp;
    fill = (coolF * mix(1.0, plUp, 0.5) + warmF) * plSky + plLamp * 0.15 * plUp;
  }
  col += alb * fill * uGain.w * uNight * mix(0.25, 1.0, ao * ao);` },
];

// City ground carries its own baked shade and occlusion.
const CITY_GROUND: Hook[] = [
  { find: 'vec3 col = alb * (ambient(N) + sunLight() * max(dot(N, uSunDir), 0.0));', put: `if (plView.w < 0.5) { plKey = mix(plKey, vec3(1.0), 0.35); plAmb = mix(plAmb, vec3(1.0), 0.5); }
  vec3 col = alb * (ambient(N) + sunLight() * max(dot(N, uSunDir), 0.0));` },
];

const LANDMARK: Hook[] = [
  { find: 'vec3 lit = alb * (amb + sun) * 1.12;', put: `vec3 lit = alb * (amb + sun) * 1.12;
  if (plView.z > 0.5 && plView.w < 0.5) {
    // Keep the atlas's colour and widen the gap between sunlit and shaded faces.
    float rise = mix(0.82, 1.12, smoothstep(0.0, 120.0, plP.y));
    lit = alb * (amb * plLm.x * plAmb * rise + sun * plLm.y * mix(0.35, 1.0, plKey.r));
  }` },
];

const TRACK_SHOW = `if (plShowP.w > 0.0 && plView.z > 0.5) {
    vec2 g = plP.xz - plShowP.xz;
    float h = plP.y - plShowP.y, gd = length(g);
    float zone = (1.0 - smoothstep(130.0, 220.0, gd)) * plShowP.w;
    if (zone > 0.0) {
      float raised = smoothstep(3.0, 10.0, h) * zone;
      float pulse = plPulse(plMisc.x, g);
      vec3 show = plShow(plShowT(plMisc.x, g, h));
      if (mode == 7) {
        // Cool strips join the show; warm ones keep their colour and carry its pulses.
        float e = max(emi.r, max(emi.g, emi.b));
        float cool = smoothstep(0.0, 0.3, (emi.b - emi.r) / max(e, 1e-3));
        emi = mix(emi, mix(emi * 0.7, show * min(e, 1.5), cool * 0.8) * (0.9 + 0.8 * pulse), zone);
      }
      if (mode == 1) {
        float run = fract(vUv.y / 48.0 - plMisc.x * 0.5);
        run = smoothstep(0.0, 0.1, run) * (1.0 - smoothstep(0.1, 0.6, run));
        float edge = max(vP.x - abs(vUv.x), 0.0);
        emi *= mix(1.0, 0.3 + 0.3 * run, raised);
        lit += show * exp(-edge / 1.2) * (0.25 + 0.6 * run) * raised;
      } else lit += show * (0.08 + 0.25 * pulse) * raised;
    }
  }
  `;
const TRACK: Hook[] = ['vec3 c = alb * lit + emi + alb * retro * night * (0.06 + 0.16 * vP.z);', 'vec3 c = alb * lit * dim + emi + alb * retro * night * (0.06 + 0.16 * vP.z);']
  .map((find) => ({ find, put: TRACK_SHOW + find }));

const LIVE_LM = 'gl_FragColor = vec4(lmFog(col, vDepth), 1.0);';

const ROLES: Record<Role, [number, number, number, number]> = {
  ground: [1, 1, 0, 1],
  solid: [1, 0.8, 0, 1],
  foliage: [0.7, 0.9, 0.8, 1],
  baked: [0.8, 0, 0, 0.5],
  actor: [0.7, 0.5, 0, 0],
};
const FORMS: Record<Role, [number, number, number]> = {
  ground: [0, 0.85, 0.7], solid: [1, 1, 1], foliage: [0, 0.6, 0], baked: [1, 0.5, 1], actor: [0, 0.3, 0.35],
};

export function roleOf(name: string): Role {
  if (/landmark/i.test(name)) return 'baked';
  if (/tree|bush|foliage|leaf|leaves|veg|plant|palm/i.test(name)) return 'foliage';
  if (/kart|item|vehicle|skin|driver|racer/i.test(name)) return 'actor';
  if (/track|ground|road/i.test(name)) return 'ground';
  return 'solid';
}

const NAMES = { key: ['uSunColor', 'uSun'], amb: ['uSkyColor', 'uSky'], gnd: ['uGroundColor', 'uGround'] };

/** Finds `uniform vec3 a, b;` declarations and returns the end of each one. */
function declared(src: string): Map<string, number> {
  const out = new Map<string, number>();
  const re = /uniform\s+(?:(?:highp|mediump|lowp)\s+)?vec3\s+([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) for (const n of m[1].split(',')) out.set(n.trim(), m.index + m[0].length);
  return out;
}

const varying = (src: string, names: string[]) => names.find((n) => new RegExp(`varying\\s+vec3\\s+(?:\\w+\\s*,\\s*)*${n}\\b`).test(src));

function hook(body: string, hooks: Hook[]) {
  let n = 0;
  for (const h of hooks) if (body.includes(h.find)) { body = body.replace(h.find, () => h.put); n++; }
  return { body, n };
}

/** Rewrites a fragment shader to take spatial light. Returns null when it has no place to hook in. */
export function relightSource(src: string, role: Role): string | null {
  const main = /void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/.exec(src);
  if (!main || !src.includes('#include <tonemapping_fragment>')) return null;
  const decl = declared(src);
  const pick = (l: string[]) => l.find((n) => decl.has(n));
  const key = pick(NAMES.key), amb = pick(NAMES.amb), gnd = pick(NAMES.gnd);
  let head = src.slice(0, main.index), body = src.slice(main.index + main[0].length);
  let post = '';
  const live = !!key && role === 'baked' && body.includes(LIVE_LM);
  if (key && (role !== 'baked' || live)) {
    const names = [key, amb, gnd].filter((n): n is string => !!n);
    const at = Math.max(...names.map((n) => decl.get(n)!));
    if (at > main.index) return null;
    let defs = `\n${PARS}\n#define ${key} (${key} * plKey)\n`;
    if (amb) defs += `#define ${amb} (${amb} * plAmb)\n`;
    if (gnd) defs += `#define ${gnd} (${gnd} * plAmb)\n`;
    head = head.slice(0, at) + defs + head.slice(at);
    if (live) body = body.replace(LIVE_LM, 'col = plLive(col);\n' + LIVE_LM);
    else if (/vec2 atlasUv\(vec2 f\)/.test(head) && /flat varying vec4 vTile; flat varying vec4 vInfo;/.test(head) && /float hash12/.test(head)) {
      const r = hook(body, CITY_SOLID);
      if (r.n) { body = r.body; head += FACADE_PARS; }
    } else if (role === 'ground' && head.includes('uNearRect')) body = hook(body, CITY_GROUND).body;
    else if (/\bint mode\b/.test(body) && /\bspec\b/.test(body)) body = hook(body, TRACK).body;
  } else {
    head += `\n${PARS}\n`;
    // Baked or unknown shading: scale the result, sparing bright emission.
    if (role === 'baked') {
      const r = hook(body, LANDMARK);
      body = r.body;
      post = r.n ? 'if (plView.w > 0.5) gl_FragColor.rgb = plBaked(gl_FragColor.rgb);\n' : 'gl_FragColor.rgb = plBaked(gl_FragColor.rgb);\n';
    } else post = 'if (plView.w < 0.5) gl_FragColor.rgb *= mix(vec3(0.55, 0.6, 0.7), vec3(1.0), plKey.r) * plSky;\n';
  }
  const P = varying(src, ['vWorld', 'vW', 'vWorldPos']), N = varying(src, ['vNrm', 'vN', 'vWorldNormal']);
  const setup = P && N ? `plSetup(${P}, ${role === 'baked' || role === 'actor' ? `(gl_FrontFacing ? ${N} : -${N})` : N});` : 'plSetupDepth();';
  body = body.split('#include <tonemapping_fragment>').join(`${post}gl_FragColor.rgb = plFinish(gl_FragColor.rgb);\n#include <tonemapping_fragment>\nif (plGlow.x > 0.0) gl_FragColor.a = 1.0 - plMark;`);
  // Some shaders hold one main per variant.
  return head + `void main() {${body}`.replace(/void\s+main\s*\(\s*(?:void)?\s*\)\s*\{/g, () => `void main() {\n${setup}\n`);
}

/** A light map the city baked: r holds the sun shadow ceiling (sqrt(height / scale)) by day. */
export interface CityLight { map: THREE.Texture; rect: THREE.Vector4; scale: number; shadows: boolean }

export function cityLightOf(m: THREE.Material): CityLight | null {
  const s = m as THREE.ShaderMaterial, u = s.uniforms;
  if (!s.isShaderMaterial || !u?.uLight?.value?.isTexture || !u.uNearRect?.value?.isVector4 || !u.uShadows) return null;
  const k = /enc \* enc \* ([\d.]+)/.exec(s.fragmentShader);
  if (!k) return null;
  return { map: u.uLight.value, rect: u.uNearRect.value, scale: Number(k[1]), shadows: u.uShadows.value > 0.5 };
}

export class Relighter {
  /** The baked light map found among the adopted materials. */
  city: CityLight | null = null;
  private tables = new WeakSet<object>();
  private own = new Map<Role, { value: THREE.Vector4 }>();
  readonly u: RelightUniforms;
  private roles = new Map<Role, { value: THREE.Vector4 }>();
  private forms = new Map<Role, { value: THREE.Vector4 }>();
  private done = new WeakSet<THREE.Material>();
  count = 0;

  constructor(blank: THREE.Texture, blankShadow: THREE.Texture) {
    this.u = relightUniforms(blank, blankShadow);
    for (const r of Object.keys(ROLES) as Role[]) {
      this.roles.set(r, { value: new THREE.Vector4(...ROLES[r]) });
      this.forms.set(r, { value: new THREE.Vector4(...FORMS[r], 0) });
      const [f, o, g] = FORMS[r];
      this.own.set(r, { value: new THREE.Vector4(f * 0.8, o * (r === 'ground' ? 0.4 : 0.7), g, 1) });
    }
  }

  role(r: Role) { return this.roles.get(r)!.value; }

  apply(root: THREE.Object3D, skip: (o: THREE.Object3D) => boolean) {
    const visit = (o: THREE.Object3D) => {
      if (skip(o)) return;
      const m = (o as THREE.Mesh).material;
      if (m) for (const x of Array.isArray(m) ? m : [m]) this.patch(x, o.name);
      for (const c of o.children) visit(c);
    };
    visit(root);
  }

  patch(m: THREE.Material, hint = '') {
    if (this.done.has(m)) return;
    this.done.add(m);
    const s = m as THREE.ShaderMaterial;
    if (!s.isShaderMaterial || (s as THREE.RawShaderMaterial).isRawShaderMaterial || s.glslVersion === THREE.GLSL3) return;
    if (s.transparent || !s.toneMapped || m.userData.noRelight) return;
    const role = (m.userData.relight as Role | undefined) ?? roleOf(m.name || hint);
    const own = cityLightOf(s);
    if (own) this.city = own;
    const src = relightSource(s.fragmentShader, role);
    if (!src) return;
    s.fragmentShader = src;
    // Materials may share one uniform table; each needs its own role.
    if (this.tables.has(s.uniforms)) s.uniforms = { ...s.uniforms };
    this.tables.add(s.uniforms);
    Object.assign(s.uniforms, this.u, { plRole: this.roles.get(role), plForm: (own ? this.own : this.forms).get(role) });
    s.needsUpdate = true;
    this.count++;
  }
}
