/**
 * Night light, relief and occlusion of both shells, baked offline in Blender from a detailed model of the
 * sunshades, the double-layer space frame and the lit foyer inside. Read by the Esplanade skin shader after dark.
 */
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { hostLoad } from '../_kit/kit';

const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
export const bakeUniforms = { uEb: { value: blank as THREE.Texture }, uEbOn: { value: 0 } };

let loading: Promise<void> | undefined;
/** Load the atlas once before the first build. Without it the earlier lighting stays. */
function loadBakeHere(): Promise<void> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return Promise.resolve();
  return (loading ??= (async () => {
    try {
      const buf = await assetIO.tryRead('landmarks/esplanade/esp-bake.webp');
      if (!buf) return;
      const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      c.getContext('2d')!.drawImage(img, 0, 0);
      img.close();
      const t = new THREE.CanvasTexture(c);
      t.name = 'esplanade-esp-bake';
      t.flipY = false; t.colorSpace = THREE.NoColorSpace;
      t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.anisotropy = 4; t.needsUpdate = true;
      bakeUniforms.uEb.value = t;
      bakeUniforms.uEbOn.value = 1;
    } catch (e) { console.warn('esplanade: baked light unavailable', e); }
  })());
}
export const loadBake = hostLoad('esp-bake', bakeUniforms, loadBakeHere);

export const BAKE_ROLE = { rim: 1, col: 2, plinth: 3 } as const;

