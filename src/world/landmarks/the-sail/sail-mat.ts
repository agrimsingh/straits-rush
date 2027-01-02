// Daylight layers of The Sail over the facade layout of sail-light.ts: the city each part of the glass mirrors,
// traced offline against the mapped surroundings, and the sky each part of the face sees. Runs after SL_CODE and
// replaces only the daylight colour, so the night light of sail-light.ts stays as it is.
import * as THREE from 'three';
import { assetIO } from '../../../core/assets-io';
import { moduleLoad } from '../_kit/moduleload';

const ATLAS = 'landmarks/the-sail/sail-mat-v3.webp';
/** The field of mirrored surroundings sits in the top right of the file. */
const X = 1376, FW = 512, FH = 480;
const blank = () => { const t = new THREE.DataTexture(new Uint8Array([128, 220, 0, 255]), 1, 1); t.needsUpdate = true; return t as THREE.Texture; };
export const MAT_UNIFORMS: Record<string, THREE.IUniform> = { uSmField: { value: blank() } };

async function read(path: string): Promise<THREE.Texture | null> {
  const buf = await assetIO.tryRead(path);
  if (!buf) return null;
  const img = await createImageBitmap(new Blob([buf], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
  const c = document.createElement('canvas');
  c.width = FW; c.height = FH;
  c.getContext('2d')!.drawImage(img, -X, 0);
  img.close();
  const t = new THREE.CanvasTexture(c);
  t.name = 'the-sail-mat-field'; t.flipY = false; t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** False when the atlas is unavailable; the towers then keep the daylight of sail-light.ts. */
async function loadMat(): Promise<boolean> {
  if (typeof createImageBitmap === 'undefined' || typeof document === 'undefined') return false;
  try {
    // The material lives on the main thread, so a build worker only checks the file.
    if (typeof window === 'undefined') return !!(await assetIO.tryRead(ATLAS));
    const t = await read(ATLAS);
    if (!t) return false;
    MAT_UNIFORMS.uSmField.value = t;
    return true;
  } catch (e) { console.warn('the-sail material atlas unavailable', e); return false; }
}
/** Settles before build.ts is imported (see earlyModules in _kit/moduleload.ts), so the material can read it. */
export let MAT_READY = false;
moduleLoad(loadMat().then((ok) => { MAT_READY = ok; }));

export const MAT_PARS = /* glsl */`uniform sampler2D uSmField;
const vec2 uSmDay = vec2(0.82, 0.45); // x gain, y share of indirect light
const vec4 uSmGrad = vec4(0.7000, 160.0000, 0.3000, 0.7000); // x height gradient, y top of gradient, z turn across the curve, w hue shift
const vec3 uSmMir = vec3(0.7, 0.7, 0.5); // x mirrored city, y sky occlusion, z relief share of the form
const vec3 uSmZone = vec3(1.0, 1.05, 0.75); // x east gain, y west gain, z fin gain
const vec4 uSmCpt = vec4(0.9000, 0.9500, 0.9000, 0.2000); // x second tower end gain, y its side gain, z recess gain, w extra band
const float uSmCon = 0.15; // contrast of the floor rhythm
// Atlas coordinates of a point on the faces.
vec2 smAt(vec2 uv) { return vec2(uv.x * 5.0 / 1376.0, (256.0 - uv.y) * 5.0 / 1280.0); }

const vec4 uSm0A = vec4(0.9800, 1.0000, 0.6750, 1.1000); // x gain, y form shading, z pane variation, w floor rhythm
const vec4 uSm0B = vec4(0.9900, 1.0500, 0.6000, 0.5000); // x fin depth, y saturation, z hue split, w mirrored city
const vec4 uSm0E = vec4(1.0000, 0.5000, 1.2000, 0.8500); // y highlight cap, z recess depth, w trim gain
const vec4 uSm0G = vec4(0.4000, 0.9000, 1.0000, 0.8500); // x sheen, y west gain, z cp gain

// Brightness of what the glass mirrors, around 1. az in radians, y height.
float smEnv(vec3 R, float y, float s) {
  float az = atan(R.x, -R.z);
  // Broad banks of brighter and dimmer sky.
  // Brightest sky over the bay to the north-east, dimmer toward the city and the far east.
  float sky = 1.0 + 0.08 * sin(az * 2.0 + 0.8) + 0.04 * sin(az * 5.1 + y * 0.012 + 1.0);
  float cl = lmN(vec2(az * 2.0 + s * 0.015, y * 0.012 + R.y * 2.0));
  sky *= 0.93 + 0.14 * cl;
  // Neighbouring towers mirrored low on the face, with soft edges.
  float u = az * 1.2 + s * 0.045 + y * 0.0015;
  float id = floor(u), fu = fract(u);
  float h1 = lmH(vec2(id, 3.7)), h2 = lmH(vec2(id, 8.1));
  float top = 40.0 + 90.0 * h1;
  float w0 = 0.2 + 0.2 * h2, w1 = w0 + 0.25 + 0.2 * h1;
  float m = smoothstep(w0 - 0.04, w0 + 0.04, fu) * (1.0 - smoothstep(w1 - 0.04, w1 + 0.04, fu)) * (1.0 - smoothstep(top - 4.0, top + 4.0, y)) * step(0.35, h2);
  float floors = 0.95 + 0.1 * sin(y * 1.5);
  return sky * mix(1.0, 0.75 * floors, m * uSm0B.w);
}
`;

export const MAT_CODE = /* glsl */`
// lmU0: kind, left edge of the face, edge light position (-1 none), edge light top.
if (slK >= 6 && slN < 1.0) {
  vec2 uv = vLmUv, fw = max(fwidth(uv), vec2(1e-3));
  float h = vLmWorld.y - 4.0;
  float dist = distance(vLmWorld, cameraPosition);
  vec3 V = (vLmWorld - cameraPosition) / dist;
  vec3 N = lmWorldN;
  float far = smoothstep(330.0, 560.0, dist);
  vec3 L = normalize(vec3(-0.67, 0.62, 0.41));
#ifdef SR_LIT
  if (srBound) L = srSunDir;
#endif
  float smG = 1.0 + uSmGrad.x * (smoothstep(10.0, uSmGrad.y, h) - 0.55);
  vec3 trimC = vec3(0.29, 0.335, 0.355) * uSm0E.w;
  float key = smoothstep(-0.6, 0.8, dot(N, L));
  vec3 day = vec3(0.0);
  if (slK == 7) {
    float seg = 0.88 + 0.12 * slCov(h / 3.2, 0.08, 1.0, fw.y / 3.2);
    float up = N.y;
    day = trimC * seg * (up < -0.5 ? 0.45 : up > 0.5 ? 1.2 : 0.85 + 0.5 * key) * mix(1.0, smG, uSmMir.z);
  } else {
    float u0 = lmU0.y;
    int face = slK == 8 ? 6 : u0 < 10.0 ? 0 : u0 < 100.0 ? 1 : u0 < 170.0 ? 2 : u0 < 210.0 ? 3 : u0 < 240.0 ? 4 : 5;
    bool cp = face >= 2 && face <= 4;
    bool side = face <= 3;
    float s = face == 6 ? uv.x : uv.x - u0, y = uv.y;
    vec3 T = inverseTransformDirection(normalize(lmTg + 1e-7), viewMatrix);
    T = normalize(vec3(T.x, 0.0, T.z) + 1e-6);
    float ndv = max(-dot(V, N), 0.2);
    vec2 par = vec2(dot(V, T), V.y) / ndv;
    float seed = float(face) * 37.0 + 5.0;
    float fl = y / 3.2, wy = fw.y / 3.2, row = floor(fl), fy = fract(fl);
    float aa = 1.0 - smoothstep(0.4, 1.0, wy);
    float crown = cp ? 198.4 : 217.6;
    float top = side ? slTop(cp, s) : (cp ? 215.0 : 245.0);

    // Shading around the curved plan.
    float form = 1.0;
    // The sheen slides along the curve as the viewer moves round the tower.
    float slide = clamp(dot(V, vec3(-0.897, 0.0, -0.442)) / max(-dot(V, vec3(0.442, 0.0, -0.897)), 0.3), -1.0, 1.0);
    float sc = 13.0 - 10.0 * slide, sd = (s - sc) / 13.0;
    if (face <= 1) form = 0.95 + 0.2 * exp(-sd * sd) - 0.06 * smoothstep(35.0, 71.0, s);
    else if (face == 4) form = mix(1.15, 0.8, smoothstep(4.0, 16.0, s));
    else if (side) form = mix(1.1, 0.85, smoothstep(0.0, 38.0, s));
    form = mix(1.0, form * (0.95 + 0.3 * key), uSm0A.y);
    if (face == 1 || face == 3) form *= 0.9;
    vec2 smUv = face == 6 ? vec2(255.0 + abs(mod(uv.x, 32.0) - 16.0), uv.y + 40.0) : uv;
    vec3 smF = textureLod(uSmField, smAt(smUv), 0.0).rgb;
    // Baked surroundings in the glass and the sky each part of the face sees.
    float smTurn = face <= 1 ? 0.5 - smoothstep(0.0, 71.0, s) : face <= 3 ? 0.5 - smoothstep(0.0, 38.0, s) : 0.0;
    float smGain = smG * (1.0 + uSmGrad.z * smTurn * 1.4) * mix(1.0, smF.r * 2.0, uSmMir.x) * (1.0 + uSmMir.y * (smF.g - (face <= 1 ? 0.9 : 0.75)));
    smGain = max(smGain, 0.3);

    bool lattice = y > crown && (side ? s < (cp ? 11.0 : 25.5) : face == 4);
    if (lattice) {
      float cy = y - crown;
      float see = cp ? smoothstep(2.8, 3.6, cy) : smoothstep(6.0, 6.8, cy);
      vec2 gw = fw / 1.5;
      float bars = max(slCov(s / 2.0, 0.0, 0.3, gw.x * 0.75), slCov(cy / 3.2, 0.0, 0.3, fw.y / 3.2));
      bars = max(bars, max(slCov(cy / 6.4, 0.0, 0.1, fw.y / 6.4), slIn(y, top - 0.9, top + 5.0, fw.y)));
      vec2 bk = vec2(s, cy) + par * 6.0;
      float back = max(slCov((bk.x + bk.y) / 8.0, 0.0, 0.12, fw.x / 5.6), slCov((bk.x - bk.y) / 8.0, 0.0, 0.12, fw.x / 5.6));
      vec3 frame = vec3(0.13, 0.19, 0.25);
      vec3 thru = mix(vec3(0.36, 0.44, 0.52), frame * 1.2, back);
      vec3 under = vec3(0.15, 0.24, 0.30) * (0.85 + 0.3 * slCov(fl, 0.1, 0.4, wy));
      day = mix(mix(under, thru, see), frame, bars * mix(0.4, 1.0, see));
    } else {
      vec2 b; float nm;
      int bay = slBay(face, s, y, b, nm);
      bool inCrown = y > crown && face != 6;
      if (inCrown) { bay = 4; b = vec2(cp ? 11.0 : 0.0, cp ? 40.0 : 72.0); nm = cp ? 9.0 : 24.0; }
      float bw = b.y - b.x, bu = s - b.x;
      bool west = face <= 1 && s > 27.0;
      float mw = bw / nm;

      // Glass colour of each part.
      vec3 eastC = vec3(0.136, 0.236, 0.300), westC = vec3(0.074, 0.142, 0.166), cpC = vec3(0.052, 0.115, 0.180), cpsC = vec3(0.120, 0.200, 0.230);
      vec3 midC = west ? vec3(0.080, 0.140, 0.172) : vec3(0.148, 0.238, 0.292);
      vec3 G = cp ? (bay == 0 ? cpC * uSm0G.z : cpsC) : mix(midC, west ? westC : eastC, uSm0B.z);
      if (west) G *= uSm0G.y;
      G *= cp ? (bay == 0 ? uSmCpt.x : uSmCpt.y) : west ? uSmZone.y : uSmZone.x;
      if (face == 5 || face == 6) G = midC * 0.85;

      // Reflection.
      vec3 R = reflect(V, N);
      float env = smEnv(R, y, s);
      float fres = pow(1.0 - ndv, 3.0);
      float refl = mix(1.0, env, uSm0G.x) * (1.0 + 0.15 * fres);

      // Pane grid.
      float pitch = bay == 0 ? 1.5 : mw / max(1.0, floor(mw / 1.7 + 0.5));
      float cx = bu / pitch, wx = fw.x / pitch;
      float ax = 1.0 - smoothstep(0.6, 1.6, wx);
      vec2 pid = vec2(floor(cx), row) + floor(b.x) * 3.0;
      // Filter across the nearest pane edge.
      float nb = fract(cx) < 0.5 ? -1.0 : 1.0;
      float edgeD = min(fract(cx), 1.0 - fract(cx));
      vec2 pv = slPane(pid, seed);
      if (edgeD < wx * 0.5) pv = mix(pv, slPane(pid + vec2(nb, 0.0), seed), 0.5 - edgeD / wx);
      pv *= uSm0A.z * mix(0.3, 1.0, ax * aa) * mix(1.0, 0.75, far) * (inCrown ? 0.3 : 1.0);
      if (west && bay == 2) {
        float mr = lmH(vec2(floor(bu / mw) + b.x, row) + seed + 77.0);
        pv.y = (mr > 0.6 ? 0.4 : -0.15) * uSm0A.z * mix(0.6, 1.0, aa);
        pv.x *= 0.7;
      }

      // Floor rhythm: slab line, frosted lower pane, transom, vision glass.
      float rh = uSm0A.w * (cp && bay == 0 ? 1.2 : west ? 1.15 : 1.0);
      float slab = slCov(fl, 0.0, 0.1, wy);
      float lowP = slCov(fl, 0.1, 0.4, wy);
      float tran = slCov(fl, 0.4, 0.45, wy);
      float vis = slCov(fl, 0.45, 1.0, wy);
      float mull = slCov(cx, 0.0, 0.1, wx);
      float lowK = west ? 1.3 : cp ? 1.4 : 1.25;
      float visK = 1.0 - (lowK - 1.0) * 0.55 + 0.12;
      float g = slab * 0.6 + lowP * lowK * (1.0 + pv.y * (west ? 1.0 : 0.8)) + tran * 0.65 + vis * visK * (1.0 + pv.x);
      g = mix(1.0 + pv.x * 0.6, g, rh);
      g *= 1.0 - 0.35 * mull + 0.03;
      // Pale blinds read less saturated than open glass.
      vec3 Gc = mix(G, vec3(slL(G)), clamp(pv.x * vis, 0.0, 1.0) * 0.35);
      Gc = mix(Gc, Gc * vec3(0.97, 1.05, 1.0), lowP * (west ? 1.0 : 0.4));
      g = max(1.0 + (g - 1.0) * (1.0 + uSmCon), 0.1);
      // Deep glass runs bluer, glass full of sky runs paler.
      float smZ = clamp((smGain - 1.0) * 1.6, -1.0, 1.0) * uSmGrad.w;
      Gc *= 1.0 + smZ * vec3(0.3, 0.0, -0.12);
      vec3 c = Gc * max(g, 0.1) * refl * smGain;
      float smR = mix(1.0, smGain, uSmMir.z);
      // Occasional open awning catching the sky.
      if (bay == 0 && !cp) {
        float aw = step(0.975, lmH(pid + seed + 41.0)) * ax * aa;
        c = mix(c, G * 2.0 * refl * smGain, aw * slCov(fl, 0.75, 0.95, wy));
      }
      vec3 solidC = trimC * vec3(0.88, 0.95, 1.0) * smR;

      if (bay == 2) {
        // Paired slim fins: edge-on they nearly vanish, seen obliquely their flanks show.
        float fx = bu / mw + 0.5, wfx = fw.x / mw;
        float front = 0.4 / mw;
        float flank = min((0.1 + abs(par.x)) * 0.8 * uSm0B.x / mw, 0.3);
        float f0 = 0.5 - front * 0.5, f1 = 0.5 + front * 0.5;
        float a0 = par.x > 0.0 ? f0 - flank : f0, a1 = par.x > 0.0 ? f1 : f1 + flank;
        float cov = slCov(fx, a0, a1, wfx);
        float gap = slCov(fx, 0.5 - front * 0.2, 0.5 + front * 0.2, wfx) * (1.0 - smoothstep(0.02, 0.1, flank));
        cov = max(cov - gap, 0.0);
        // Shade the fins throw on the glass beside them.
        float shd = max(slCov(fx, a0 - 0.12, a1 + 0.12, wfx) - cov, 0.0) * (0.4 + flank * 3.0);
        c *= 1.0 - 0.4 * min(shd, 1.0);
        vec3 fc = mix(G * 1.8 * smR, solidC, 0.7) * uSmZone.z * (0.8 + 0.25 * slCov(fl, 0.05, 1.0, wy)) * mix(0.8, 0.95, smoothstep(0.0, 1.0, abs(par.x)));
        c = mix(c, fc, cov * mix(0.6, 0.95, smoothstep(0.1, 0.5, abs(par.x))));
        c *= 1.0 - 0.25 * slCov(fx, -0.03, 0.03, wfx);
      } else if (bay == 3) {
        float fx = bu / mw, wfx = fw.x / mw;
        float pier = slCov(fx, 0.0, 0.28, wfx);
        float sl2 = slCov(fl, 0.0, 0.25, wy);
        float cov = max(pier, sl2);
        float rev = slCov(fl, 0.82, 1.0, wy) + slCov(fx, 0.28, 0.4, wfx);
        float rr = mix(0.0, lmH(vec2(floor(fx), row) + seed) - 0.45, aa);
        c = mix(c * (0.8 + 0.8 * rr) * (1.0 - 0.4 * min(rev, 1.0)), solidC * 0.85, cov);
      } else if (bay == 1) {
        // Recessed balconies with parallax.
        float fx = bu / mw, mu = fract(fx) * mw;
        vec2 o = clamp(par, -1.2, 1.2) * 1.4 * uSm0E.z;
        float by = fy + o.y / 3.2;
        float soff = mix(clamp(o.y / 3.2, 0.0, 0.7), clamp((by - 0.98) / max(wy, 0.02), 0.0, 1.0), aa);
        float cheek = mix(clamp(abs(o.x) / mw, 0.0, 0.8), 1.0 - slIn(mu + o.x, 0.0, mw, fw.x), 1.0 - smoothstep(0.5, 1.5, fw.x));
        float rr = lmH(vec2(floor(fx) + b.x, row) + seed);
        vec3 Gr = G * smR * uSmCpt.z;
        vec3 rec = Gr * (0.18 + 0.25 * step(0.8, rr) * aa);
        rec = mix(rec, Gr * 0.4, soff);
        rec = mix(rec, Gr * 0.5, cheek * 0.8);
        float edge = slCov(fl, 0.0, 0.2, wy);
        float rail = slCov(fl, 0.2, 0.5, wy);
        float jamb = max(max(slIn(bu, -1.0, 0.25, fw.x), slIn(bu, bw - 0.25, bw + 1.0, fw.x)), nm > 1.5 ? slIn(bu, mw - 0.3, mw + 0.3, fw.x) : 0.0);
        float solid = max(edge, jamb);
        rec = mix(rec, Gr * 0.7 * refl, rail * 0.45);
        c = mix(rec, mix(G * 2.0 * smR, solidC, 0.9), solid);
      } else if (bay == 5) {
        c = solidC;
      } else if (bay == 4 && face <= 1 && s > 66.0 && !inCrown) {
        // Ledges every ten floors on the end strip.
        float lf = fl - 2.5;
        float led = slCov(lf / 10.0, 0.0, 0.03, wy / 10.0);
        float lsh = slCov(lf / 10.0, 0.96, 1.0, wy / 10.0);
        c = mix(c * (1.0 - 0.5 * lsh) * 0.92, solidC, led);
      }

      // Service floors.
      float dark = 0.0, terr = 0.0;
      if (face <= 1) {
        if (!west) dark = slIn(fl, 57.0, 58.0, wy) + (0.45 + uSmCpt.w) * slIn(fl, 22.0, 23.0, wy);
        else if (bay == 2) terr = slIn(fl, 44.0, 45.0, wy);
        if (west && bay != 1) dark = 0.6 * slIn(fl, 66.0, 67.0, wy);
      } else if (cp) {
        if (bay == 0) dark = slIn(fl, 55.0, 56.0, wy) + 0.6 * slIn(fl, 46.0, 47.0, wy) + 0.6 * slIn(fl, 25.0, 26.0, wy);
        terr = slIn(fl, 35.0, 36.0, wy);
      }
      c = mix(c, c * vec3(0.4, 0.48, 0.72), dark);
      float post = slCov(bu / 1.9, 0.0, 0.22, fw.x / 1.9);
      float vent = terr * slCov(fl, 0.2, 0.9, wy) * (1.0 - post);
      c = mix(c, G * 0.1, vent);

      // Occlusion beside the mast and under the crossbar.
      float occ = 1.0;
      if (face <= 1) {
        occ *= mix(0.75, 1.0, smoothstep(0.6, 2.5, abs(s - 27.0)));
        if (face == 0) occ *= 1.0 - 0.35 * slIn(s, 23.0, 42.0, fw.x) * slIn(y, 191.2, 193.2, fw.y);
      }
      day = c * form * occ;
    }
  }
  slCol = slSat(day, uSm0B.y) * uSm0A.x * uSmDay.x * mix(1.0, 0.9, smoothstep(380.0, 650.0, dist));
  // Soft shoulder keeps bright panes from washing out.
  slCol = slCap(slCol, uSm0E.y);
}
`;

/** Runs after SL_LIT. Coated glass takes only part of the bounce that post adds to shaded walls. */
export const MAT_LIT = /* glsl */`
if (slOn > 0.0 && slN < 1.0) {
  vec3 o = reflectedLight.indirectDiffuse;
  float ind = mix(uSmDay.y, 1.0, slN);
  reflectedLight.directDiffuse = o * (1.0 - ind);
  reflectedLight.indirectDiffuse = o * ind;
}
`;
