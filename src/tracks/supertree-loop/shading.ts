// One material for Canopy Afterglow's fittings, textured from the shared scanned library and lit by
// the renderer's own lights and probes plus light baked from the track's own lamps.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../render/lighting/shared';
import { applyRenderHooks } from '../../render/materials';
import { pbrGlsl } from '../../render/materials/pbr/glsl';
import { pbrUniforms } from '../../render/materials/pbr/store';

export const MAT = { stone: 0, wood: 1, metal: 2, soil: 3, cloth: 4, glow: 5, signal: 6, rubber: 7, pebble: 8, rock: 9, culm: 10, ground: 11, bark: 12, wire: 13 } as const;
/** Shapes drawn on foliage cards. */
export const LEAF = { cluster: 0, strand: 1, bloom: 2, fan: 3, tuft: 4, dense: 5 } as const;

const VARY = 'varying vec4 vFit; varying vec2 vTx; varying vec3 vLit;';

const PARS = /* glsl */ `
vec3 caRel(vec3 r, float k) { return clamp(1.0 + (mix(vec3(dot(r, vec3(0.333))), r, 0.4) - 1.0) * k, 0.4, 1.8); }
void caSpot(int id, vec2 m, vec2 cell, vec2 size, float chance, float seed, float amt, vec2 dx, vec2 dy, inout vec3 alb, inout float rough) {
  vec3 r; vec2 uv = pbrScatter(m, cell, size, chance, seed, r);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return;
  vec2 sz = min(size * (0.7 + 0.6 * r.y), cell);
  pbrApplyDecal(pbrDecal(id, uv, dx / sz, dy / sz), amt * (0.6 + 0.8 * fract(r.z * 9.1)), alb, rough);
}
`;

