// Materials of the Waterboat House: one extended kit shader for every opaque surface and one for clear glass.
import { extendUber, surface, type Surface, type SurfaceSpec } from '../../_kit/kit';
import { ORIGIN } from '../plan';

const PARS = /* glsl */`
float wbCov(float x, float lo, float hi, float w) {
  w = max(w, 1e-4);
  vec2 s = vec2(x - lo) + vec2(-0.5, 0.5) * w;
  float d = hi - lo;
  vec2 i = floor(s) * d + min(fract(s), d);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float wbIn(float x, float lo, float hi, float w) { return clamp(min(x - lo, hi - x) / max(w, 1e-4) + 0.5, 0.0, 1.0); }
float wbFbm(vec2 p) { return lmN(p) * 0.55 + lmN(p * 2.17 + 5.3) * 0.3 + lmN(p * 4.9 + 1.7) * 0.15; }
// Night emission in display-referred units.
float wbNight() {
#ifdef SR_LIT
  return uLmNight * uLmGlow * 1.25 / max(srExposure, 1.0);
#else
  return uLmNight * uLmGlow * 0.75;
#endif
}
const vec3 WB_WARM = vec3(1.0, 0.72, 0.46);

// Room seen through an opening. q: position in the opening (m), size: opening size, rd: ray (x right, y up, z in).
// Returns albedo-like colour; 'lamp' receives emitted light.
vec3 wbRoom(vec2 q, vec2 size, vec3 rd, float seed, float sill, float kind, out vec3 lamp) {
  lamp = vec3(0.0);
  float rw = kind > 0.5 ? 7.0 : max(size.x + 1.6, 3.6), rh = kind > 0.5 ? 4.4 : 3.5, rdp = kind > 0.5 ? 6.0 : 4.2;
  vec3 ro = vec3(kind > 0.5 ? mod(q.x, rw) : q.x + (rw - size.x) * 0.5, q.y + sill, 0.0);
  if (kind > 0.5) seed += floor(q.x / rw) * 1.7;
  vec3 box = vec3(rw, rh, rdp);
  vec3 d = rd + vec3(1e-4);
  vec3 tw = (step(0.0, d) * box - ro) / d;
  tw = max(tw, 0.0);
  float t = min(tw.x, min(tw.y, tw.z));
  vec3 h = ro + d * t;
  float tone = lmH(vec2(seed, 3.1));
  vec3 wall = mix(vec3(0.62, 0.52, 0.40), vec3(0.50, 0.50, 0.46), tone);
  vec3 c;
  float fall = 1.0 - 0.5 * h.z / rdp;
  if (tw.y <= tw.x && tw.y <= tw.z) {
    if (d.y > 0.0) {
      c = vec3(0.62, 0.6, 0.56);
      vec2 g = fract(h.xz / 1.8) - 0.5;
      lamp += WB_WARM * 3.0 * smoothstep(0.09, 0.05, length(g));
      c *= 0.8;
    } else {
      c = vec3(0.30, 0.21, 0.14) * (0.85 + 0.3 * lmH(vec2(floor(h.x * 6.0), seed)));
    }
  } else if (tw.z <= tw.x) {
    c = wall * mix(0.75, 1.05, h.y / rh);
    // dado, a picture or shelving
    c *= mix(0.62, 1.0, step(0.95, h.y));
    float px = fract(h.x / 2.4) * 2.4;
    float pic = step(0.6, px) * step(px, 1.8) * step(1.35, h.y) * step(h.y, 2.25);
    if (kind > 0.5 || tone > 0.55) {
      float sh = step(0.3, h.y) * step(h.y, 2.2) * step(0.2, px) * step(px, 2.2);
      vec3 goods = mix(vec3(0.5, 0.25, 0.15), vec3(0.2, 0.35, 0.4), lmH(floor(h.xy * vec2(5.0, 2.5)) + seed)) * (0.5 + lmH(floor(h.xy * vec2(5.0, 2.5)) + 9.0));
      c = mix(c, goods, sh);
    } else c = mix(c, mix(vec3(0.25, 0.3, 0.32), vec3(0.55, 0.4, 0.25), lmN(h.xy * 3.0 + seed)), pic);
  } else c = wall * 0.72;
  c *= fall;
  // furniture layer
  float fd = 1.6;
  vec2 f = ro.xy + d.xy / d.z * fd;
  if (fd / d.z < t) {
    float cell = floor(f.x / 2.2), fx = abs(fract(f.x / 2.2) - 0.5) * 2.2;
    float r = lmH(vec2(cell, seed));
    float furn = max(step(fx, 0.5) * step(abs(f.y - 0.76), 0.04), step(abs(fx - 0.75), 0.16) * step(f.y, 0.95) * max(step(abs(fx - 0.86), 0.05), step(abs(f.y - 0.46), 0.04)));
    if (kind > 0.5) furn = step(fx, 0.7) * step(f.y, 1.5);
    c = mix(c, vec3(0.12, 0.09, 0.07), furn * step(0.25, r));
    float pend = smoothstep(0.16, 0.1, length(vec2(fx, f.y - 2.5))) * step(0.4, r);
    lamp += WB_WARM * 2.5 * pend;
  }
  return c;
}
`;

