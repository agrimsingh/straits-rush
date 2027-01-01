// One Fullerton: neutral cladding, warm pools under the eaves, teal glazing and a white name.
import { DROP, DRUM, L, PORTAL_H, SHELLS, leadS, tailS } from '../one/layout';
import { f } from './common';
import { col as cl, knob as kn } from './scheme';

// Rows of eave downlights, laid out as in one/shells.ts: first fitting, direction, count.
const rows = (o: number) => SHELLS.map((sh) => {
  const len = Math.abs(tailS(sh, L.glassW) - leadS(sh, L.glassW));
  return `best = min(best, ffRow(s, vec3(${f(leadS(sh, o) + sh.dir * 3)}, ${f(sh.dir)}, ${f(Math.floor((len - 6) / 6.5))})));`;
}).join(' ');

export const ONE_PARS = /* glsl */`
float ffRow(float s, vec3 r) { return abs(s - (r.x + r.y * clamp(floor((s - r.x) * r.y / 6.5 + 0.5), 0.0, r.z) * 6.5)); }
// Distance along the front to the nearest eave downlight.
float ffEave(float s, bool west) {
  float best = 9.0;
  if (west) { ${rows(L.glassW - 1.3)} } else { ${rows(L.glassE + 0.9)} }
  return best;
}
// Interior behind curtain glazing. x along, y above the floor, H storey height. Mean near 1.
float ffHall(vec2 q, vec2 par, float H, float px, float seed) {
  float D = 6.0, y = clamp(q.y, 0.0, H);
  float tUp = par.y > 0.01 ? (H - y) / par.y : 1e3, tDn = par.y < -0.01 ? y / -par.y : 1e3;
  float t = min(min(tUp, tDn), D);
  vec2 hp = q + par * t;
  float w = max(px, 0.02), v;
  if (tUp < D) v = 1.1 + 3.0 * ffCov(hp.x / 2.4, 0.25, 0.75, w / 2.4) * ffCov(t / 2.0, 0.4, 0.6, w / 0.7);
  else if (tDn < D) v = 0.45 + 0.3 * t / D;
  else {
    float drop = H - hp.y, sc = (fract(hp.x / 2.6) - 0.5) * 2.6;
    v = 0.6 + 0.4 * hp.y / H + 1.0 * exp(-ffSq(sc / (0.3 + drop * 0.35))) * exp(-drop / (H * 0.7));
    v *= 1.0 - 0.6 * ffCov(hp.x / 8.0, 0.0, 0.15, w / 8.0);
  }
  v *= 1.15 - 0.35 * t / D;
  vec2 np = q + par * 2.0;
  float cell = floor(np.x / 2.2), nr = lmH(vec2(cell, seed));
  v *= 1.0 - 0.6 * step(np.y, 0.7 + 0.5 * nr) * ffCov(np.x / 2.2, 0.15, 0.85, w / 2.2) * step(0.3, nr);
  vec2 o = vec2((fract(np.x / 2.2) - 0.5) * 2.2, np.y - min(H * 0.65, 2.4));
  v += step(0.45, nr) * (3.0 * ffDot(o, 0.12, px) + 0.3 * exp(-dot(o, o) * 2.0));
  return mix(v, 1.0, smoothstep(0.3, 1.0, px));
}
`;