const BODY = /* glsl */ `
int kind = int(vFit.x + 0.5); float up = vFit.y, seed = vFit.z, amt = vFit.w;
vec2 P = vTx, gx = dFdx(P), gy = dFdy(P);
vec3 alb = diffuseColor.rgb; float rgh = 0.8, met = 0.0, ao = 1.0; vec2 bmp = vec2(0.0); vec3 em = vec3(0.0);
float vary = fract(seed * 11.3), vary2 = fract(seed * 27.1);
if (kind == 5 || kind == 6) {
  // 5 lamps that come on at dusk, each a little different; 6 signals that always show.
  float jitter = 0.85 + 0.25 * vary;
  em = alb * amt * jitter * (kind == 5 ? uEnv.x : mix(0.6, 1.0, uEnv.x)); alb *= 0.35; rgh = 0.5;
} else {
  vec2 Q = P + seed * vec2(5.3, 2.9);
  const float MS = 1.0 / 7.0;
  vec4 M = mix(vec4(0.5), pbrMacro(Q * MS, gx * MS, gy * MS), pbrReady());
  float grime = pbrWear(vec2(P.x, up) + seed * 9.0, gx, gy, up);
  if (kind == 0) {
    PbrSample S = pbrSample(PBR_CAST_STONE, Q, gx, gy);
    alb *= caRel(S.rel, 1.1) * (0.86 + 0.26 * vary) * mix(vec3(1.03, 1.0, 0.97), vec3(0.97, 1.0, 1.03), vary2) * (0.9 + 0.2 * M.r);
    alb *= mix(vec3(1.0), vec3(0.55, 0.53, 0.49), grime * 0.8);
    rgh = 0.78 + S.dRough * 1.5 + (M.b - 0.5) * 0.2 + grime * 0.08; bmp = S.normal * 0.7; ao = S.ao;
    if (amt > 0.5) {
      // Coursed blocks on wall faces, each with its own tone.
      vec2 bs = vec2(0.75, 0.25), w = vec2(P.x, up + 0.02);
      w.x += mod(floor(w.y / bs.y), 2.0) * bs.x * 0.5;
      vec2 id = floor(w / bs), e = (0.5 - abs(fract(w / bs) - 0.5)) * bs;
      float fp = max(length(gx), length(gy)), lod = 1.0 - smoothstep(0.02, 0.08, fp);
      float j = (1.0 - smoothstep(0.004, 0.012 + fp, min(e.x, e.y))) * lod;
      vec3 h = pbrHash3(mod(id, 487.0) + 3.0);
      alb *= mix(1.0, 0.88 + 0.24 * h.x, lod) * (1.0 - 0.55 * j);
      rgh += (h.y - 0.5) * 0.12; ao *= 1.0 - 0.5 * j;
    }
    // Kart scuffs low on the face.
    caSpot(PBRD_SCUFF, vec2(P.x, up), vec2(3.0, 0.5), vec2(1.4, 0.35), 0.45, 5.0, 0.55 * step(up, 0.5), gx, gy, alb, rgh);
#ifdef CA_RICH
    caSpot(PBRD_MOSS, vec2(P.x, up), vec2(4.0, 1.0), vec2(1.8, 0.8), 0.35, 3.0, 0.5 * (1.0 - smoothstep(0.2, 0.6, up)), gx, gy, alb, rgh);
    caSpot(PBRD_STAIN, Q, vec2(2.5), vec2(1.2), 0.3, 8.0, 0.4, gx, gy, alb, rgh);
#endif
  } else if (kind == 1) {
    PbrSample S = pbrSample(PBR_TIMBER_GRAIN, Q, gx, gy);
    float l = dot(caRel(S.rel, 1.0), vec3(0.3, 0.55, 0.15));
    // Weathering silvers the timber unevenly.
    float age = 0.15 + vary2 * 0.35 + (M.r - 0.5) * 0.3;
    alb = mix(alb, vec3(dot(alb, vec3(0.33))), clamp(age, 0.0, 1.0)) * l * (0.84 + 0.3 * vary) * mix(0.6, 1.0, smoothstep(0.0, 0.6, up));
    alb *= 1.0 - 0.25 * grime;
    rgh = 0.72 + S.dRough * 1.5 + (M.b - 0.5) * 0.25; bmp = S.normal * 0.6; ao = S.ao;
  } else if (kind == 2) {
    PbrSample S = pbrSample(PBR_PAINTED_METAL, Q, gx, gy);
    // Dust settles on upward faces and grime gathers at the foot.
    float dust = smoothstep(0.45, 0.8, M.a) * 0.5 + grime * 0.5;
    alb = mix(alb * caRel(S.rel, 1.2) * (0.92 + 0.16 * vary), vec3(0.16, 0.15, 0.13), dust * 0.3);
    rgh = 0.55 + S.dRough * 1.6 + (M.b - 0.5) * 0.3 + dust * 0.2; met = amt * 0.7 * (1.0 - dust * 0.6); bmp = S.normal * 0.3;
#ifdef CA_RICH
    caSpot(PBRD_SCUFF, Q, vec2(1.5, 0.8), vec2(0.8, 0.3), 0.3, 2.0, 0.5, gx, gy, alb, rgh);
#endif
  } else if (kind == 3) {
    PbrSample S = pbrSample(PBR_SOIL, P, gx, gy);
    alb *= caRel(S.rel, 1.0) * (0.8 + 0.4 * M.r); rgh = 0.95; bmp = S.normal; ao = S.ao;
  } else if (kind == 4) {
    PbrSample S = pbrSample(PBR_FABRIC, Q, gx, gy);
    alb *= caRel(S.rel, 1.0) * (0.88 + 0.2 * vary) * (1.0 - 0.3 * grime); rgh = 0.92; bmp = S.normal * 0.8;
  } else if (kind == 8) {
    // Pale river pebbles set in dark mortar.
    vec2 c = P / 0.045, id = floor(c), f = fract(c) - 0.5;
    vec3 h = pbrHash3(mod(id, 487.0) + 1.0);
    vec2 o = f - (h.xy - 0.5) * 0.3;
    float fp = max(length(gx), length(gy)), lod = 1.0 - smoothstep(0.012, 0.04, fp);
    float st = 1.0 - smoothstep(0.3, 0.46, length(o * vec2(1.0, 1.2)));
    alb *= mix(0.75, mix(0.25, 0.6 + 0.7 * h.z, st), lod) * (0.88 + 0.24 * M.r);
    rgh = 0.7 + (M.b - 0.5) * 0.2; bmp = o * 1.2 * lod * st;
  } else if (kind == 9) {
    // Weathered limestone with dark pits and streaks.
    PbrSample S = pbrSample(PBR_CAST_STONE, Q * 0.6, gx * 0.6, gy * 0.6);
    float n1 = pbrNoise(Q * vec2(3.0, 1.6)), n2 = pbrNoise(Q * vec2(9.0, 6.0) + 4.0);
    float pit = smoothstep(0.55, 0.75, n1 * 0.6 + n2 * 0.4);
    alb *= caRel(S.rel, 1.8) * (0.7 + 0.55 * n2) * (1.0 - 0.7 * pit) * (0.85 + 0.3 * vary);
    alb *= mix(vec3(1.0), vec3(0.6, 0.62, 0.52), grime * 0.7);
    rgh = 0.88; ao = 1.0 - 0.6 * pit; bmp = S.normal * 1.6 + (vec2(n1, n2) - 0.5) * 0.8;
  } else if (kind == 10) {
    // Bamboo culm: a dark node every 0.35 m and green streaks along the stem.
    float fp = max(length(gx), length(gy)), lod = 1.0 - smoothstep(0.02, 0.08, fp);
    float nd = (1.0 - smoothstep(0.0, 0.03 + fp, abs(fract(Q.x / 0.36) - 0.5) * 0.36)) * lod;
    float streak = pbrNoise(vec2(Q.x * 0.8, Q.y * 40.0));
    alb = mix(alb, alb * vec3(0.55, 0.85, 0.4), smoothstep(0.45, 0.8, streak) * 0.7) * (1.0 - 0.45 * nd) * (0.85 + 0.3 * vary);
    rgh = 0.5;
  } else if (kind == 11) {
    // Embankment: mown lawn blending into mulch under the beds.
    PbrSample G = pbrSample(PBR_GRASS, P, gx, gy);
#ifdef CA_RICH
    float n = pbrNoise(P / 9.0) * 0.6 + pbrNoise(P / 2.3 + 3.0) * 0.4;
#else
    float n = M.r;
#endif
    vec3 lawn = mix(G.albedo, vec3(0.075, 0.115, 0.04) * caRel(G.rel, 1.0), 0.45) * (0.75 + 0.5 * n);
    lawn = mix(lawn, lawn * vec3(1.25, 1.05, 0.7), smoothstep(0.55, 0.8, M.r) * 0.5);
    float bed = smoothstep(0.35, 0.65, amt + (n - 0.5) * 0.6 + (G.height - 0.5) * 0.3);
    alb = lawn; bmp = G.normal; ao = G.ao;
    if (bed > 0.01) {
      PbrSample D = pbrSample(PBR_SOIL, P, gx, gy);
      // Leafy cover shows through the mulch, so gaps between plants stay green.
      vec3 mulch = mix(vec3(0.06, 0.048, 0.036), vec3(0.045, 0.075, 0.03), smoothstep(0.25, 0.5, n)) * caRel(D.rel, 1.0);
      alb = mix(lawn, mulch, bed); bmp = mix(bmp, D.normal, bed); ao = mix(ao, D.ao * 0.8, bed);
    }
    rgh = 0.95;
  } else if (kind == 12) {
    // Ringed palm trunk.
    PbrSample S = pbrSample(PBR_TIMBER_GRAIN, Q.yx, gx.yx, gy.yx);
    float ring = 0.5 + 0.5 * sin(Q.x * 45.0 + pbrNoise(Q * 6.0) * 4.0);
    alb *= caRel(S.rel, 1.0) * (0.8 + 0.3 * ring) * (0.8 + 0.4 * M.r); rgh = 0.9; bmp = S.normal.yx + vec2(ring - 0.5, 0.0) * 0.4;
  } else if (kind == 13) {
    // Fine wire mesh; it thins out with distance.
    vec2 c = abs(fract(mat2(0.707, 0.707, -0.707, 0.707) * P / 0.07) - 0.5);
    float fp = max(length(gx), length(gy));
    float th = 0.08 * (1.0 - smoothstep(0.015, 0.05, fp));
    if (max(c.x, c.y) < 0.5 - th || th <= 0.0) discard;
    rgh = 0.5; met = 0.4;
  } else {
    alb *= 0.85 + 0.3 * M.r; rgh = 0.7 + (M.b - 0.5) * 0.3;
  }
}
diffuseColor.rgb = alb; roughnessFactor = clamp(rgh, 0.3, 1.0); metalnessFactor = met;
totalEmissiveRadiance = em * uEnv.y;
normal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), gx, gy, bmp);
#ifdef SR_LIT
srAO = mix(0.5, 1.0, smoothstep(-0.05, 0.7, up)) * mix(1.0, ao, 0.7);
// Uplit rockery and bamboo take a gentler share of the path lighting.
srLocalIrradiance += vLit * uEnv.x * (kind == 11 ? 0.8 : kind == 12 ? 0.15 : kind >= 9 ? 0.4 : 1.0);
#endif
`;