const CODE = /* glsl */`
int role = int(lmU0.x + 0.5);
vec3 wp = vLmWorld - vec3(${ORIGIN.map((v) => v.toFixed(1)).join(', ')});
vec2 fw = max(fwidth(vLmUv), vec2(1e-4));
float px = max(fw.x, fw.y);
vec3 alb = vLmColor.rgb;
vec3 Vv = normalize(vViewPosition);
vec3 rd = vec3(dot(-Vv, lmTg), dot(-Vv, lmBt), max(dot(Vv, lmN0), 0.12));
float fres = pow(1.0 - clamp(dot(Vv, lmN0), 0.0, 1.0), 4.0);
float nk = wbNight();
vec2 bump = vec2(0.0);
vec3 emit = vec3(0.0);
float wallK = 1.0 - smoothstep(0.5, 0.8, abs(lmWorldN.y));

if (role <= 2) {
  // 1 ashlar with pale joints, 2 dressed trim, 0 plain paint or metal. lmU0.y weathering.
  float wth = lmU0.y;
  vec2 q = vLmUv;
  if (role == 1) {
    vec2 cell = vec2(0.92, 0.46);
    float row = floor(q.y / cell.y);
    float off = mod(row, 2.0) * 0.5 + (lmH(vec2(row, 1.0)) - 0.5) * 0.12;
    vec2 g = vec2(q.x / cell.x + off, q.y / cell.y);
    vec2 id = floor(g), f = fract(g);
    float r = lmH(id + 0.5), r2 = lmH(id + 17.3);
    float aa = 1.0 - smoothstep(0.04, 0.2, px);
    alb *= 1.0 + (r - 0.5) * 0.16 * aa;
    alb *= mix(vec3(1.0), vec3(1.03, 1.0, 0.96), r2 * aa);
    roughnessFactor += (r2 - 0.5) * 0.12;
    float jw = 0.007;
    float j = max(wbCov(g.x + jw / cell.x, 0.0, 2.0 * jw / cell.x, fw.x / cell.x), wbCov(g.y + jw / cell.y, 0.0, 2.0 * jw / cell.y, fw.y / cell.y));
    vec2 e = min(f, 1.0 - f) * cell;
    float bev = (1.0 - smoothstep(0.004, 0.022, min(e.x, e.y))) * aa;
    vec2 sg = sign(f - 0.5);
    bump = (e.x < e.y ? vec2(sg.x, 0.0) : vec2(0.0, sg.y)) * bev * 0.45 + (vec2(r, r2) - 0.5) * 0.03 * aa;
    alb = mix(alb, alb * 1.32 + 0.03, j * 0.85);
    lmOcc *= 1.0 - 0.25 * j;
  }
  if (wth > 0.0) {
    vec2 wq = vec2(q.x + 3.0, wp.y);
    float broad = wbFbm(wq * 0.35);
    float streak = lmN(vec2(wq.x * 3.1, wq.y * 0.22)) * 0.6 + lmN(vec2(wq.x * 9.0, wq.y * 0.5)) * 0.4;
    // soot gathers under each ledge and splash dirt at the foot
    float under = 0.0;
    under = max(under, exp(-max(7.5 - wp.y, 0.0) * 1.3) * step(wp.y, 7.5));
    under = max(under, exp(-max(9.5 - wp.y, 0.0) * 1.6) * step(wp.y, 9.5) * 0.8);
    under = max(under, exp(-max(4.45 - wp.y, 0.0) * 1.2) * step(wp.y, 4.45) * 0.6);
    float dirt = smoothstep(0.45, 0.85, streak) * (0.25 + under) * wallK;
    float foot = (1.0 - smoothstep(0.0, 0.9 + 0.5 * broad, wp.y)) * wallK;
    float k = wth * (dirt * 0.32 + foot * 0.28 + (broad - 0.5) * 0.22);
    alb *= mix(vec3(1.0), vec3(0.62, 0.6, 0.56), clamp(k * 1.6, 0.0, 0.8)) * (1.0 + max(-k, 0.0));
    // upward faces collect grime
    alb *= 1.0 - 0.18 * wth * smoothstep(0.6, 0.95, lmWorldN.y) * broad;
  }
  diffuseColor.rgb = alb;
  // fallback wash when no bake is present
  emit = alb * WB_WARM * lmU0.z * (0.35 + 0.65 * exp(-max(wp.y, 0.0) / 5.0)) * (1.0 - lmBakeOn);
} else if (role == 3) {
  // veined marble
  vec2 q = vLmUv * vec2(1.6, 0.35);
  float n = wbFbm(q * 1.5);
  float v1 = abs(sin((q.x * 5.0 + n * 7.0)));
  float vein = smoothstep(0.12, 0.0, v1) * 0.6 + smoothstep(0.55, 0.8, wbFbm(q * vec2(4.0, 1.0) + n * 2.0)) * 0.5;
  diffuseColor.rgb = mix(alb, alb * vec3(0.42, 0.45, 0.46), clamp(vein, 0.0, 1.0));
  emit = diffuseColor.rgb * WB_WARM * 0.25 * (1.0 - lmBakeOn);
} else if (role == 4) {
  // Window with a room behind. uv from the lower-left corner; lmU0.yzw = w, h, sill.
  // lmU1 = panes across, glazing bars up, flat (drawn frame and reveal), share of blinds.
  vec2 size = lmU0.yz, q = vLmUv;
  float seed = vLmInfo.z * 37.0;
  float flatK = lmU1.z;
  float frameM = 0.0, revM = 0.0;
  if (flatK > 0.0) {
    float dep = 0.22;
    vec2 qq = q + rd.xy / rd.z * dep;
    float inside = wbIn(qq.x, 0.0, size.x, fw.x) * wbIn(qq.y, 0.0, size.y, fw.y);
    revM = 1.0 - inside;
    q = clamp(qq, vec2(0.0), size);
    vec2 pc = size / lmU1.xy;
    float bw = 0.035;
    float mx = wbCov(q.x / pc.x + bw / pc.x, 0.0, 2.0 * bw / pc.x, fw.x / pc.x);
    float my = wbCov(q.y / pc.y + bw * 0.7 / pc.y, 0.0, 1.4 * bw / pc.y, fw.y / pc.y);
    float outer = 1.0 - wbIn(q.x, 0.07, size.x - 0.07, fw.x) * wbIn(q.y, 0.07, size.y - 0.07, fw.y);
    frameM = max(max(mx, my), outer);
  }
  vec2 pid = floor(q / (size / lmU1.xy));
  vec2 wob = (vec2(lmH(pid + seed), lmH(pid + seed + 4.0)) - 0.5) * 0.07;
  vec3 lamp;
  vec3 room = wbRoom(q, size, rd, seed, lmU0.w, 0.0, lamp);
  // blinds and sheers just behind the glass
  float br = lmH(vec2(seed, 8.0));
  float drop = step(br, lmU1.w) * (0.25 + 0.6 * lmH(vec2(seed, 2.0)));
  float blind = wbIn(q.y, size.y * (1.0 - drop), size.y + 1.0, fw.y) * step(0.01, drop);
  float slat = 0.82 + 0.18 * wbCov(q.y / 0.06, 0.0, 0.7, fw.y / 0.06);
  float sheer = step(0.75, lmH(vec2(seed, 5.0))) * (1.0 - wbIn(q.x, size.x * 0.18, size.x * 0.82, 0.05));
  float fold = 0.8 + 0.2 * sin(q.x * 40.0);
  vec3 cover = mix(vec3(0.7, 0.68, 0.62) * slat, vec3(0.6, 0.55, 0.47) * fold, sheer * (1.0 - blind));
  float cov = max(blind, sheer * 0.85);
  room = mix(room, cover, cov);
  lamp *= 1.0 - cov;
  float lit = vLmInfo.y;
  vec3 tint = mix(WB_WARM, vec3(1.0, 0.82, 0.62), lmH(vec2(seed, 11.0)));
  float trans = 1.0 - 0.75 * fres;
  // dark, reflective glazing; blinds read through it
  float refl = mix(0.55, 0.95, fres) * (1.0 - 0.6 * cov);
  diffuseColor.rgb = mix(alb * 0.8, cover * 0.32, cov * 0.8);
  roughnessFactor = 0.06 + 0.03 * lmH(pid + seed) + 0.15 * cov;
  metalnessFactor = refl;
  bump = wob;
  vec3 day = room * 0.07 * (1.0 - uLmNight) * trans;
  emit = (room * tint * 1.1 + lamp * 0.6) * lit * trans;
  totalEmissiveRadiance = day;
  if (flatK > 0.0) {
    vec3 fc = vec3(0.72, 0.71, 0.68);
    vec3 rc = vec3(0.36, 0.35, 0.33) * (q.y > size.y - 0.01 ? 0.6 : 1.0);
    float solid = max(frameM, revM);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(fc, rc, revM), solid);
    roughnessFactor = mix(roughnessFactor, 0.6, solid);
    metalnessFactor *= 1.0 - solid;
    emit = mix(emit, fc * tint * 0.12 * lit, solid);
    totalEmissiveRadiance *= 1.0 - solid;
    lmOcc *= 1.0 - 0.4 * revM;
    bump *= 1.0 - solid;
  }
  lmBakeLight *= 0.15;
} else if (role == 5) {
  // Modelled interior. lmU0.y day light, lmU0.z night light, lmU0.w pattern (1 boards, 2 goods, 3 tiles).
  int pat = int(lmU0.w + 0.5);
  vec2 q = vLmUv;
  if (pat == 1) {
    float b = floor(q.y / 0.16);
    alb *= 0.8 + 0.35 * lmH(vec2(b, floor(q.x / 1.8 + lmH(vec2(b, 1.0)))));
  } else if (pat == 2) {
    vec2 g = q / vec2(0.16, 0.42), id = floor(g), f = fract(g);
    float r = lmH(id), r2 = lmH(id + 3.3);
    vec3 gc = mix(mix(vec3(0.6, 0.12, 0.08), vec3(0.1, 0.3, 0.45), step(0.4, r)), vec3(0.75, 0.6, 0.3), step(0.7, r));
    gc = mix(gc, vec3(0.45, 0.4, 0.34), 0.45 + 0.3 * step(0.6, r2));
    float item = step(f.y, 0.45 + 0.4 * r2) * step(0.1, f.x);
    alb = mix(vec3(0.25, 0.2, 0.16), gc, item);
    alb = mix(alb, vec3(0.5, 0.42, 0.33), step(f.y, 0.08));
    alb = mix(alb, vec3(0.4, 0.32, 0.27), smoothstep(0.03, 0.12, px));
  } else if (pat == 4) {
    // framed print
    vec2 f = q / vec2(1.24, 0.84);
    float mat = step(0.1, f.x) * step(f.x, 0.9) * step(0.12, f.y) * step(f.y, 0.88);
    vec3 art = mix(vec3(0.18, 0.26, 0.3), vec3(0.6, 0.48, 0.32), smoothstep(0.35, 0.6, wbFbm(f * vec2(2.0, 3.0) + wp.xz)));
    alb = mix(vec3(0.6, 0.58, 0.52), art, mat);
  } else if (pat == 3) {
    vec2 g = q / 0.6;
    alb *= 0.9 + 0.15 * lmH(floor(g));
    alb *= 1.0 - 0.3 * max(wbCov(g.x, 0.0, 0.02, fw.x / 0.6), wbCov(g.y, 0.0, 0.02, fw.y / 0.6));
  }
  diffuseColor.rgb = alb;
  float ao = mix(vLmColor.a, 0.8, lmBakeOn);
  // soft directional fill so furniture keeps its form
  float form = 0.55 + 0.4 * lmWorldN.y + 0.35 * dot(lmWorldN, normalize(vec3(0.6, 0.2, 0.7)));
  form *= mix(0.65, 1.2, smoothstep(0.2, 3.2, wp.y));
  // pools of light along the room
  float pool = 0.65 + 0.6 * pow(0.5 + 0.5 * cos((wp.x * 0.45 + wp.z * 0.89) * 1.4), 2.0);
  // vLmInfo.z: share of daylight lost with depth into the room
  vec3 dayL = vec3(0.95, 0.95, 0.95) * lmU0.y * (1.0 - vLmInfo.z) * (0.35 + 0.65 * ao) * form * (1.0 - uLmNight);
  vec3 nightL = WB_WARM * lmU0.z * vLmInfo.y * (0.4 + 0.6 * ao) * form * pool;
#ifdef SR_LIT
  srIndoorMix = 0.95;
  srLocalIrradiance = dayL + nightL * nk * 3.14159;
  srWetMask = 0.0;
#else
  totalEmissiveRadiance = alb * dayL * 0.3;
  emit = alb * nightL;
#endif
} else if (role == 6) {
  // louvres. lmU0.y pitch.
  float g = vLmUv.y / lmU0.y, w = fw.y / lmU0.y;
  float gap = wbCov(g, 0.0, 0.3, w);
  float aa = 1.0 - smoothstep(0.2, 0.6, w);
  diffuseColor.rgb = alb * (1.0 - 0.6 * gap);
  bump = vec2(0.0, 0.5 * aa);
  lmOcc *= 1.0 - 0.5 * gap;
  emit = alb * WB_WARM * lmU0.z * (1.0 - lmBakeOn);
} else if (role == 7) {
  // lamp. lmU0.y day share.
  totalEmissiveRadiance = t3.rgb * vLmInfo.y * lmU0.y * (1.0 - uLmNight);
  emit = t3.rgb * vLmInfo.y;
} else if (role == 8) {
  // Opaque stand-in for the glass annexe. uv in metres, v = height. lmU0.y pane width.
  vec2 cell = vec2(lmU0.y, 3.4);
  vec2 g = vec2(vLmUv.x, vLmUv.y - 0.3) / cell;
  vec2 id = floor(g);
  float upper = step(4.9, vLmUv.y);
  vec3 lamp;
  vec3 room = wbRoom(vec2(vLmUv.x, vLmUv.y - 0.3), vec2(7.0, 4.4), rd, 3.0, 0.0, 1.0, lamp);
  float band = wbIn(vLmUv.y, 4.6, 5.0, fw.y);
  float trans = (1.0 - 0.7 * fres) * (1.0 - band) * (1.0 - upper * 0.6);
  diffuseColor.rgb = alb + room * 0.05 * trans;
  roughnessFactor = 0.08; metalnessFactor = mix(0.6, 0.95, fres);
  bump = (vec2(lmH(id), lmH(id + 2.0)) - 0.5) * 0.03;
  float seam = max(wbCov(g.x, 0.0, 0.03, fw.x / cell.x), wbCov(g.y + 0.3, 0.0, 0.012, fw.y / cell.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5), seam * 0.6);
  emit = (room * mix(WB_WARM, vec3(1.0, 0.85, 0.7), 0.5) * 0.9 + lamp * 0.5) * trans * (1.0 - upper);
  totalEmissiveRadiance = room * 0.04 * trans * (1.0 - uLmNight);
  lmBakeLight *= 0.2;
} else if (role == 9) {
  // distant facade: bands of windows. lmU0.y pitch, lmU0.z kind.
  float x = wbCov(vLmUv.x / lmU0.y, 0.2, 0.75, fw.x / lmU0.y);
  float y = lmU0.z > 0.5
    ? max(max(wbIn(vLmUv.y, 2.4, 3.25, fw.y), wbIn(vLmUv.y, 5.8, 6.75, fw.y)), wbIn(vLmUv.y, 8.9, 9.85, fw.y))
    : max(wbIn(vLmUv.y, 1.5, 3.2, fw.y), wbIn(vLmUv.y, 5.3, 6.95, fw.y));
  float m = x * y;
  diffuseColor.rgb = mix(alb, vec3(0.08, 0.09, 0.1), m);
  roughnessFactor = mix(roughnessFactor, 0.2, m);
  emit = alb * WB_WARM * 0.12 * (1.0 - m) + WB_WARM * 0.4 * m * step(0.4, lmH(vec2(floor(vLmUv.x / lmU0.y), floor(vLmUv.y / 3.0))));
} else if (role == 10) {
  // Singapore flag. uv 0..1 scaled in lmU0.zw.
  vec2 q = vLmUv / lmU0.zw;
  vec3 c = q.y > 0.5 ? vec3(0.5, 0.06, 0.07) : vec3(0.7);
  vec2 m = (q - vec2(0.2, 0.75)) * vec2(1.5, 1.0);
  float moon = step(length(m), 0.16) * step(0.15, length(m - vec2(0.06, 0.0)));
  diffuseColor.rgb = mix(c, vec3(0.8), moon);
  emit = diffuseColor.rgb * 0.15;
}
if (role != 4 && role != 5 && role != 7 && role != 8) totalEmissiveRadiance = vec3(0.0);
totalEmissiveRadiance += emit * nk;
normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
#ifndef SR_LIT
lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
#endif
`;

