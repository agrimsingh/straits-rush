// Surfaces for the added parts, spliced into the mandarin-e shader after its own kinds.
import { SIGNS, SIGN_H, SIGN_W } from './signs';

const g = (n: number) => n.toFixed(6);
const regions = SIGNS.map(({ r: [x, y, w, h] }) => `vec4(${g(x / SIGN_W)}, ${g(1 - (y + h) / SIGN_H)}, ${g(w / SIGN_W)}, ${g(h / SIGN_H)})`).join(', ');

export const H_PARS = /* glsl */ `
uniform sampler2D hSigns;
uniform vec4 hDay;   // albedo gain, shade fill, lettering gain, glass gain
uniform vec4 hNight; // glow gain, lamp gain, sign gain, pool gain
uniform vec4 hLink;  // curtain wall body, reflectance, roof gain, share of lit office runs
uniform vec4 hLink2; // stone gain, foliage gain, mullion contrast, annex glass gain
const vec4 H_REG[${SIGNS.length}] = vec4[${SIGNS.length}](${regions});
vec3 hSign(int i, vec2 uv, vec2 dx, vec2 dy) {
  vec4 r = H_REG[i];
  dx *= r.zw; dy *= r.zw;
  vec2 k = vec2(${g(SIGN_W)}, ${g(SIGN_H)});
  float m = max(length(dx * k), length(dy * k)) / 12.0;
  if (m > 1.0) { dx /= m; dy /= m; }
  return textureGrad(hSigns, r.xy + clamp(uv, 0.01, 0.99) * r.zw, dx, dy).rgb;
}
const vec3 H_WARM = vec3(1.12, 0.84, 0.52);
const vec3 H_GOLD = vec3(1.08, 0.88, 0.66);
const vec3 H_OFFICE = vec3(0.9, 0.94, 1.0);
// Office light after dark: broken cool-white runs along every floor, as in the 2026 photos. x in metres, fl floor index.
float hRuns(float x, float fl, float seed, float share) {
  float on = step(mH(vec2(fl, seed + 11.0)), 0.9);
  float o = mH(vec2(fl, seed + 3.0)) * 20.0;
  float r = floor((x + o) / 12.0);
  vec3 h = mH3(vec2(r, fl * 7.0 + seed));
  return on * step(h.x, share * 1.11) * (0.55 + 0.5 * h.y);
}
`;

