/** The one material every nightwalk visitor shares: idle and walking motion, and night light gathered from the city's lamps. */
import * as THREE from 'three';
import { cityLightGlsl } from '../../../render/lighting/city';
import { CELL_CAP, CUTOFF, GRID_N, STRIDE } from '../../../render/lighting/city/layout';
import { bindSharedUniforms, extendMaterial, inject, SR_GLSL } from '../../../render/lighting/shared';
import { PULL } from './batch';
import { TONE_GLSL } from './tone';

const VARY = 'varying vec4 vPr; varying vec3 vPrN; varying vec3 vPrL;\n';

const MOTION = /* glsl */ `
uniform float prTime;
uniform float prIdle;
// A slow drift that rests between moves.
float prDrift(float t, float s) { return sin(t * 0.37 + s * 40.0) * 0.6 + sin(t * 0.91 + s * 17.0) * 0.4; }
vec3 prRX(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); }
vec3 prRY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }
vec3 prRA(vec3 p, vec3 k, float a) { float c = cos(a), s = sin(a); return p * c + cross(k, p) * s + k * dot(k, p) * (1.0 - c); }
float prHash(float n) { n = fract(n * 0.1031); n *= n + 33.33; n *= n + n; return fract(n); }
// A value in -1..1 that rests for a while, then eases to the next.
float prHold(float t, float s, float ease) {
  float i = floor(t), f = smoothstep(1.0 - ease, 1.0, t - i), o = floor(s * 997.0) * 7.31;
  return mix(prHash(i + o), prHash(i + 1.0 + o), f) * 2.0 - 1.0;
}
// Swings between the two sides, resting on each.
float prSwap(float t, float s, float ease) {
  float i = floor(t), f = smoothstep(1.0 - ease, 1.0, t - i), o = floor(s * 997.0) * 3.17;
  float a = (mod(i, 2.0) * 2.0 - 1.0) * (0.5 + 0.5 * prHash(i + o)), b = (mod(i + 1.0, 2.0) * 2.0 - 1.0) * (0.5 + 0.5 * prHash(i + 1.0 + o));
  return mix(a, b, f);
}
// Rises, holds and falls once in each period of 'len' seconds, on some periods only.
float prNow(float t, float len, float s, float odds) {
  float u = t / len + s * 13.0, i = floor(u), f = u - i;
  return step(1.0 - odds, prHash(i * 1.37 + floor(s * 991.0) * 5.3)) * smoothstep(0.05, 0.3, f) * (1.0 - smoothstep(0.55, 0.8, f));
}

void prMove(int id, vec4 w, inout vec3 p, inout vec3 n) {
  vec4 neck = texelFetch(prRig, ivec2(0, id), 0), shR = texelFetch(prRig, ivec2(1, id), 0), shL = texelFetch(prRig, ivec2(2, id), 0), hip = texelFetch(prRig, ivec2(3, id), 0);
  float s = aYaw.y, t = prTime + s * 100.0, gait = aWho.y, walk = aWho.z;
  float aw = w.y + w.z, sg = w.z > w.y ? 1.0 : -1.0; vec3 sh = w.z > w.y ? shL.xyz : shR.xyz;
  if (walk > 0.0) {
    if (w.x > 0.0) {
      float yaw = (prDrift(t, s) * 0.38 + aAux.x) * neck.w * w.x;
      float nod = (sin(t * 1.3 + s * 9.0) * 0.035 + prDrift(t * 1.7, s + 0.3) * 0.05) * w.x;
      p = neck.xyz + prRY(prRX(p - neck.xyz, nod), yaw); n = prRY(prRX(n, nod), yaw);
    }
    if (aw > 0.0) { float a = sin(gait) * sg * 0.26 * walk * aw * (shR.w > 0.0 ? 0.3 : 1.0); p = sh + prRX(p - sh, a); n = prRX(n, a); }
    // Legs: swing about the hip, the knee folds while the leg comes through.
    float lw = abs(w.w), ls = w.w < 0.0 ? -1.0 : 1.0, ph = gait + (ls < 0.0 ? 3.14159 : 0.0);
    float leg = smoothstep(0.0, 0.25, lw) * walk;
    if (leg > 0.0) {
      vec3 H = vec3(p.x, hip.y, hip.z), K = vec3(p.x, hip.y * 0.55, hip.z);
      float swing = -sin(ph) * 0.26 * leg;
      float bend = max(cos(ph + 0.9), 0.0) * 0.34 * leg * smoothstep(0.06, -0.06, p.y - K.y);
      p = K + prRX(p - K, bend);
      p = H + prRX(p - H, swing); n = prRX(n, swing + bend);
    }
    p.y += (abs(cos(gait)) * 0.025 - 0.025) * walk;
    p.x += sin(gait) * 0.012 * walk;
    return;
  }

  // Body styles: 0 easy, 1 talk, 2 listen, 3 film, 4 browse, 5 fixed at a rail, 6 music, 7 posed, 8 phone, 9 hand at the face.
  float body = shL.w, K = prIdle;
  float talk = float(body == 1.0), hear = float(body == 2.0), film = float(body == 3.0), shop = float(body == 4.0), rail = float(body == 5.0);
  float beat = float(body == 6.0), posed = float(body == 7.0), phone = float(body == 8.0), bound = float(body == 9.0);
  float loose = (1.0 - rail) * (1.0 - 0.5 * posed);
  // Each person keeps their own pace.
  t *= 0.85 + 0.3 * fract(s * 7.13);
  // Bursts of speech, shared by head, hands and trunk.
  float say = talk * smoothstep(-0.4, 0.4, sin(t * 1.1 + s * 30.0) + 0.5 * sin(t * 1.9 + s * 11.0));
  float nodB = hear * prNow(t, 2.4, s, 0.7);
  float sip = prNow(t, 3.8, s + 0.4, 0.9);
  float away = prNow(t, 4.0, s + 0.2, 0.75);
  float touch = prNow(t, 3.0, s + 0.6, 0.85);
  float pan = film * prSwap(t * 0.4, s + 0.1, 0.8);
  float groove = beat * sin(t * 4.2);
  float hgt = p.y, Kc = min(K, 1.0), sips = texelFetch(prRig, ivec2(10, id), 0).w;

  if (w.x > 0.0) {
    float amp = max(neck.w, 0.6) * (1.0 - 0.45 * max(talk, hear)) * (1.0 - 0.8 * film) * (1.0 - 0.5 * posed) * (1.0 - 0.8 * bound) * (1.0 - phone * (1.0 - away));
    float yaw = mix(prSwap(t * 0.7, s, 0.4), prHold(t * 0.7, s, 0.4), 0.3) * 0.5 * amp * K + aAux.x * neck.w * (1.0 - bound);
    float nod = prHold(t * 0.5, s + 0.3, 0.35) * 0.1 * amp + sin(t * 7.0) * 0.09 * nodB + sin(t * 5.0 + s * 5.0) * 0.06 * say + abs(groove) * 0.1;
    nod -= phone * away * 0.32 + film * away * 0.08;
    nod -= (sips > 0.5 ? sip * 0.12 : 0.0);
    nod *= K; yaw *= w.x; nod *= w.x;
    p = neck.xyz + prRY(prRX(p - neck.xyz, nod), yaw); n = prRY(prRX(n, nod), yaw);
  }
  if (aw > 0.0) {
    int side = w.z > w.y ? 1 : 0;
    vec4 el = texelFetch(prRig, ivec2(4 + side, id), 0);
    float st = el.w;
    if (st > 0.0) {
      float fore = smoothstep(0.4, 0.6, aw), up = smoothstep(0.05, 0.3, aw), held = step(0.93, aw);
      float go = 0.0, lift = 0.0, out_ = 0.0, swing = 0.0, q = t + sg * 1.3, upright = 0.0;
      if (st == 1.0) { swing = sin(q * 1.6) * 0.06; lift = 0.08 + 0.06 * sin(q * 1.3); go = say * 0.85; lift += sin(q * 4.5) * 0.12 * say; }
      else if (st == 2.0) { float g = max(say, 0.3); go = g * (0.5 + 0.5 * sin(q * 2.1)); lift = sin(q * 4.6) * 0.18 * g - (1.0 - say) * 0.3; out_ = sin(q * 3.0 + 1.0) * 0.22 * g * sg; }
      else if (st == 3.0) { go = sips > 1.5 ? 1.0 - sip : sip; upright = 1.0; lift = sin(q * 4.0) * 0.18 * say * (1.0 - sip) + sin(t * 1.5) * 0.08; }
      else if (st == 4.0) { lift = sin(t * 1.8) * 0.1; swing = sin(t * 1.2) * 0.05; }
      else if (st == 5.0) { go = away; lift = sin(t * 2.4) * 0.07 + sin(t * 11.0) * 0.02; }
      else if (st == 6.0) { go = away; swing = sin(t * 1.1 + 2.0) * 0.06; }
      else if (st == 7.0) { go = touch; out_ = sin(q * 2.4) * 0.2 * sg; lift = sin(q * 3.4) * 0.1; }
      else if (st == 8.0) { go = 0.5 + 0.5 * sin(q * 4.2); out_ = sin(q * 2.1) * 0.25 * sg; swing = sin(q * 4.2 + 1.0) * 0.12; upright = 1.0; }
      else if (st == 9.0) { go = 1.0 - prNow(t, 3.6, s + 0.3, 0.85); upright = 1.0; }
      else { go = 0.5 + 0.5 * sin(q * 3.0); }
      go *= Kc;
      vec4 T = texelFetch(prRig, ivec2(6 + side, id), 0), U = texelFetch(prRig, ivec2(8 + side, id), 0);
      vec3 hd = texelFetch(prRig, ivec2(10 + side, id), 0).xyz;
      float fa = T.w * go, ua = U.w * go;
      lift *= K; out_ *= K; swing *= K;
      // What is held stays upright while the forearm carries it.
      vec3 keep = p - hd, keepN = n;
      float fl = -lift * fore, fo = out_ * fore, ff = fa * fore;
      p = el.xyz + prRY(prRX(prRA(p - el.xyz, T.xyz, ff), fl), fo); n = prRY(prRX(prRA(n, T.xyz, ff), fl), fo);
      float uu = ua * up, sw = swing * up;
      p = sh + prRX(prRA(p - sh, U.xyz, uu), sw); n = prRX(prRA(n, U.xyz, uu), sw);
      if (upright * held > 0.5) {
        vec3 h2 = el.xyz + prRY(prRX(prRA(hd - el.xyz, T.xyz, fa), -lift), out_);
        h2 = sh + prRX(prRA(h2 - sh, U.xyz, ua), swing);
        p = h2 + keep; n = keepN;
      }
    }
  }
  // The trunk turns and leans over the hips; arms go with it.
  float tr = (aw > 0.0 ? 1.0 : smoothstep(hip.y - 0.05, hip.y + 0.3, hgt)) * loose * K;
  float twist = (prSwap(t * 0.4, s + 0.5, 0.55) * 0.12 * (1.0 - film) + pan * 0.28 + groove * 0.16 + shop * sin(t * 1.4) * 0.12 + say * sin(t * 2.0) * 0.05) * tr;
  float lean = (prHold(t * 0.4, s + 0.8, 0.5) * 0.02 + say * (0.015 + 0.015 * sin(t * 2.4)) + shop * 0.07 * touch + nodB * 0.015 + sin(t * 1.7) * 0.008) * tr;
  p = hip.xyz + prRY(prRX(p - hip.xyz, lean), twist); n = prRY(prRX(n, lean), twist);
  // Weight moves from one foot to the other.
  float shift = (prSwap(t * 0.35, s + 0.9, 0.5) * 0.035 + sin(t * 1.1 + s * 9.0) * 0.008 + groove * 0.05) * loose * K;
  float lo = aw > 0.0 ? 1.0 : smoothstep(0.0, hip.y, hgt), hi = aw > 0.0 ? 0.8 : smoothstep(hip.y, neck.y, hgt);
  p.x += shift * (lo - 0.3 * hi);
  p.z += sin(t * 0.8 + s * 4.0) * 0.01 * lo * loose * K;
  p.y -= abs(groove) * 0.025 * lo * K;
  // And now and then the whole figure turns a little on the spot.
  float pivot = prSwap(t * 0.3, s + 0.15, 0.5) * (0.1 + 0.1 * bound + 0.06 * phone) * loose * (1.0 - 0.5 * film) * K;
  p = prRY(p, pivot); n = prRY(n, pivot);
}
`;