const GLASS = /* glsl */`
// lmU0.xy pane size, lmU0.z seams, lmU0.w reflection boost. Only the outer face is drawn.
if (!gl_FrontFacing) discard;
vec3 Vv = normalize(vViewPosition);
float ndv = abs(dot(Vv, lmN0));
float fres = pow(1.0 - ndv, 4.0);
vec2 cell = max(lmU0.xy, vec2(0.3));
vec2 g = vLmUv / cell, id = floor(g);
vec2 fw = max(fwidth(g), vec2(1e-4));
float seam = lmU0.z * max(wbCov(g.x, 0.0, 0.015 / cell.x, fw.x), wbCov(g.y, 0.0, 0.015 / cell.y, fw.y));
vec2 wob = (vec2(lmH(id), lmH(id + 5.0)) - 0.5) * 0.04 + (vec2(lmN(vLmUv * 0.6), lmN(vLmUv * 0.6 + 7.0)) - 0.5) * 0.02;
normal = normalize(normal + lmTg * wob.x + lmBt * wob.y);
float a = t6.w * mix(1.0, 0.4, uLmNight);
diffuseColor.rgb = mix(vLmColor.rgb, vec3(0.25, 0.28, 0.28), seam * 0.6);
diffuseColor.a = clamp(a + fres * 0.5 + seam * 0.35, 0.0, 0.95);
roughnessFactor = 0.05 + 0.03 * lmN(vLmUv * 2.0);
totalEmissiveRadiance = vec3(0.0);
`;
// Alpha blending would fade reflections with the tint; undo that.
const GLASS_LIT = /* glsl */`
float k = lmU0.w * mix(1.0, 0.5, uLmNight) / max(diffuseColor.a, 0.08);
reflectedLight.indirectSpecular *= k;
reflectedLight.directSpecular *= min(k, 3.0);
`;