export const BAKE_PARS = /* glsl */`
uniform sampler2D uEb;
uniform float uEbOn;
// Reviewed settings: pale gold interior under a softly lit silver-green vault.
const vec4 uEbA = vec4(0.55, 0.35, 0.35, 0.08);   // interior, warm spill, cool floods, fill on hoods
const vec4 uEbB = vec4(0.45, 0.1, 1.4, 1.0);      // far vault, light through lattice, crown LEDs, overall
const vec4 uEbC = vec4(0.25, 1.2, 0.7, 0.03);     // light let past hoods, contrast, ray flattening, sheen
const vec4 uEbD = vec4(1.1, 1.0, 1.15, 0.8);      // foyer, eave and columns, frontage, lattice darkness
const vec4 uEbE = vec4(30.0, 0.6, 0.0, 0.0);      // falloff height, cool share inside, lift
const vec4 uEbF = vec4(1.0, 0.7, 1.15, 0.5);      // -, interior follows eave, drum spread, eave band
const vec4 uEbH = vec4(0.15, 0.0, 0.0, 0.0);      // cool share on the eave
const vec3 uEbW = vec3(1.0, 0.62, 0.28), uEbK = vec3(0.72, 0.95, 0.88), uEbL = vec3(1.0, 0.8, 0.55), uEbG = vec3(0.78, 0.86, 0.68);
vec3 ebC = vec3(0.0);
float ebK = 0.0;
vec3 ebMul = vec3(1.0);
bool ebOn() { return uEbOn > 0.5 && uLmNight > 0.0; }
const vec2 EB_SIZE = vec2(2048.0, 2560.0);

// Umbrella unwrap around the ridge segment.
vec2 ebUv(EDome D, vec3 p) {
  float c = D.id < 0.5 ? 21.0 : 23.0;
  float cu = clamp(p.x, -c, c);
  vec2 r = vec2(p.x - cu, p.z);
  float l = length(r);
  float phi = atan(l, max(p.y - eBase(D, p.x), 0.0) + 1e-4);
  vec2 q = vec2(cu, 0.0) + r / max(l, 1e-4) * phi * 30.0;
  return vec2((q.x + 72.0) / 144.0, 1.0 - (q.y + 48.0) / 96.0);
}
vec3 ebTile(vec4 r, vec2 uv, vec2 gx, vec2 gy) {
  vec2 s = r.zw / EB_SIZE;
  vec2 m = 3.0 / r.zw;
  return textureGrad(uEb, r.xy / EB_SIZE + clamp(uv, m, 1.0 - m) * s, gx * s, gy * s).rgb;
}
vec3 ebDec(vec3 c, float k) { return c * c * k; }
vec3 ebMask(EDome D, vec2 uv, vec2 gx, vec2 gy) { return ebTile(vec4(D.id * 1024.0, 0.0, 1024.0, 680.0), uv, gx, gy); }
vec3 ebNrm(EDome D, vec2 uv, vec2 gx, vec2 gy) { return normalize(ebTile(vec4(D.id * 1024.0, 680.0, 1024.0, 680.0), uv, gx, gy) * 2.0 - 1.0 + 1e-4); }
vec3 ebLight(EDome D, vec2 uv, vec2 gx, vec2 gy) { return ebDec(ebTile(vec4(D.id * 1024.0, 1360.0, 512.0, 340.0), uv, gx, gy), 4.0); }
// x truss coverage, y occlusion, z flood light on the truss
vec3 ebTruss(EDome D, vec2 uv, vec2 gx, vec2 gy) { vec3 t = ebTile(vec4(D.id * 1024.0 + 512.0, 1360.0, 512.0, 340.0), uv, gx, gy); t.z = t.z * t.z * 4.0; return t; }

vec4 ebCore(EDome D) { return D.id < 0.5 ? vec4(-1.0, 33.0, 20.0, 35.0) : vec4(-2.0, 37.0, 21.0, 33.0); }
vec3 ebIn(EDome D, float th, float y, float lod) {
  vec2 uv = vec2(fract(th / 6.28318), clamp(1.0 - (y - 1.0) / 38.0, 0.01, 0.99));
  vec3 c = ebDec(textureLod(uEb, (vec2(0.0, 1704.0 + D.id * 428.0) + uv * vec2(2048.0, 428.0)) / EB_SIZE, lod).rgb, 8.0);
  c = pow(c, vec3(uEbC.y));
  return (uEbW * c.r + uEbK * c.g * uEbE.y + uEbL * c.b) * uEbA.x;
}
vec3 ebShellLight(vec3 L) { return uEbW * L.r * uEbA.y + uEbK * L.g * uEbA.z + uEbG * L.b * uEbA.w; }

// Light arriving through the glazing at p along d.
vec3 ebInside(EDome D, vec3 p, vec3 d, float px) {
  vec4 K = ebCore(D);
  K.yz *= uEbF.z;
  float shift = (eBase(D, p.x) - (D.id < 0.5 ? 14.0 : 12.0)) * uEbF.y;
  vec3 r = normalize(vec3(d.x, d.y * (1.0 - uEbC.z), d.z));
  vec3 o = p - vec3(K.x, 0.0, 0.0);
  vec2 h = eCyl(o.xz, r.xz, K.yz);
  float lod = clamp(log2(max(px * 11.0, 1.0)), 0.0, 5.0);
  float w = 0.0; vec3 col = vec3(0.0);
  if (h.y > 0.0) {
    float t = max(h.x, 0.0);
    vec3 q = o + r * t;
    float y = q.y + uEbE.z - shift;
    float face = dot(normalize(q.xz / (K.yz * K.yz)), -normalize(r.xz + 1e-5));
    w = (1.0 - smoothstep(K.w - 5.0, K.w + 1.0, y)) * smoothstep(0.05, 0.65, face);
    if (w > 0.0) col = ebIn(D, atan(q.z / K.z, q.x / K.y), y, lod);
  }
  if (w < 1.0) {
    // far side of the vault, lit from within
    vec3 so = (p - vec3(0.0, D.shell.w, 0.0)) / D.shell.xyz, sd = d / D.shell.xyz;
    float a = dot(sd, sd), b = dot(so, sd), qq = max(0.0, b * b - a * (dot(so, so) - 1.0));
    float T = max(4.0, (-b + sqrt(qq)) / a);
    vec3 f = p + d * T;
    vec2 uv = ebUv(D, f), g = vec2(0.006);
    vec3 L = ebLight(D, uv, g, g);
    vec3 T3 = ebTruss(D, uv, vec2(0.002), vec2(0.002));
    float tr = T3.x;
    float hb = max(f.y - eBase(D, f.x), 0.0);
    // glow of the drum nearby, blurred
    vec2 q2 = o.xz / K.yz, e2 = r.xz / K.yz;
    float tc = max(0.0, -dot(q2, e2) / (dot(e2, e2) + 1e-6));
    vec2 pc = q2 + e2 * tc;
    vec3 halo = ebIn(D, atan(pc.y, pc.x + 1e-4), clamp(o.y + r.y * tc + uEbE.z - shift, 8.0, K.w - 4.0), 6.0) * exp(-max(length(pc) - 1.0, 0.0) * 2.5);
    // the vault is lit from below in broad scallops, broken by its own lattice
    float ang = atan(f.z, f.x);
    float scal = 0.55 + 0.45 * cos(ang * 18.0) * exp(-hb / 14.0) + 0.5 * (lmN(vec2(ang * 3.0, hb * 0.08 + D.id * 5.0)) - 0.5);
    float vault = (0.25 + 1.0 * exp(-hb / 16.0)) * scal;
    vec3 back = (uEbG * vault * 0.6 + ebShellLight(L) * 1.2 + uEbK * T3.z * uEbA.z) * uEbB.x * (1.0 - 0.7 * tr) + halo * 0.6;
    col = mix(back, col, w);
  }
  return col;
}
`;