export const H_MAIN = /* glsl */ `
  if (kind >= 20) {
    vec3 base = vMC.rgb * hDay.x;
    float ao = vMC.a;
    vec3 amb = glowC * glow * up * ao * hNight.x;
    float lampK = night * hNight.y;
    float shadeK = 1.0 - smoothstep(0.0, 0.35, lt.z);
    mo.alb = base; mo.rough = 0.8; mo.ao = ao; mo.sun = 1.0; mo.lift = hDay.y; mo.glass = 0.0; mo.gvis = 1.0; mo.tilt = vec2(0.0);
    mo.emit = base * amb;
    if (kind == 20) {
      // render, stone and painted metal
      mo.alb *= wear;
      mo.emit = base * amb * vMK.y + base * H_GOLD * vMK.z * lampK;
      if (vMK.w > 0.0) mo.rough = vMK.w;
    } else if (kind == 21) {
      // horizontal louvres
      float p = max(vMK.z, 0.1), q = uv.y / p, w = px.y / p;
      float gap = mInt(q, 0.0, 0.38, w);
      float post = mInt(uv.x / 3.0, 0.0, 0.05, px.x / 3.0);
      mo.alb = base * wear * (1.0 - 0.62 * gap) * (1.0 + 0.1 * post);
      mo.sun = 1.0 - 0.7 * gap; mo.ao *= 1.0 - 0.3 * gap; mo.rough = 0.55;
      mo.emit = base * amb * vMK.y * (1.0 - 0.5 * gap) + H_WARM * vMK.w * gap * lampK;
    } else if (kind == 22) {
      // glazing of pavilions and lobbies: y bay, z height, w light
      float bw = max(vMK.y, 0.5), H = max(vMK.z, 0.5);
      float gx2 = uv.x / bw, id = floor(gx2), v = clamp(uv.y / H, 0.0, 1.0);
      float bar = max(mInt(gx2 + 0.03, 0.0, 0.06, px.x / bw), max(mBox(uv.y, -1.0, 0.12, px.y * 0.5), mBox(uv.y, H - 0.15, H + 1.0, px.y * 0.5)));
      vec3 r = mH3(vec2(floor(gx2 / 2.0), floor(vMW.x / 30.0) + floor(vMW.z / 30.0) * 7.0));
      vec3 room = mRoom(vec2(mod(uv.x, bw * 2.0), clamp(uv.y, 0.0, H)), rd, vec3(bw * 2.0, H + 0.3, 7.0), r.x, fw);
      float det = 1.0 - smoothstep(0.3, 1.0, fw);
      room = mix(vec3(0.55 + 0.4 * v), room, det);
      vec3 inside = base * room;
      mo.alb = mix(inside * 0.16, vec3(0.05, 0.05, 0.05), bar);
      mo.glass = (1.0 - bar) * 0.75; mo.f0 = vec3(0.07, 0.085, 0.1) * hDay.w; mo.gvis = 0.6; mo.sun = 0.5; mo.lift = 0.0;
      float on = 0.55 + 0.6 * r.y;
      mo.emit = inside * (1.0 - bar) * on * vMK.w * (lampK + 0.05 * (1.0 - mOn));
    } else if (kind == 23) {
      // pool water; uv in metres across a basin of size yz
      vec2 e2 = min(uv, vMK.yz - uv);
      float edge = min(e2.x, e2.y);
      vec4 rip = mNz(wp / 4.0, gx / 4.0, gy / 4.0);
      float deep = smoothstep(0.0, 2.5, edge);
      vec3 wc = mix(base * 1.7 + vec3(0.01, 0.03, 0.04), base, deep) * (0.85 + 0.3 * rip.a);
      float lane = mInt(uv.y / 2.2, 0.45, 0.55, px.y / 2.2) * step(1.5, e2.x) * step(1.0, e2.y);
      mo.alb = wc * (1.0 - 0.25 * lane);
      mo.glass = 0.6; mo.f0 = vec3(0.04, 0.05, 0.06); mo.gvis = 0.7; mo.tilt = (rip.ba - 0.5) * 0.12; mo.lift = 0.1;
      float lamps = 0.55 + 0.45 * exp(-e2.y / 3.0) * (0.6 + 0.4 * cos(uv.x * 1.6));
      mo.emit = vec3(0.12, 0.62, 1.0) * lamps * (0.8 + 0.4 * rip.a) * hNight.w * night;
    } else if (kind == 24) {
      // lettering on a wall of colour base. y region, z style, w light
      int ri = int(vMK.y + 0.5);
      vec3 s = hSign(ri, uv, dx, dy);
      float gl = clamp(s.r * hDay.z, 0.0, 1.0);
      int st = int(vMK.z + 0.5);
      vec3 ink = st == 2 ? vec3(0.85) : st == 3 ? vec3(0.2, 0.03, 0.03) : vec3(0.045, 0.04, 0.038);
      vec3 wall = base * wear * (1.0 - 0.45 * s.b);
      mo.alb = mix(wall, ink, gl);
      mo.rough = mix(0.8, 0.45, gl);
      vec3 lc = st == 3 ? vec3(1.3, 0.35, 0.3) : vec3(1.0, 0.97, 0.92);
      vec3 we = base * amb;
      mo.emit = mix(we, lc * vMK.w * hNight.z * night, gl) + lc * s.g * 0.04 * vMK.w * night * (1.0 - gl);
    } else if (kind == 25) {
      // stone base with segmental arches. y bay, z height
      float bw = vMK.y, H = vMK.z, q = uv.x / bw, id = floor(q), cx = (fract(q) - 0.5) * bw;
      float hw = bw * 0.36, spring = H * 0.52, rise = H * 0.14;
      float R = (hw * hw + rise * rise) / (2.0 * rise), cy = spring + rise - R;
      float sd = max(abs(cx) - hw, length(vec2(cx, uv.y - cy)) - R);
      float aa = max(fw * 0.6, 0.02);
      float open = 1.0 - smoothstep(-aa, aa, sd);
      open = mix(open, 0.72 * 0.62 * step(uv.y, spring + rise), smoothstep(1.5, 4.0, fw));
      float ring = (1.0 - smoothstep(0.3, 0.3 + aa * 2.0, sd)) * step(0.0, sd);
      float course = max(mInt(uv.y / 1.1, 0.0, 0.05, px.y / 1.1), mInt((uv.x + floor(uv.y / 1.1) * 1.2) / 2.4, 0.0, 0.025, px.x / 2.4));
      float tone = 0.94 + 0.12 * mH(floor(vec2(uv.x / 2.4, uv.y / 1.1)));
      tone = mix(tone, 1.0, smoothstep(0.4, 1.2, fw));
      vec3 stone = base * wear * tone * (1.0 - 0.25 * course) * (1.0 + 0.12 * ring);
      float corn = mBox(uv.y, H - 0.9, H - 0.6, aa);
      stone *= 1.0 - 0.35 * corn;
      // reveal shadow inside the opening
      float rev = smoothstep(-0.9, 0.0, sd);
      float mull = mInt(uv.x / 1.6, 0.0, 0.07, px.x / 1.6);
      float lit = step(0.35, mH(vec2(id, 7.0))) * (0.5 + 0.5 * mH(vec2(id, 3.0)));
      vec3 inner = vec3(0.03, 0.032, 0.035) + vec3(0.04) * mull;
      mo.alb = mix(stone, inner, open);
      mo.ao *= 1.0 - 0.3 * open; mo.sun = 1.0 - 0.6 * open;
      mo.glass = open * 0.4; mo.f0 = vec3(0.06); mo.gvis = 0.5;
      float wash = 0.12 + 0.3 * exp(-uv.y / 3.0);
      mo.emit = mix(base * H_GOLD * wash * lampK, H_WARM * lit * (0.35 + 0.5 * uv.y / H) * (1.0 - 0.6 * rev) * (1.0 - mull) * vMK.w * lampK, open);
    } else if (kind == 26) {
      // foliage
      vec4 l = mNz(wp / 3.5, gx / 3.5, gy / 3.5);
      vec4 l2 = mNz(wp / 13.0, gx / 13.0, gy / 13.0);
      mo.alb = base * hLink2.y * (0.55 + 0.95 * l.a) * mix(vec3(0.85, 0.97, 1.0), vec3(1.2, 1.08, 0.78), l2.b);
      mo.rough = 0.9; mo.lift = hDay.y * 0.6;
      mo.emit = base * amb * 0.8 + base * H_WARM * vMK.y * (0.4 + 1.2 * l.a) * lampK;
    } else if (kind == 27) {
      // paving with pools of lamplight. y lamp light, z tile size
      float ts = max(vMK.z, 0.3);
      vec2 tq = uv / vec2(ts * 1.5, ts);
      float j = max(mInt(tq.x, 0.0, 0.04, px.x / (ts * 1.5)), mInt(tq.y, 0.0, 0.05, px.y / ts));
      float tv = mix(0.92 + 0.16 * mH(floor(tq)), 1.0, smoothstep(0.2, 0.8, fw));
      mo.alb = base * wear * tv * (1.0 - 0.2 * j);
      vec2 lq = (fract(uv / 7.0) - 0.5) * 7.0;
      float pool = mix(exp(-dot(lq, lq) / 5.0), 0.3, smoothstep(1.0, 3.0, fw));
      mo.emit = base * amb + base * H_WARM * vMK.y * (0.25 + pool) * lampK;
    } else if (kind == 28) {
      // ribbed roof. y pitch, z glow through glazing, w glass share
      float p = max(vMK.y, 0.2), q = uv.x / p;
      float rib = mInt(q, 0.0, 0.16, px.x / p);
      float cross2 = mInt(uv.y / (p * 1.6), 0.0, 0.06, px.y / (p * 1.6)) * vMK.w;
      float pv = mix(0.85 + 0.3 * mH(vec2(floor(q), floor(uv.y / (p * 1.6)))), 1.0, smoothstep(0.3, 1.0, px.x / p));
      float fr = max(rib, cross2);
      vec3 pane = base * pv * wear;
      mo.alb = mix(pane, mix(base * 1.35, vec3(0.55), vMK.w), fr);
      mo.rough = 0.45;
      mo.glass = (1.0 - fr) * vMK.w; mo.f0 = vec3(0.1, 0.12, 0.14) * hDay.w; mo.gvis = 0.9;
      mo.sun = mix(1.0, 0.7, vMK.w);
      mo.emit = base * amb + H_GOLD * vMK.z * (1.0 - fr) * (0.6 + 0.6 * mH(vec2(floor(q / 3.0), 1.0))) * lampK;
    } else if (kind == 29) {
      // Blue curtain wall. uv in metres from the foot of the glazing; y floor height, z seed, w share of lit runs
      float fh = vMK.y, mw = 1.5;
      vec2 g = vec2(uv.x / mw, uv.y / fh), w = px / vec2(mw, fh);
      float fl = floor(g.y);
      float det = 1.0 - smoothstep(0.25, 0.9, w.x), detY = 1.0 - smoothstep(0.3, 0.8, w.y);
      float span = mInt(g.y, 0.0, 0.27, w.y);
      float tr = mInt(g.y, 0.25, 0.31 + 0.07 * away, w.y);
      float mull = mInt(g.x, 0.0, 0.09, w.x);
      float post = mInt(uv.x / 9.0, 0.0, 0.035 + 0.04 * away, px.x / 9.0);
      vec3 r = mH3(floor(g) + vMK.z * 17.0);
      vec3 r2 = mH3(vec2(floor(uv.x / 6.0), fl) + vMK.z * 5.0);
      // sky high up, trees and roofs low down, with broad slanting reflections
      float hgt = smoothstep(4.0, 40.0, hag);
      vec4 big = mNz(vec2(uv.x / 90.0 + uv.y / 60.0, uv.y / 40.0) + vMK.z * 0.37, gx / 90.0, gy / 40.0);
      float refl = mix(0.7, 1.3, hgt) * (0.6 + 0.95 * big.r);
      float pane = mix(1.0, 0.86 + 0.28 * r.x, det) * mix(1.0, 0.92 + 0.16 * r2.y, detY);
      float blind = mix(0.08, step(0.93, r2.z) * mInt(g.y, 0.6, 1.0, w.y), detY);
      vec3 body = base * hLink.x * refl * pane;
      body = mix(body, body * vec3(0.6, 0.64, 0.72), span);
      body += vec3(0.03, 0.035, 0.04) * blind * hLink.x;
      float lines = max(max(mull, tr), post);
      vec3 lc = vec3(0.16, 0.21, 0.28) * hLink2.z;
      mo.alb = mix(body, lc, max(mull * 0.6, max(tr, post) * 0.8));
      mo.glass = (1.0 - lines * 0.6) * 0.9; mo.f0 = vec3(0.08, 0.12, 0.18) * hLink.y * refl * pane * (1.0 - 0.35 * span);
      mo.tilt = (r.yz - 0.5) * 0.025 * det;
      mo.gvis = 0.9; mo.sun = 0.45; mo.lift = 0.45 * hLink.x; mo.rough = 0.4;
      float lit = hRuns(uv.x, fl, vMK.z, vMK.w * hLink.w);
      lit = mix(lit, vMK.w * hLink.w * 0.8, smoothstep(0.35, 0.9, w.y));
      float vis = mInt(g.y, 0.33, 0.92, w.y);
      float inner = mix(0.75, 0.45 + 0.8 * fract(g.y) * (0.5 + 0.9 * r2.y), detY);
      mo.emit = H_OFFICE * lit * vis * inner * (1.0 - mull * 0.7) * mNight.x * mix(1.0, mFar.y, away) * night
        + vec3(0.07, 0.08, 0.095) * (0.6 + 0.8 * lines + 0.4 * hgt) * glow * 1.2 * hNight.x;
    } else if (kind == 31) {
      // canvas
      float seam = mInt(uv.x / 2.5, 0.0, 0.04, px.x / 2.5);
      mo.alb = base * (0.96 + 0.08 * n1.r) * (1.0 - 0.12 * seam);
      mo.rough = 0.9; mo.lift = hDay.y + 0.1;
      mo.emit = base * amb + base * H_WARM * vMK.y * (0.7 + 0.6 * n1.b) * lampK;
    } else if (kind == 32) {
      // soffit with downlights
      vec2 q = (fract(uv / 2.4) - 0.5) * 2.4;
      float dl = 1.0 - smoothstep(0.12, 0.12 + max(fw, 0.05), length(q));
      dl = mix(dl, 0.02, smoothstep(0.3, 1.0, fw));
      float halo = exp(-dot(q, q) / 0.6);
      mo.alb = base;
      mo.emit = (base * H_WARM * (0.35 + 0.5 * halo) + H_WARM * dl * 3.0) * vMK.y * (lampK + 0.08 * (1.0 - mOn));
    } else if (kind == 33) {
      // Pale glazed stair slot. y width, z floor height, w light
      float W = vMK.y, fh = vMK.z, u = uv.x / W;
      float g = uv.y / fh;
      float core = mBox(u, 0.36, 0.64, px.x / W * 0.5);
      float bar = max(mInt(g * 2.0, 0.0, 0.07, px.y / fh * 2.0), mInt(u * 4.0 + 0.03, 0.0, 0.06, px.x / W * 4.0));
      float edge = 1.0 - mBox(u, 0.05, 0.95, px.x / W * 0.5);
      vec3 pale = base * (0.85 + 0.3 * n1.g);
      mo.alb = mix(mix(pale, base * vec3(0.62, 0.6, 0.56), core), vec3(0.1, 0.12, 0.15), max(bar * 0.8, edge * 0.8));
      mo.glass = 0.5 * (1.0 - bar); mo.f0 = vec3(0.1, 0.13, 0.17) * hLink.y; mo.gvis = 0.8; mo.lift = 0.2; mo.sun = 0.6;
      float land = mix(0.8, 0.5 + 0.7 * fract(g), 1.0 - smoothstep(0.3, 0.8, px.y / fh));
      mo.emit = mix(vec3(0.5, 0.6, 0.8) * 0.35, H_OFFICE * land, core) * (1.0 - bar * 0.6) * vMK.w * lampK;
    } else if (kind == 34) {
      // Silver sun screen over glazing. y bay, z floor height, w share of lit runs
      float bw = vMK.y, fh = vMK.z;
      vec2 g = vec2(uv.x / bw, uv.y / fh), w = px / vec2(bw, fh);
      float band = mInt(g.y, 0.0, 0.56, w.y);
      float slat = mInt(uv.y / 0.55, 0.0, 0.25, px.y / 0.55);
      float post = mInt(g.x * 2.0 + 0.03, 0.0, 0.07, w.x * 2.0);
      float mull = mInt(uv.x / 1.5, 0.0, 0.08, px.x / 1.5);
      float shd = mInt(g.y, 0.84, 1.0, w.y);
      vec3 scr = base * wear * (1.0 - 0.3 * slat);
      vec3 gl = mix(vec3(0.05, 0.08, 0.11), vec3(0.3), mull * 0.6) * (1.0 - 0.4 * shd);
      float solid = max(band, post);
      mo.alb = mix(gl, mix(scr, base * 1.05, post), solid);
      mo.rough = 0.5; mo.ao *= mix(0.7, 1.0, solid); mo.sun = mix(0.5, 1.0, solid);
      mo.glass = (1.0 - solid) * 0.7; mo.f0 = vec3(0.08, 0.11, 0.14) * hLink.y; mo.gvis = 0.7;
      float lit = mix(hRuns(uv.x, floor(g.y), 5.0, vMK.w * hLink.w), vMK.w * hLink.w * 0.8, smoothstep(0.35, 0.9, w.y));
      mo.emit = mix(H_OFFICE * lit * (1.0 - mull * 0.6) * mNight.x * mix(1.0, mFar.y, away) * night, base * amb * 0.4, solid);
    } else if (kind == 35) {
      // Banded glazing of the annex: frosted panes over dark spandrels. y floor height, z seed, w share of lit runs
      float fh = vMK.y;
      vec2 g = vec2(uv.x / 3.0, uv.y / fh), w = px / vec2(3.0, fh);
      float vis = mInt(g.y, 0.36, 0.96, w.y);
      float bar = max(mInt(g.x, 0.0, 0.05, w.x), mInt(g.y, 0.64, 0.68, w.y));
      float det = 1.0 - smoothstep(0.3, 0.9, w.x);
      vec3 r = mH3(floor(g) + vMK.z * 9.0);
      vec3 pane = base * hLink2.w * mix(1.0, 0.85 + 0.3 * r.x, det);
      vec3 dark = vec3(0.035, 0.05, 0.08) * hLink.x;
      mo.alb = mix(mix(dark, pane, vis), vec3(0.08, 0.09, 0.1), bar * 0.8);
      mo.glass = 0.6 * (1.0 - bar); mo.f0 = vec3(0.08, 0.11, 0.15) * hLink.y; mo.gvis = 0.85; mo.lift = 0.3; mo.sun = 0.6;
      float lit = mix(hRuns(uv.x, floor(g.y), vMK.z, vMK.w * hLink.w), vMK.w * hLink.w * 0.8, smoothstep(0.35, 0.9, w.y));
      mo.emit = H_OFFICE * lit * vis * (1.0 - bar * 0.7) * mNight.x * mix(1.0, mFar.y, away) * night + base * amb * 0.5 * vis;
    } else if (kind == 36) {
      // Standing-seam metal roof. uv in metres; y seam pitch
      float p = max(vMK.y, 0.3);
      float seam = mInt(uv.x / p, 0.0, 0.12, px.x / p);
      float lap = mInt(uv.y / 9.0, 0.0, 0.02, px.y / 9.0);
      float pv = mix(0.93 + 0.14 * mH(vec2(floor(uv.x / (p * 4.0)), floor(uv.y / 9.0))), 1.0, smoothstep(1.0, 3.0, fw));
      mo.alb = base * hLink.z * pv * (0.9 + 0.2 * n1.r) * (1.0 - 0.22 * seam - 0.15 * lap);
      mo.rough = 0.5; mo.lift = 0.0;
      mo.emit = base * amb * 0.7;
    } else if (kind == 37) {
      // Stone cladding in courses. y glow, z lamp
      vec2 q = vec2(uv.x / 2.4 + mod(floor(uv.y / 1.2), 2.0) * 0.5, uv.y / 1.2);
      float j = max(mInt(q.x, 0.0, 0.02, px.x / 2.4), mInt(q.y, 0.0, 0.04, px.y / 1.2));
      float tv = mix(0.94 + 0.12 * mH(floor(q)), 1.0, smoothstep(0.4, 1.2, fw));
      mo.alb = base * hLink2.x * wear * tv * (1.0 - 0.18 * j);
      mo.emit = base * amb * vMK.y + base * H_GOLD * vMK.z * (0.5 + exp(-max(hag, 0.0) / 10.0)) * lampK;
    }
    mo.alb *= mix(1.0, 1.0 + hDay.y * 0.5, shadeK * (1.0 - mo.glass));
  }
`;