const uber = extendUber({ id: 'waterboat', pars: PARS, code: CODE });
const glassUber = extendUber({ id: 'waterboat-glass', pass: 'glass', pars: PARS, code: GLASS, lit: GLASS_LIT });

const S = (role: number, p: number[], spec: SurfaceSpec): Surface =>
  surface({ variation: 0, grime: 0, roughness: 0.7, ...spec, params: [role, ...p], uber });

const STONE = 0xa39d91, TRIM = 0xaba598;
const stone = (color: number, o: SurfaceSpec = {}) => S(1, [0.8, 0.12], { color, roughness: 0.78, scan: 'shanghai-plaster', scanStrength: 0.8, scanMacro: 0.6, ...o });
const trim = (color: number, o: SurfaceSpec = {}) => S(2, [0.6, 0.12], { color, roughness: 0.72, scan: 'cast-stone', scanStrength: 0.7, scanMacro: 0.5, ...o });
const paint = (color: number, o: SurfaceSpec = {}) => S(0, [0.25, 0.1], { color, roughness: 0.45, scan: 'metal-painted', scanStrength: 0.5, scanMacro: 0.3, ...o });
const inside = (color: number, pat = 0, o: SurfaceSpec = {}, k = 1) => S(5, [0.9 * k, 0.8 * k, pat], { color, roughness: 0.6, wet: 0, bake: { density: 0.5, ao: 0.5, light: 0.6 }, ...o });
const lamp = (color: number, i: number, day = 0, spill = 0) => S(7, [day], { color: 0xd8d2c4, roughness: 0.3, glow: { mode: 'emit', color, intensity: i }, bake: { density: 0.2, emit: { color, intensity: spill } } });
const glass = (color: number, opacity: number, cell: [number, number], seam: number, boost: number, metal = 0) =>
  surface({ color, opacity, roughness: 0.05, metalness: metal, variation: 0, grime: 0, params: [cell[0], cell[1], seam, boost], uber: glassUber });