const GATHER = /* glsl */ `
const vec3 PR_W = vec3(0.2126, 0.7152, 0.0722);
// E: light reaching the point from every side. dir: the way to the lamps, weighted by their strength.
void prGather(vec3 p, out vec3 E, out vec3 dir) {
  E = vec3(0.0); dir = vec3(0.0);
#ifdef SR_CITY
  if (!srBound || SRC_GRID.w < 0.5) return;
  float nearW = srCityNear(p);
  if (nearW > 0.0) {
    int base = srCityCell(p);
    vec4 list = srCityFetch(base);
    for (int i = 0; i < ${CELL_CAP}; i++) {
      if (i == 8) list = srCityFetch(base + 1);
      float word = list.x, hi = floor(word * (1.0 / 4096.0)), idf = word - hi * 4096.0;
      if (idf < 0.5) break;
      list = (i & 1) == 0 ? vec4(hi, list.yzw) : vec4(list.yzw, 0.0);
      int id = int(idf) * ${STRIDE};
      vec4 A = srCityFetch(id);
      vec3 d = A.xyz - p;
      float d2 = max(dot(d, d), 1e-4), q = d2 * abs(A.w);
      if (q >= 1.0) continue;
      vec3 L = d * inversesqrt(d2);
      vec4 B = srCityFetch(id + 1), K = srCityFetch(id + 3);
      float win = 1.0 - q * q;
      vec3 rad = B.rgb * (win * win * srCityBeam(srCityFetch(id + 2), K, L) / (d2 + B.w));
      float fade = max(rad.r, max(rad.g, rad.b)) * ${(1 / CUTOFF).toFixed(4)} - 1.0;
      if (fade <= 0.0) continue;
      rad *= min(fade, 1.0);
      E += rad; dir += L * dot(rad, PR_W);
    }
    if (SRC_MISC.x > 0.5) {
      vec4 o = srCityPool((p.xz - SRC_GRID.xy) * (SRC_GRID.z / ${GRID_N}.0), 1.0);
      float rc = srCityRecv(o.a, p.y, vec3(0.0, 1.0, 0.0));
      E += o.rgb * rc;
    }
    E *= nearW; dir *= nearW;
  }
  if (SRC_FAR.w > 0.0) {
    vec4 f = srCityFar(p.xz);
    float rc = (1.0 - nearW) * (1.0 - smoothstep(0.0, 10.0, p.y - f.a));
    E += f.rgb * rc;
  }
#ifdef SR_FIELD
  vec4 F; vec3 FL; float fh;
  srFieldAt(p, F, FL, fh);
  E += F.rgb; dir += FL * dot(F.rgb, PR_W);
#endif
#endif
}
// The key comes from the nearest lamps, or from a lamp somewhere around the body where none is listed.
vec3 prKey(vec3 dir, float ka, float t) {
  vec3 own = normalize(vec3(cos(ka), 0.65, sin(ka)));
  vec3 lamp = length(dir) > 1e-4 ? normalize(dir) : own;
  lamp = normalize(vec3(lamp.x, clamp(lamp.y, 0.25, 0.7), lamp.z) + own * 0.3);
  return normalize(mix(own, lamp, t));
}
`;