export const BAKE_CODE = /* glsl */`
if (ebOn()) {
  vec3 ebDx = dFdx(vLmWorld), ebDy = dFdy(vLmWorld);
  if (em >= 10 && em < 20) {
    EDome D = eDome(eKey < 50.0);
    vec3 p = eLocal(D, vLmWorld), d = eDir(D, eRay);
    float h = max(p.y - eBase(D, p.x), 0.0);
    // outward direction of the shell here
    float cc = D.id < 0.5 ? 21.0 : 23.0;
    vec3 sn = normalize(vec3(p.x - clamp(p.x, -cc, cc), h * 1.2 + 2.0, p.z));
    vec3 ps = p - sn * 0.6;
    vec2 uv = ebUv(D, ps);
    vec2 gx = ebUv(D, ps + eDir(D, ebDx)) - uv, gy = ebUv(D, ps + eDir(D, ebDy)) - uv;
    vec3 L = ebLight(D, uv, gx, gy);
    vec3 Tr = ebTruss(D, uv, gx, gy);
    float ao = mix(0.35, 1.0, smoothstep(0.3, 1.0, Tr.y));
    float fall = exp(-h / uEbE.x);
    float fres = pow(1.0 - clamp(dot(sn, -d), 0.0, 1.0), 3.0);
    vec3 thru = uEbW * L.r * uEbB.y * 2.0 + uEbK * Tr.z * uEbA.z * 0.5;
    // a continuous band of light just above the eave
    float ang = eAng(D, p);
    thru += mix(uEbL, uEbK, 0.5) * uEbF.w * 0.3 * exp(-h / 2.5) * (0.6 + 0.4 * cos(ang * 44.0));
    vec3 col = vec3(0.0);
    ebK = uLmNight;
    if (em == 10) {
      vec2 g = vLmUv; float fw = max(fwidth(g.x), fwidth(g.y));
      float far = smoothstep(0.35, 0.9, fw);
      float fr = mix(eLines(g, 0.05 / t1.x, fw, 1.0), 0.2, far);
      vec3 pt = p + d * (1.1 / max(dot(sn, -d), 0.35));
      float tr = ebTruss(D, ebUv(D, pt), gx, gy).x;
      vec3 ins = ebInside(D, p, d, pxm) * fall * (1.0 - 0.5 * fres);
      vec3 tl = uEbK * Tr.z * uEbA.z * 1.2 + uEbW * L.r * uEbA.y * 0.6;
      col = ins + thru;
      col = mix(col, col * 0.25 + tl, tr * uEbD.w);
      col = mix(col, col * 0.2 + tl * 0.6, fr * uEbD.w);
      col *= mix(1.0, vLmInfo.y, 0.5);
    } else if (em == 13 || em == 14) {
      vec3 n = eDir(D, lmWorldN);
      float r2 = fract(vLmInfo.z * 7.77);
      // faces turned down and inward catch the light from inside
      float inward = clamp(0.55 - 0.6 * dot(n, sn) - 0.3 * n.y, 0.0, 1.2);
      float k = em == 14 ? 1.3 : 0.25 + 0.9 * inward;
      col = ebShellLight(L) * k * ao * (0.8 + 0.4 * r2);
      col += uEbK * Tr.z * uEbA.z * (em == 14 ? 0.8 : 0.3 + 0.5 * clamp(-n.y + 0.3, 0.0, 1.0));
      col += vec3(0.6, 0.65, 0.8) * uEbC.w * (0.4 + 0.6 * max(n.y, 0.0)) * ao;
      if (uEbC.x > 0.0) col += (ebInside(D, p, d, max(pxm, 0.4)) * fall + thru) * uEbC.x * (em == 14 ? 1.5 : 0.6 + 0.6 * inward);
    } else if (em == 17) {
      col = (uEbK * Tr.z * uEbA.z + uEbW * L.r * uEbA.y) * 0.5 + vec3(0.004);
    } else if (em == 15) {
      vec3 n = eDir(D, lmWorldN);
      float dist = length(vLmUv);
      float rad = 0.09, W = max(rad, pxm * 0.8);
      float core = (1.0 - smoothstep(W - pxm * 0.6, W + pxm * 0.6, dist)) * pow(rad / W, 1.2);
      float far = smoothstep(0.4, 1.0, pxm / t1.x);
      float I = mix(core * 3.0, 0.12, far);
      col = vec3(0.85, 0.7, 1.0) * I * uEbB.z + vec3(0.6, 0.62, 0.8) * uEbC.w * 0.5 * (0.5 + 0.5 * n.y) + ebShellLight(L) * 0.3;
    } else if (em == 12) {
      vec3 M = ebMask(D, uv, gx, gy);
      vec3 n = ebNrm(D, uv, gx, gy);
      float inward = clamp(0.55 - 0.6 * dot(n, sn) - 0.3 * n.y, 0.0, 1.2);
      vec3 ins = ebInside(D, p, d, pxm) * fall + thru;
      vec3 gl = mix(ins, ins * 0.25 + uEbK * Tr.z * uEbA.z, Tr.x * uEbD.w);
      vec3 hd = ebShellLight(L) * (0.3 + 0.9 * inward) * ao + ins * uEbC.x * 0.8 + vec3(0.6, 0.65, 0.8) * uEbC.w * 0.6;
      col = gl * max(1.0 - M.r - M.g - M.b, 0.0) + hd * M.r + gl * 0.3 * M.g + vec3(0.85, 0.7, 1.0) * M.b * 4.0 * uEbB.z;
    } else if (em == 16) {
      col = (ebInside(D, p, d, pxm) + uEbL * 0.03) * uEbD.x;
    } else if (em == 11) {
      vec2 g = vLmUv / vec2(2.1, 4.6), fw = fwidth(g), q = abs(fract(g) - 0.5);
      vec2 l = smoothstep(0.47 - fw, vec2(0.49), q);
      float fr = max(l.x, l.y) * (1.0 - 0.6 * smoothstep(0.3, 1.0, max(fw.x, fw.y)));
      col = mix(ebInside(D, p, d, pxm) + uEbL * 0.03, vec3(0.01), fr) * uEbD.x * vLmInfo.y;
    }
    ebC = col;
  } else if (em == 20) {
    int role = int(lmU1.x + 0.5);
    if (role > 0) {
      float g = vLmInfo.y;
      float down = clamp(0.5 - lmWorldN.y, 0.0, 1.0);
      vec3 tint = mix(vec3(1.0, 0.82, 0.62), uEbK, uEbH.x);
      float k = role == 1 ? 0.12 + 0.25 * down + 0.3 * g : role == 2 ? 0.1 + 0.12 * down + 0.5 * g : 0.05 + 0.6 * g;
      ebC = tint * k * uEbD.y * (0.6 + 0.4 * vLmColor.a) * clamp(dot(diffuseColor.rgb, vec3(0.33)) * 1.6, 0.5, 1.2);
      ebK = uLmNight * 0.6;
    }
  } else if (em == 25) {
    int role = int(lmU1.x + 0.5);
    if (role > 0) {
      float gy = vLmWorld.y - 4.0;
      float s = vLmWorld.x + vLmWorld.z;
      float zone = 0.5 + 1.0 * lmN(vec2(s * 0.08, floor(gy / 5.0) * 3.0));
      float top = gy < 5.3 ? 4.7 : gy < 10.3 ? 9.7 : 15.0;
      float dn = max(top - gy, 0.0);
      float x = (fract(s / 3.0) - 0.5) * 3.0, w = 0.35 + dn * 0.45;
      float sc = exp(-x * x / (w * w));
      float k = role == 3 ? 1.5 : role == 2 ? 0.9 : (0.35 + 1.8 * sc * exp(-dn / 2.2) + 0.5 * exp(-dn / 0.8));
      ebMul = mix(vec3(1.0), vec3(k * zone * uEbD.x) * mix(vec3(1.0), uEbL * 1.25, 0.5), uLmNight);
    } else ebMul = vec3(mix(1.0, uEbD.z, uLmNight));
  } else if (em == 30 || em == 31) {
    ebMul = vec3(mix(1.0, uEbD.z, uLmNight));
  }
}
`;