export const M = {
  stone: stone(STONE),
  stoneIn: stone(0x9d9a92, { wet: 0.2 }),
  trim: trim(TRIM),
  soffit: trim(0xa8a59c, { wet: 0, scan: 'render' }),
  dark: trim(0x5d5c5a),
  plinth: trim(0x6f6e6b, { scan: 'granite' }),
  deck: S(0, [0.5, 0.05], { color: 0x85827b, roughness: 0.9, scan: 'concrete', bake: { density: 0.4 } }),
  pave: S(0, [0.3, 0.05], { color: 0x8f8b84, roughness: 0.8, scan: 'paving' }),
  boards: S(0, [0.4, 0.1], { color: 0x7a5c44, roughness: 0.7, scan: 'timber', bake: { density: 0.6 } }),
  marble: S(3, [], { color: 0xd8cfb8, roughness: 0.25, wet: 0.2 }),
  frame: paint(0xdedcd5),
  rail: paint(0xe2e1dc, { bake: { density: 0.3, opacity: 0.6 } }),
  pipe: paint(0xd4d2cc, { bake: { density: 0.4 } }),
  steel: S(0, [0, 0.05], { color: 0xa9adb0, roughness: 0.35, metalness: 0.9, scan: 'metal-brushed', bake: { density: 0.3 } }),
  mesh: S(6, [0.05, 0.05], { color: 0x7c8082, roughness: 0.45, metalness: 0.6, bake: { density: 0.3, opacity: 0.5 } }),
  iron: paint(0x2c2e30, { metalness: 0.4, bake: { density: 0.3 } }),
  fitting: paint(0x8d8b86, { bake: { density: 0.4 } }),
  brass: S(0, [0, 0.1], { color: 0xa88448, roughness: 0.35, metalness: 1, bake: { density: 0.3 } }),
  bronze: S(0, [0, 0.1], { color: 0x4a3c2c, roughness: 0.45, metalness: 0.8 }),
  plaque: S(0, [0, 0.1], { color: 0x24503f, roughness: 0.4 }),
  vent: S(0, [0, 0], { color: 0x2a2927, roughness: 0.9, bake: { density: 0.3 } }),
  louvre: S(6, [0.07, 0.1], { color: 0xdcdad4, roughness: 0.5 }),
  louvreGrey: S(6, [0.08, 0.05], { color: 0x8e9192, roughness: 0.5, metalness: 0.4 }),
  plant: paint(0xb9bbba, { bake: { density: 0.5 } }),
  cushion: S(0, [0, 0.15], { color: 0x3d4a5c, roughness: 0.9, scan: 'fabric' }),
  timber: S(0, [0.3, 0.1], { color: 0x6e4e36, roughness: 0.6, scan: 'timber' }),
  pot: S(0, [0.4, 0.1], { color: 0x4f4a45, roughness: 0.8, scan: 'concrete' }),
  bulb: lamp(0xffc07a, 3.0),
  down: lamp(0xffc88a, 2.5, 0.12),
  pendant: lamp(0xffb868, 3.0, 0.08),
  // interiors
  inWall: inside(0x9a8a72),
  inWarm: inside(0xb49a70, 0, {}, 0.7),
  inCeil: inside(0xbdb6aa),
  inFloor: inside(0x6b4a32, 1, { roughness: 0.35 }),
  inTile: inside(0x8a847a, 3, { roughness: 0.3 }),
  inWood: inside(0x5a3a24),
  inCloth: inside(0xd9d4c8, 0, { roughness: 0.9 }),
  inSeat: inside(0x6e2f2a, 0, { roughness: 0.9 }),
  inGoods: inside(0x806050, 2),
  inArt: inside(0x806050, 4),
  inGold: inside(0xc49a3c, 0, {}, 0.8),
  inDark: inside(0x2a2826),
  inBlind: inside(0xa9b0a6, 0, { roughness: 0.9 }, 0.9),
  // glass
  clear: glass(0x0a0e10, 0.25, [0.6, 1.6], 0, 0.9),
  annexe: glass(0x0e1a1e, 0.42, [1.6, 2.4], 0.8, 1.3),
  balustrade: glass(0x24383c, 0.25, [1.6, 9], 0.8, 1.0),
  annexeFar: S(8, [1.6], { color: 0x3a4c52, roughness: 0.1, bake: { density: 0.4, emit: { color: 0xffc890, intensity: 0.4 } } }),
  farBody: S(9, [3.2, 0], { color: STONE }),
  farTower: S(9, [3.4, 1], { color: STONE }),
  flagSG: S(10, [0, 1.8, 1.2], { color: 0xffffff, roughness: 0.9, bake: { density: 0.3 } }),
};

/** Interior-mapped window of a given size. */
export function pane(w: number, h: number, sill: number, cols: number, rows: number, flat: boolean, blinds = 0.45): Surface {
  const r = (v: number) => Math.round(v * 20) / 20;
  return S(4, [r(w), r(h), r(sill), cols, rows, flat ? 1 : 0, blinds], {
    color: 0x3c464c, roughness: 0.08, bake: { density: 0.3, emit: { color: 0xffb870, intensity: 0.5 } },
  });
}