const VERT = VARY + PULL + MOTION + GATHER + /* glsl */ `
uniform vec4 prLook;  // gain in the dark, gain under lamps, irradiance halfway, shape
uniform vec4 prLook2; // tint, bay glow, bounce, debug
uniform vec4 prLook3; // fill, face lift, sheen, shade from neighbours
uniform vec4 prLook4; // backlight, curve between dark and lit, lift near the eye, 0
uniform vec4 prLamp;  // colour of the place's lamps, gain
uniform vec4 prFill;  // colour of its fill
uniform vec4 prGlow;  // colour of the glow from prFrom, strength
uniform vec2 prFrom;
vec3 gP = vec3(0.0), gN = vec3(0.0, 1.0, 0.0); vec2 gUv = vec2(0.0);
void prPose() {
  int c = int(position.x + 0.5);
  gP = aPos.xyz; vPr = vec4(0.0); vPrL = vec3(0.0); vPrN = gN;
  if (c >= int(aYaw.w + 0.5) * 3) return;
  int base = int(texelFetch(prRig, ivec2(3, int(aWho.x + 0.5)), 0).w + 0.5);
  uvec4 A = texelFetch(prVerts, prAt(base + int(texelFetch(prIndex, prAt(int(aYaw.z + 0.5) + c), 0).r)), 0);
  vec2 zw = unpackHalf2x16(A.y);
  vec3 p = vec3(unpackHalf2x16(A.x), zw.x);
  float ch = floor((zw.y + 2.0) / 4.0);
  vec4 w = vec4(equal(vec4(ch), vec4(0.0, 1.0, 2.0, 3.0))) * (zw.y - ch * 4.0);
  vec4 na = prS8(A.w); vec3 n = na.xyz;
  gUv = unpackUnorm2x16(A.z);
  float glow = na.w < 0.0 ? 1.0 : 0.0;
  float hgt = p.y;
  // Faces keep more of their own light.
  float faceM = w.x * saturate(n.z * 1.5);
  float ao = glow > 0.5 ? 1.0 : mix(na.w * mix(0.75, 1.0, saturate(hgt * 1.7)), 1.0, 0.15 + 0.35 * faceM);
  int id = int(aWho.x + 0.5);
  prMove(id, w, p, n);
  // Build varies a little from person to person.
  p.xz *= 1.0 + aAux.z * (1.0 - w.x);
  p *= aPos.w;
  float face = aYaw.x + 3.14159265;
  gN = normalize(prRY(n, face));
  gP = aPos.xyz + prRY(p, face);

  // One reading per body, so the level is steady over the figure.
  vec3 E, dir;
  prGather(aPos.xyz + vec3(0.0, 1.3, 0.0), E, dir);
  float e = dot(E, PR_W);
  float t = e / (e + prLook.z);
  vec3 K = prKey(dir, aAux.w, t);
  // Turn a key that shines from behind the camera round to the side and a little behind, so bodies keep a lit and a shaded half.
  vec3 toEye = cameraPosition - aPos.xyz;
  float dist = length(toEye);
  vec3 V = toEye / dist;
  vec2 across = vec2(-V.z, V.x);
  across *= dot(K.xz, across) < 0.0 ? -1.0 : 1.0;
  vec2 kh = K.xz + across * max(dot(K.xz, V.xz) - 0.15, 0.0) * 1.4;
  kh = mix(kh, across * 0.65 - V.xz * 0.5, prLook4.x);
  K = normalize(vec3(kh.x, K.y, kh.y));
  float tc = mix(t, t * t, prLook4.y - 1.0);
  float g = mix(prLook.x, prLook.y, tc) * (1.0 + prLook4.z * (1.0 - t) * saturate((16.0 - dist) / 12.0)) * aWho.w * prLamp.w;
  // Each place has its own lamps; those listed nearby shift that hue.
  vec3 hue = clamp(E / max(e, 1e-3), 0.65, 1.45) * mix(vec3(1.0), prLamp.rgb, 0.5);
  vec3 C = mix(vec3(1.0), mix(prLamp.rgb, hue, t * 0.5), prLook2.x) * g;

  // Warm key from the lamps, cooler fill from the sky and the city opposite.
  float nk = dot(gN, K);
  float key = saturate((nk + 0.15 + 0.2 * faceM) / (1.0 + 0.2 * faceM));
  key = key * key * (3.0 - 2.0 * key);
  float sky = 0.6 + 0.4 * gN.y;
  vec3 fillC = mix(C, prFill.rgb * g, 0.7 * prLook2.x);
  float fill = sky * (0.8 + 0.35 * saturate(-nk + 0.2));
  // Neighbours block light from their side.
  float occ = 1.0 - prLook3.w * aShade.z * (0.5 + 0.5 * saturate(dot(gN.xz, aShade.xy))) * (1.0 - 0.4 * w.x);
  float form = mix(0.68, 1.1, saturate((hgt - 0.2) / 1.3)) * occ * (1.0 + prLook3.y * faceM) * ao;
  vec3 L = mix(C * sky, fillC * (fill * prLook3.x) + C * (key * 1.45), prLook.w) * form;
  vec2 toBay = normalize(prFrom - aPos.xz + 1e-3);
  float nb = dot(gN.xz, toBay) * 0.98 + gN.y * 0.3, glowK = prLook2.y * prGlow.w;
  float bounce = saturate(0.5 - gN.y) * saturate(1.0 - hgt / 1.5);
  L += prGlow.rgb * (saturate(nb * 0.9 + 0.1) * glowK * occ * ao) + C * (bounce * prLook2.z * 1.8 * ao);
  // A lit phone screen on the face above it.
  L += vec3(0.75, 0.85, 1.1) * (aShade.w * faceM * saturate(0.6 - gN.y) * 0.22);
  // Rim light only where a source stands behind the body.
  float back = saturate(nk * 0.8 + 0.2) * (0.4 + 0.6 * saturate(0.3 - dot(V, K)));
  float backB = saturate(nb * 0.8 + 0.2) * saturate(0.3 - dot(V.xz, toBay));
  float rim = (g * back * 2.2 + backB * (0.25 + glowK * 2.0)) * ao * occ;
  float sp = saturate(dot(gN, normalize(K + V)));
  sp *= sp; sp *= sp; sp *= sp; sp *= sp;
  L += C * (sp * prLook3.z * (0.3 + w.x) * ao);
  vPrL = prLook2.w > 0.5 ? vec3(e / 8.0, t, 0.5) : L;
  vPr = vec4(rim, glow, aAux.y, w.x); vPrN = gN;
}
`;