export const ONE = /* glsl */`
{
  int role = int(lmU0.x + 0.5);
  vec3 q = ofQ(vLmWorld), n = ofN(ffN), n0 = ofN(lmWorldN), v = ofN(ffV);
  float s = q.x, y = q.y, o = q.z;
  bool west = o < 2.0;
  bool inPass = abs(s) < ${f(L.pass + 0.6)} && y < 10.8;
  bool inDrop = s > ${f(DROP.s0 - 0.1)} && s < ${f(DROP.s1 + 0.1)} && o > ${f(L.clad + 0.3)} && o < ${f(DROP.back + 0.3)} && y < ${f(PORTAL_H + 0.1)};
  bool indoor = lmU1.x > 0.5 || (role == 12 && abs(s) > ${f(L.pass)} && o > ${f(L.glassW)} && o < (y > 3.9 ? ${f(L.glassE)} : ${f(L.shopE)}) && y < 11.0);
  float tex = clamp(ffAlb / 0.4, 0.04, 1.5);
  float kept = max(mix(1.0, clamp(0.55 + ffL0 * 5.0, 0.55, 1.8), ${kn('oneKeep')}), 0.2);
  float eave = ffEave(s, west);
  float along = abs(n0.x) > 0.6 ? o : s;
  vec2 T = normalize(vec2(n0.z, -n0.x) + vec2(1e-5, 0.0));
  vec2 par = clamp(vec2(dot(v.xz, T), v.y) / max(-dot(v, n0), 0.25), vec2(-3.0), vec2(3.0));
  float run = floor(along / 16.0 + 0.3);
  float litRun = step(lmH(vec2(run, west ? 5.0 : 9.0)), ${kn('glassShare')});

  if (role == 5) {
    float i = lmU0.y;
    if (abs(i - 1.9) < 0.05) ffC = ${cl('letter')} * 1.8 * clamp(vLmInfo.y * 1.2, 0.4, 1.0);
    else if (abs(i - 1.6) < 0.05) ffC = ${cl('led')};
    else if (abs(i - 4.5) < 0.05) ffC = vec3(1.0, 0.9, 0.75) * 1.8;
    else ffK = 0.0;
  } else if (role == 4) {
    bool upper = lmU0.y > 1.0, drum = abs(lmU0.y - ${f(DRUM.base - 3.5)}) < 0.1;
    float gk = ofGlass;
    // Whether the authored room behind this pane is lit.
    float o0 = lmU0.y, ost = max(1.0, floor((lmU0.z - o0) / 3.4 + 0.3)), osh = (lmU0.z - o0) / ost;
    float osi = clamp(floor((y - o0) / osh), 0.0, ost - 1.0), ofl = o0 + osi * osh;
    vec2 okey = vec2(floor(vLmUv.x / 8.0), floor(vLmInfo.z * 10.0) + ofl), orun = vec2(floor(vLmUv.x / 24.0 + 0.3), ofl);
    float olit = abs(o0 - ${f(L.slab)}) < 0.1
      ? max(step(1.0 - lmU0.w, lmH(orun + 3.1)) * step(0.12, lmH(okey + 3.1)), step(1.0, lmU0.w)) * (osi > 0.5 ? step(0.75, lmH(orun + 8.0)) : 1.0)
      : step(1.0 - lmU0.w, lmH(okey + 3.1));
    olit *= step(lmU1.y, 1.5) * (1.0 - smoothstep(0.15, 0.5, ffPx));
    float fl = upper ? (y > 7.8 ? 7.8 : ${f(L.slab)}) : 0.0, Hs = upper ? 3.6 : ${f(L.ceil)};
    if (upper && west && !inPass) { fl = y > 8.4 ? 8.4 : 4.8; Hs = y > 8.4 ? 3.2 : 3.6; }
    float hall = ffHall(vec2(vLmUv.x, y - fl), par, Hs, ffPx, fl + 3.0);
    float pane = 0.85 + 0.3 * lmH(floor(vec2(vLmUv.x / 2.7, y / 1.2)));
    vec3 G;
    if (upper) {
      float on = max(litRun, step(1.0, lmU0.w));
      if (inPass) on = max(on, 0.7);
      if (y > 8.4) on *= 0.75;
      if (drum) on *= 0.8;
      // Keep the authored interior where it is lit.
      float own = clamp(ffL0 * 6.0, 0.0, 5.0);
      float hv = hall * hall;
      hv = mix(hv, own, ${kn('glassMix')} * olit);
      on = max(on, olit);
      G = mix(${cl('glassDark')} * (0.5 + 0.6 * hall), ${cl('glass')} * hv * (0.7 + 0.6 * lmH(vec2(floor(vLmUv.x / 8.0), fl))), on);
    } else {
      G = ${cl('shop')} * mix(hall * hall, clamp(ffL0 * 6.0, 0.0, 5.0), ${kn('glassMix')} * olit) * (0.7 + 0.6 * lmH(vec2(floor(vLmUv.x / 8.0), 1.0)));
    }
    ffC = mix(${cl('frame')} * 0.8, G * pane, gk);
    if (lmU1.y > 0.5 && lmU1.z > 0.1 && abs(y - lmU1.z - 0.6) < 0.6) ffC = ${cl('glassDark')} * 1.3;
  } else if (indoor) {
    bool upper = y > 3.9 && y < 11.0;
    vec3 t = upper ? ${cl('glass')} : ${cl('shop')};
    float lvl = clamp(ffL0 * 5.0, 0.0, 4.0);
    ffC = t * (0.35 * clamp(ffAlb / 0.3, 0.1, 1.5) + 0.8 * lvl) * mix(vec3(1.0), ffHue, 0.5);
  } else if (role == 2) {
    ffC = ${cl('fascia')} * 0.35 * clamp(ffAlb / 0.3, 0.5, 1.5);
  } else if (role == 0 && t0.y > 0.75 && t0.x < 0.2) {
    // Spandrel glass.
    ffC = ${cl('glassDark')} * 1.3;
  } else if (role == 7 || role == 14 || role == 10 || role == 11 || role == 12 || (o > ${f(L.shopE - 0.5)} && y < 4.3 && !inPass)) {
    ffK = 0.0;
  } else {
    vec3 C;
    float faceK = 0.7 + 0.3 * abs(n.z) + 0.3 * ffDown - 0.3 * ffUp;
    if (inDrop) {
      vec2 g = vec2((fract((s - ${f(DROP.s0 + 2.5)}) / 4.2 + 0.5) - 0.5) * 4.2, o - (o < -5.4 ? -7.0 : -3.8));
      float pool = exp(-dot(g, g) / 3.0);
      C = ${cl('drop')} * (0.55 + 0.6 * pool) * (ffDown > 0.5 ? 1.0 : 0.6 + 0.5 * y / ${f(PORTAL_H)});
      tex = clamp(ffAlb / 0.25, 0.15, 1.5);
    } else if (inPass && ffDown > 0.3) {
      // Grid of downlights in the passage soffits.
      vec2 g;
      if (o < -3.5 || o > 6.5) {
        float sg = o < 0.0 ? -1.0 : 1.0, a = sg < 0.0 ? -3.5 : 6.5, b = sg < 0.0 ? -10.4 : 16.8, nr = sg < 0.0 ? 3.0 : 4.0;
        float lip = b - sg * 1.6 * ffSq(s / ${f(L.pass + 0.3)});
        float kx = clamp(floor(s / 3.4 + 0.5), -2.0, 2.0) * 3.4;
        float lipK = b - sg * 1.6 * ffSq(kx / ${f(L.pass + 0.3)});
        float t = clamp(floor((o - a) / (lipK - a) * nr), 0.0, nr - 1.0);
        g = vec2(s - kx, o - mix(a, lipK, (t + 0.5) / nr));
        C = ${cl('soffit')} * (1.0 - 0.3 * smoothstep(0.7, 1.0, (o - a) / (lip - a)));
      } else {
        g = y < 8.0 ? vec2((fract((s + 7.5) / 3.0 + 0.5) - 0.5) * 3.0, o - 1.5) : vec2(s - clamp(floor(s / 6.0 + 0.5), -1.0, 1.0) * 6.0, o - (o < 1.5 ? -1.5 : 4.5));
        C = ${cl('soffit')} * 0.9;
      }
      float d2 = dot(g, g);
      C = C * (0.8 + 0.7 * exp(-d2 / 1.5)) + vec3(1.0, 0.9, 0.75) * 2.0 * ffDot(g, 0.16, ffPx);
    } else if (ffDown > 0.5 && y > 6.0 && y < 14.0) {
      // Eave soffits with a warm pool around each fitting.
      float across = west ? o - ${f(L.glassW - 1.3)} : o - ${f(L.glassE + 0.9)};
      vec2 g = vec2(eave, across);
      float pool = exp(-dot(g, g) / 7.0);
      C = mix(${cl('soffit')}, ${cl('eaveGlow')}, pool) + vec3(1.0, 0.9, 0.75) * 2.0 * ffDot(g, 0.16, ffPx);
    } else if (y > ${f(DRUM.ring - 0.2)}) {
      C = mix(${cl('fascia')}, ${cl('soffit')}, ffDown) * (0.8 + 0.4 * cos(s * 1.3));
    } else if (role == 1) {
      // Broad street light, a little stronger under each eave fitting.
      float pool = exp(-ffSq(eave / 3.5)) * smoothstep(0.0, 6.0, y);
      C = ${cl('clad')} * (0.6 + 0.35 * smoothstep(0.0, 5.0, y) + 0.7 * pool) * faceK * kept;
      C *= 0.95 + 0.1 * lmH(floor(vec2(s / 1.5, y / 1.2)));
    } else if (role == 3) {
      C = (y < 4.5 && ffDown > 0.5 ? ${cl('soffit')} * 1.3 : ${cl('fascia')} * (inPass ? 1.6 : 1.0)) * faceK * kept;
    } else if (role == 0 && t0.y > 0.45 && t0.x < 0.4) {
      // Aluminium mullions.
      C = ${cl('frame')} * (inPass ? 1.2 : 0.7 + 0.4 * litRun + 0.4 * exp(-ffSq(eave / 2.5))) * faceK;
      tex = clamp(ffAlb / 0.42, 0.5, 1.3);
    } else {
      C = ${cl('clad')} * (inPass ? 1.3 : 0.9) * faceK * kept;
    }
    ffC = C * tex * mix(1.0, ffOcc, 0.5) * mix(vec3(1.0), ffHue, 0.6);
  }
}
`;