/** `env`: x night, y 1/exposure, w time. */
export function fittingMaterial(env: { value: THREE.Vector4 }, rich: boolean) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  m.name = 'supertree-fittings';
  m.userData.pbr = 'own';
  if (rich) m.defines = { ...m.defines, CA_RICH: '' };
  extendMaterial(m, {
    id: 'supertree-fittings', order: 10, uniforms: { ...pbrUniforms, uEnv: env },
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', `attribute vec4 aFit; attribute vec3 aLit; ${VARY}`), 'begin_vertex', 'vFit = aFit; vTx = uv; vLit = aLit;');
      sh.fragmentShader = inject(inject(sh.fragmentShader, 'common', `uniform vec4 uEnv;\n${VARY}\n${pbrGlsl}\n${PARS}`), 'lights_physical_fragment', BODY, 'before');
    },
  });
  return applyRenderHooks(m, { wetness: 0.5, porosity: 0.5, macro: 0.3 });
}

const LEAVES = /* glsl */ `
vec2 P = vTx;
int shape = int(vFit.x + 0.5);
float seed = vFit.z, slim = vFit.w, off = floor(seed * 61.0);
float cover = 0.0, tone = 0.0; vec3 tint = vec3(1.0);
if (shape == 0) {
  // Each card holds a loose cluster of small leaves, rooted at (0.5, 0).
  vec2 grid = mix(vec2(7.0, 7.0), vec2(9.0, 4.0), slim);
  float rim = length((P - vec2(0.5, 0.45)) * vec2(2.0, 1.9));
  for (int l = 0; l < 2; l++) {
    vec2 c = P * grid + float(l) * vec2(0.5, 0.37) + off;
    vec2 id = floor(c), o = fract(c) - 0.5;
    vec3 h = pbrHash3(mod(id, 487.0) + 3.0 + float(l) * 11.0);
    float a = (h.x - 0.5) * mix(2.4, 0.9, slim), ca = cos(a), sa = sin(a);
    o = mat2(ca, -sa, sa, ca) * o;
    float t = o.y + 0.5, w = abs(o.x);
    float prof = mix(0.36, 0.2, slim) * sin(3.14159 * t);
    // Thin out toward the rim so the card has no straight edge.
    if (w < prof && h.y > rim * 0.85 - 0.1) { cover = 1.0; tone = 0.6 + 0.6 * h.z + 0.2 * t - 0.15 * float(l); }
  }
} else if (shape == 5) {
  // Mat of small climber leaves with a ragged outline. slim carries the leaves across the card.
  vec2 q = (P - 0.5) * 2.0;
  float lump = pbrNoise(P * 3.5 + off), rim = length(q) + (lump - 0.5) * 0.7;
  for (int l = 0; l < 2; l++) {
    vec2 c = P * slim + float(l) * vec2(0.5, 0.37) + off;
    vec2 id = floor(c), o = fract(c) - 0.5;
    vec3 h = pbrHash3(mod(id, 487.0) + 3.0 + float(l) * 11.0);
    float a = h.x * 6.28, ca = cos(a), sa = sin(a);
    o = mat2(ca, -sa, sa, ca) * o;
    float t = o.y + 0.5;
    float keep = (0.95 - rim) * 2.2;
    if (abs(o.x) < 0.42 * sin(3.14159 * t) && h.y < keep && length(q) < 1.0) {
      cover = 1.0; tone = (0.55 + 0.55 * h.z + 0.15 * t - 0.25 * float(l)) * (0.75 + 0.5 * lump);
      tint = mix(vec3(0.9, 1.0, 1.05), vec3(1.2, 1.1, 0.75), h.x * h.x);
    }
  }
} else if (shape == 1) {
  // Trailing strands: three wavering stems with small leaves that thin toward the tip.
  for (int l = 0; l < 3; l++) {
    float fl = float(l), end = l == 1 ? 1.0 : 0.55 + 0.4 * fract(seed * 7.3 + fl * 0.37);
    float v = P.y / end;
    if (v > 1.0) continue;
    float stem = 0.25 + fl * 0.25 + 0.07 * sin(P.y * 8.0 + seed * 20.0 + fl * 2.0) + (fl - 1.0) * -0.12 * v;
    float y = P.y * slim + fl * 0.4, i = floor(y), fy = fract(y);
    vec3 h = pbrHash3(vec2(i, off + fl));
    float side = mod(i, 2.0) * 2.0 - 1.0, reach = 0.2 * (1.0 - 0.5 * v) * (0.7 + 0.5 * h.x);
    float x = (P.x - stem) * side / reach;
    float yy = (fy - 0.3 - x * 0.35) / 0.4;
    if (abs(P.x - stem) < 0.012) { cover = 1.0; tone = 0.5; }
    if (x > 0.0 && x < 1.0 && abs(yy) < sin(3.14159 * x) && h.y > 0.1 + 0.3 * v) { cover = 1.0; tone = 0.6 + 0.55 * h.z; }
  }
} else if (shape == 2) {
  // Hanging raceme of claw-shaped scarlet flowers.
  float half_ = 0.44 * sin(3.14159 * clamp(P.y * 0.8 + 0.15, 0.0, 1.0)) * (1.0 - 0.5 * P.y);
  for (int l = 0; l < 2; l++) {
    vec2 c = P * vec2(7.0, 13.0) + float(l) * 0.5 + off, id = floor(c), o = fract(c) - 0.5;
    vec3 h = pbrHash3(mod(id, 487.0) + float(l) * 5.0);
    o.x += o.y * sign(P.x - 0.5) * 0.5 + (h.x - 0.5) * 0.2;
    float edge = abs(P.x - 0.5) - half_ - (h.y - 0.5) * 0.2;
    if (edge < 0.0 && abs(o.x) < 0.4 * sin(3.14159 * (o.y + 0.5))) { cover = 1.0; tone = 0.75 + 0.45 * h.z - 0.3 * float(l); tint = mix(vec3(1.0), vec3(1.0, 1.6, 0.8), h.x * 0.6); }
  }
} else if (shape == 3) {
  // Pleated fan of a palm frond, hinged at (0.5, 0.15).
  vec2 q = (P - vec2(0.5, 0.15)) * vec2(2.0, 1.18);
  float r = length(q), a = atan(q.x, q.y);
  float seg = a / 0.075, i = floor(seg), fs = fract(seg) - 0.5;
  vec3 h = pbrHash3(vec2(i + 50.0, off));
  float len = 0.98 - 0.12 * h.x - 0.3 * smoothstep(1.0, 2.1, abs(a));
  float split = mix(0.5, 0.18, smoothstep(0.55, len, r));
  if (abs(a) < 2.1 && r < len && abs(fs) < split) { cover = 1.0; tone = (0.7 + 0.32 * smoothstep(-0.3, 0.3, fs) + 0.18 * h.y) * (0.6 + 0.5 * r); }
} else {
  // Tuft of arching, silver-striped blades.
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float spread = (P.x - 0.5) / (0.35 + 0.65 * P.y);
    float u = spread * 7.0 + fl * 0.37 + off, i = floor(u), fu = fract(u) - 0.5;
    vec3 h = pbrHash3(vec2(i, fl + 3.0));
    float len = (0.55 + 0.45 * h.x) * (1.0 - 0.5 * abs(spread));
    float w = 0.4 * (1.0 - P.y / len);
    if (abs(spread) < 1.0 && abs(fu) < w) {
      cover = 1.0; tone = 0.55 + 0.5 * P.y + 0.2 * h.y - 0.1 * fl;
      tint = abs(fu) > w * 0.45 ? vec3(1.9, 1.6, 1.9) : vec3(0.8, 1.0, 0.8);
    }
  }
}
if (cover < 0.5) discard;
diffuseColor.rgb *= tint * tone * (0.85 + 0.3 * fract(seed * 13.7));
roughnessFactor = shape == 3 ? 0.7 : 0.75;
// Foliage keeps one outward normal on both faces.
if (shape > 0) normal = normalize(vNormal);
#ifdef SR_LIT
srLocalIrradiance += vLit * uEnv.x * (shape > 0 ? 0.6 : 0.5);
#endif
`;

/** Alpha-cut foliage cards. `kind` picks a LEAF shape; for clusters `amt` 0 is a broad leaf, 1 a narrow blade. */
export function leafMaterial(env: { value: THREE.Vector4 }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
  m.name = 'supertree-leaves';
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: 'supertree-leaves', order: 10, uniforms: { ...pbrUniforms, uEnv: env },
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', `attribute vec4 aFit; attribute vec3 aLit; ${VARY}`), 'begin_vertex', 'vFit = aFit; vTx = uv; vLit = aLit;');
      sh.fragmentShader = inject(inject(sh.fragmentShader, 'common', `uniform vec4 uEnv;\n${VARY}\n${pbrGlsl}`), 'lights_physical_fragment', LEAVES, 'before');
    },
  });
  return applyRenderHooks(m, { wetness: 0.3, porosity: 0.2, macro: 0.2 });
}