export function nightwalkMaterial(map: THREE.Texture, U: Record<string, THREE.IUniform>) {
  const city = cityLightGlsl('');
  const m = new THREE.MeshLambertMaterial({ map });
  m.name = 'nightwalk-crowd';
  Object.assign(m.userData, { srAdopted: true, pbr: 'own' });
  extendMaterial(m, {
    id: `characters-nightfix${city.includes('srCityFetch(') ? '-c' : ''}`, order: 50, uniforms: U,
    apply(sh) {
      let v = inject(sh.vertexShader, 'common', SR_GLSL + city + VERT);
      v = inject(v, 'beginnormal_vertex', 'prPose(); objectNormal = gN;');
      sh.vertexShader = inject(v, 'begin_vertex', 'transformed = gP; vMapUv = gUv;');
      let f = inject(sh.fragmentShader, 'common', VARY + 'uniform vec4 prLook2; uniform vec4 prGrade;\n' + TONE_GLSL);
      f = f.replace('#include <normal_fragment_begin>', () => THREE.ShaderChunk.normal_fragment_begin.replace(/ \*= faceDirection;/g, ';'));
      // Faces up close keep their finest texels.
      f = f.replace('#include <map_fragment>', 'diffuseColor *= texture2D(map, vMapUv, -0.7 * vPr.w);');
      f = '#define SR_NO_DIRECT\n#define SR_NO_INDIRECT\n#define SR_NO_OUTPUT\n#define SR_NO_SURFACE\n#define SR_NO_SHADE_FILL\n#define SRD_OFF\n' + f.replace(/#include <lights_fragment_begin>[\s\S]*?#include <aomap_fragment>/, () => `
if (vPr.z < 0.99 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > vPr.z) discard;
vec3 srWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
vec3 srWorldN = normalize(vPrN);
vec3 alb = diffuseColor.rgb;
alb = max(mix(vec3(dot(alb, PS_W)), alb, prGrade.x), 0.0);
float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
vec3 c = alb * vPrL + (alb * 1.5 + 0.03) * (rim * prGrade.z * vPr.x) * vec3(1.08, 0.98, 0.88);
// Pale cloth rolls off before it glows.
float cl = dot(c, PS_W);
c /= 1.0 + prGrade.y * cl;
c = 0.08 * pow(max(c, vec3(1e-5)) / 0.08, vec3(prGrade.w));
c = mix(c, diffuseColor.rgb * vec3(0.4, 0.42, 0.46), vPr.y);
if (prLook2.w > 0.5) c = vPrL;
vec3 e = psUntone(c) * psToneD.y;
reflectedLight.indirectDiffuse = e * 0.35; reflectedLight.directDiffuse = e * 0.65;
#include <aomap_fragment>`);
      sh.fragmentShader = f;
    },
  });
  return m;
}

/** Soft shadows on the ground: a contact patch and a longer throw away from the key light. */
export function shadowMaterial(U: Record<string, THREE.IUniform>) {
  const m = new THREE.ShaderMaterial({
    uniforms: { prLook: U.prLook!, prLook4: U.prLook4! }, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6,
    vertexShader: SR_GLSL + cityLightGlsl('') + GATHER + /* glsl */ `
uniform vec4 prLook; uniform vec4 prLook4;
attribute vec4 fA; attribute vec4 fB; varying vec3 vF;
void main() {
  vec2 q = position.xz * fB.xy; float a = fB.z;
  vec3 o = fA.xyz;
  if (fB.w > 0.5) {
    vec3 E, dir; prGather(fA.xyz + vec3(0.0, 1.3, 0.0), E, dir);
    float e = dot(E, PR_W), t = pow(e / (e + prLook.z), prLook4.y);
    vec3 K = prKey(dir, fA.w, t);
    vec2 d = -normalize(K.xz + 1e-4), s = vec2(-d.y, d.x);
    float len = fB.y * clamp(0.8 / max(K.y, 0.3), 0.8, 1.8);
    o.xz += d * len * 0.85 + d * position.z * len + s * position.x * fB.x * (1.0 + 0.5 * position.z);
    a *= (0.35 + 0.65 * t) * (0.75 - 0.45 * position.z);
  } else o.xz += q;
  vF = vec3(position.xz, a);
  gl_Position = projectionMatrix * viewMatrix * vec4(o + vec3(0.0, 0.02, 0.0), 1.0);
}`,
    fragmentShader: 'varying vec3 vF; void main(){ float d = clamp(1.0 - length(vF.xy), 0.0, 1.0); gl_FragColor = vec4(0.0, 0.0, 0.0, min(1.0, d * d * (3.0 - 2.0 * d) * vF.z)); }',
  });
  bindSharedUniforms(m.uniforms);
  return m;
}
