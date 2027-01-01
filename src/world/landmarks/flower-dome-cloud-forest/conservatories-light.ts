// Night lighting of the conservatories over the remodelled structure: modelled uplight on every girder,
// clearer neutral glazing with a readable grid, and broad zones of light shared by planting, floor and gridshell.
import { CM_ATLAS, CM_LOW, CM_MTN, CM_RANGE, CM_TALL } from './conservatories-mat-atlas';

/** Size of a planting card [half width, half width at the top, height], holding the largest groups nearer true scale so the hall behind them shows. */
export function clCardSize(tall: boolean, x: number, y: number, hw: number, h: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, (hw - 4) / 3)), fd = x < 34;
  const k = 1 - (fd ? 0.15 : 0.3) * t * t * (3 - 2 * t);
  if (tall) return [hw * k, hw * k, h * k];
  // Low strips on the Cloud Forest floor stay low and taper upward.
  return fd || y >= 6 ? [hw, hw, h] : [hw, hw * k, h - hw * 3 * (1 - k)];
}

/** Light shared by every surface of the halls. */
export const CL_COMMON = /* glsl */`
bool clFd(vec3 P) { return P.x < 34.0; }
vec3 clBeam(float w) { return mix(vec3(0.98, 0.99, 1.0), vec3(1.0, 0.78, 0.48), clamp(w, 0.0, 1.0)); }
vec3 clLampC(float w) { return mix(vec3(1.0, 0.95, 0.88), vec3(1.0, 0.7, 0.42), clamp(w, 0.0, 1.0)); }
// Broad clusters of uplight on the hall floor. x: level, y: warmth.
vec2 clZone(vec2 p) {
  vec2 g = mat2(0.8, 0.6, -0.6, 0.8) * p / 11.0, c = floor(g);
  float k = 0.0, w = 0.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 id = c + vec2(float(i), float(j));
    float h1 = lmH(id + 11.3), h2 = lmH(id + 3.7), h3 = lmH(id + 8.1);
    // Mostly every other cell holds a cluster, so each stretch of the hall gets light and shade.
    float on = mod(id.x + id.y, 2.0) < 0.5 ? step(h1, 0.9) : step(0.8, h1);
    vec2 o = (id + 0.3 + 0.4 * vec2(h2, h3) - g) / (0.6 * (0.8 + 0.4 * h2));
    float v = exp(-dot(o, o) * 1.5) * on * (0.75 + 0.5 * h3);
    k += v; w += v * h2;
  }
  return vec2(min(k, 1.3), k > 1e-3 ? w / k : 0.5);
}
vec3 clRoll(vec3 c, float knee) { return c / (1.0 + max(cmLum(c) - 0.3, 0.0) / knee); }
`;

/** Replaces the night glazing colour and cover. */
export const CL_GLASS_CODE = /* glsl */`
    float bw2 = bw * 1.3;
    // Primary members and diagonal bracing over the pane grid.
    float major;
    if (cap) {
      vec2 tq = gu / vec2(5.0, 7.0);
      major = cmGrid(tq.x + tq.y, 1.0, bw2 / 4.0, max(px.x / 5.0, px.y / 7.0));
    } else {
      vec2 tq = gu / vec2(10.0, 10.5);
      float dpx = max(px.x, px.y) / 10.0 * 1.4;
      major = max(cmGrid(gu.x, 10.0, bw2 * 2.4, px.x), 0.6 * max(cmGrid(gu.x, 5.0, bw2 * 1.8, px.x), cmGrid(gu.y, 10.5, bw2 * 2.0, px.y)));
      major = max(major, 0.4 * max(cmGrid(tq.x + tq.y, 1.0, bw2 * 0.16, dpx), cmGrid(tq.x - tq.y, 1.0, bw2 * 0.16, dpx)));
    }
    vec2 zn = clZone(P.xz);
    float low2 = exp(-max(P.y, 0.0) / (cf ? 24.0 : 15.0));
    vec3 in2 = clLampC(0.55 * (0.5 + zn.y)) * low2 * mix(0.25 + 1.2 * cmPool(P), 0.15 + 1.3 * zn.x, 0.4);
    vec3 outC; float a;
    if (gl_FrontFacing) {
      float bar2 = max(max(cmGrid(gu.x, cellS.x, bw2, px.x), cmGrid(gu.y, cellS.y, bw2 * 1.15, px.y)), major);
      vec2 tl = (vec2(r1, r2) - 0.5) * 0.024 * aa + (fract(gg) - 0.5) * 0.012 * aa;
      vec3 nW = inverseTransformDirection(normalize(lmN0 + lmTg * tl.x + lmBt * tl.y), viewMatrix);
      vec3 R = reflect(V, nW);
      float fr = pow(1.0 - ndv, 3.0);
      vec3 refl = cmEnv(R) * 0.7 * (0.7 + 1.5 * fr) * 0.55;
      // The lit arches standing off the glass mirror in it as narrow bands.
      if (!cap) {
        float rx = clamp(-par.x, -3.0, 3.0) + tl.x * 3.0;
        float hit = gu.x + rx * 2.2;
        float dA = abs(mod(hit + 5.0, 10.0) - 5.0);
        float soft = 0.15 + px.x + abs(rx) * 0.12;
        float mir = 1.0 - smoothstep(0.5 - soft, 0.5 + soft, dA);
        float g = (exp(-max(P.y, 0.0) / 22.0) + 0.12) * (0.5 + 0.8 * lmH(vec2(floor(hit / 10.0 + 0.5) + cmBay, 1.0)));
        refl += clBeam(0.22) * g * 0.07 * mir * (0.5 + fr);
      }
      refl *= mix(vec3(0.9, 0.95, 1.0), vec3(0.5, 0.92, 1.0), 0.1) * (1.0 + (r3 - 0.5) * 0.28 * aa);
      refl = mix(refl, vec3(cmLum(refl)), 0.7);
      float cover = clamp(mix(0.1, 0.45, smoothstep(0.0, 0.7, fr)) * 0.7 + (r1 - 0.5) * 0.05 * aa, 0.05, 0.95);
      // Flanks of the deep members behind the glass catch the light inside.
      vec2 sh = clamp(par, -3.0, 3.0) * 0.336;
      float flank = max(cmGrid(gu.x + sh.x * 0.5, cellS.x, bw2 + abs(sh.x) * 0.5, px.x), cmGrid(gu.y + sh.y * 0.5, cellS.y, bw2 * 1.15 + abs(sh.y) * 0.5, px.y));
      flank = max(flank - bar2, 0.0) * aa;
      vec3 pane = mix(refl + in2 * 0.002, in2 * 0.096 + vec3(0.005, 0.007, 0.009), flank);
      outC = mix(pane, vec3(0.004, 0.005, 0.007) + refl * 0.15, bar2);
      a = mix(mix(cover, 0.85, flank), 0.95, bar2);
    } else {
      float bw3 = bw * 1.1;
      float bar3 = max(max(cmGrid(gu.x, cellS.x, bw3, px.x), cmGrid(gu.y, cellS.y, bw3 * 1.15, px.y)), major);
      vec3 memC = in2 * 0.168 * 1.2 * (1.0 + major * 0.5) + mix(vec3(0.7, 0.85, 1.0), vec3(0.9, 0.88, 0.85), 0.7) * 0.015;
      outC = mix((in2 * 0.008 + mix(vec3(0.004, 0.008, 0.012), vec3(0.007), 0.7)) * 0.5, memC, bar3);
      outC *= 1.0 - 0.5 * (1.0 - bar3);
      a = mix(0.45, 0.85, bar3);
    }`;

/** Axis of each turning card, so a whole group shares one zone of light. */
export const CL_VARYING = 'varying vec2 vClC;\n';

export const CL_LEAF = CL_VARYING + /* glsl */`
vec3 clSky(vec3 N) { return vec3(0.6, 0.75, 1.0) * (0.02 + 0.025 * (0.5 + 0.5 * N.y)); }
// Faces: 0 soffit, 1 key web, 2 far web, 3 crown, 4 key chamfer, 5 far chamfer. Across a web 0 is the inner edge.
vec3 clGirder(float ux, float dS, float L, vec3 N, vec3 P, float dist) {
  float id = floor((ux + 4.0) / 16.0);
  float x = ux - id * 16.0, face = mod(id, 8.0), arch = floor(id / 8.0);
  float across = clamp(x / 2.0, 0.0, 1.0), dN = max(L - dS, 0.0), d = min(dS, dN);
  float seed = lmH(vec2(arch, 3.7)), seed2 = lmH(vec2(arch, 9.1));
  float px = max(fwidth(dS), 1e-3), pxa = max(fwidth(x), 1e-3) * 0.5;
  float seg = 6.0 + seed * 1.5, along = dS + seed * 3.0;
  float seam = cmGrid(along, seg, 0.025, px);
  float plate = lmH(vec2(floor(along / seg), arch * 1.3 + face * 0.37));
  float streak = lmN(vec2(x * 5.0 + id * 3.1, dS * 0.3));
  float alb = (1.0 + (plate - 0.5) * 0.1) * (1.0 - 0.4 * seam) * (0.96 + 0.08 * streak);
  float g = exp(-dN / 36.0) + 0.6 * exp(-dN / 8.0) + 0.8 * (exp(-dS / (36.0 * 0.85)) + 0.6 * 0.7 * exp(-dS / 8.0));
  g *= 1.0 + (seed - 0.5) * 0.3;
  bool web = face > 0.5 && face < 2.5;
  float wdt = 0.42 * (0.8 + 0.4 * seed2) + d * 0.01;
  float bq = (across - 0.2) / wdt, beam = exp(-bq * bq);
  float f, amb = 1.0;
  if (face < 0.5) { f = 1.3 * (0.85 + 0.25 * sin(across * 3.1416)); amb = 0.7; }
  else if (web) {
    f = 0.35 + 1.4 * beam;
    if (face > 1.5) { f *= 0.6; amb = 0.85; }
    // Lip of the outer flange.
    f += 0.4 * (1.0 - smoothstep(0.03, 0.05 + pxa, 1.0 - across));
    alb *= 1.0 - 0.3 * cmLine(across - 0.94, 0.006, pxa);
  } else if (face < 3.5) { f = 0.25; amb = 1.3; }
  else f = 1.4 * (face < 4.5 ? 1.0 : mix(1.0, 0.6, 0.6)) * mix(1.05, 0.9, across);
  vec3 tint = clBeam(0.22 * (0.8 + 0.4 * seed2) + 0.3 * exp(-d / 12.0));
  // The two westernmost Cloud Forest legs take a blue accent low down.
  float blue = 0.5 * step(109.5, arch) * exp(-dN / 16.0);
  tint = mix(tint, vec3(0.35, 0.45, 1.0), clamp(blue * 1.5, 0.0, 0.85));
  vec3 ambC = mix(vec3(1.0, 0.95, 0.9), vec3(0.8, 0.9, 1.05), 0.5);
  // Distant arches keep their presence through the glazing; near ones hold back.
  float far = (1.0 + 0.7 * smoothstep(50.0, 150.0, dist)) * (1.0 - 0.1 * (1.0 - smoothstep(25.0, 70.0, dist)));
  vec3 E = clRoll((tint * g * f * 0.55 + ambC * 0.1 * amb) * 1.6 * far, 0.9);
  if (web) {
    // Lit inner band and shaded outer band give the web depth.
    E *= mix(vec3(1.0), mix(vec3(1.15), 0.45 * vec3(1.0, 1.06, 1.2), smoothstep(0.26, 0.91 + 0.3 * pxa, across)), 0.8);
    // Narrow bright line where the beam grazes the inner flange.
    float rim = 1.0 - smoothstep(0.2, 0.3 + pxa * 2.0, across);
    E += tint * 0.15 * rim * (0.25 + min(g, 1.2)) * (face < 1.5 ? 1.0 : 0.6);
    // Hot spot where the beam first strikes the web.
    vec2 sq = vec2((across - 0.4) / 0.3, (dN - 6.0 * (0.7 + 0.6 * seed)) / 4.2);
    E += clBeam(0.22 + 0.3 + 0.2) * 0.35 * exp(-dot(sq, sq));
  }
  float foot = mix(0.55, 1.0, smoothstep(0.0, 1.5, P.y));
  return (E * alb + clSky(N) * (face > 2.5 && face < 3.5 ? 1.6 : 1.0)) * foot;
}
float clCone(vec2 q, float w, float reach) {
  float h = q.y + 0.8;
  if (h < 0.0) return 0.0;
  float s = q.x / (0.8 + h * w);
  return exp(-s * s) * exp(-h / reach) * smoothstep(0.0, 1.5, h);
}
vec3 clGrade(vec3 c, float warm, float lit) {
  c = max(c - 0.004, 0.0);
  c = pow(c / 0.1, vec3(1.25)) * 0.1;
  c = max(mix(vec3(cmLum(c)), c, 0.9), 0.0);
  vec3 lampC = mix(vec3(1.04, 1.0, 0.94), vec3(1.22, 1.0, 0.66), clamp(warm, 0.0, 1.0));
  vec3 ambC = mix(vec3(1.0), vec3(0.75, 0.95, 1.2), 0.3);
  c *= mix(ambC, lampC, clamp(lit, 0.0, 1.0));
  float l = cmLum(c);
  c = mix(c, l * mix(vec3(1.0, 0.95, 0.88), lampC, 0.5), smoothstep(0.25, 1.0, l) * 0.1);
  return clRoll(c, 0.9);
}
float clSpot(float u, float y, float u0, float y0, float w, float reach) { return clCone(vec2((fract(u - u0 + 0.5) - 0.5) * 90.0, y - y0), w, reach); }

vec3 clHall(int mode, vec4 tx, vec2 uv, float lod, vec3 P, vec3 tint, float gain, vec3 N, vec3 V) {
  vec2 t = uv * ${CM_ATLAS}.0;
  vec3 raw = tx.rgb * ${CM_RANGE.toFixed(1)};
  // Restore local contrast lost to minification.
  vec4 bl = textureLod(uCmHall, uv, lod + 3.0);
  raw *= clamp(pow((cmLum(tx.rgb) + 0.004) / (cmLum(bl.rgb) + 0.004), 0.4), 0.4, 2.5);
  // Lower edges of each clump catch the uplight.
  float o = exp2(lod + 2.0) * 1.5 / ${CM_ATLAS}.0;
  vec4 up1 = textureLod(uCmHall, uv - vec2(0.0, o), lod + 2.0), dn1 = textureLod(uCmHall, uv + vec2(0.0, o), lod + 2.0);
  float under = clamp((up1.a - dn1.a) * 2.0 + (cmLum(up1.rgb) - cmLum(dn1.rgb)) / (cmLum(up1.rgb) + cmLum(dn1.rgb) + 0.01) * 2.0, -1.0, 1.0);
  raw *= 1.0 + 0.4 * under;
  if (mode == 6) {
    bool low = t.y > ${CM_LOW.y}.0;
    vec2 cs = low ? vec2(${CM_LOW.w}.0, ${CM_LOW.h}.0) : vec2(${CM_TALL.w}.0, ${CM_TALL.h}.0);
    vec2 ms = low ? vec2(${CM_LOW.mw}.0, ${CM_LOW.mh}.0) : vec2(${CM_TALL.mw}.0, ${CM_TALL.mh}.0);
    vec2 cc = (t - vec2(0.0, low ? ${CM_LOW.y}.0 : ${CM_TALL.y}.0)) / cs;
    vec2 q = vec2(fract(cc.x), 1.0 - fract(cc.y)) * ms;
    float h1 = lmH(vec2(gain * 91.7, floor(cc.x) + 3.0)), h2 = lmH(vec2(gain * 37.1, 5.0 + floor(cc.y)));
    float cone;
    if (low) cone = clCone(q - vec2(ms.x * (0.2 + 0.2 * h1), 0.0), 0.6, 5.0) + 0.8 * clCone(q - vec2(ms.x * (0.6 + 0.2 * h2), 0.0), 0.55, 4.0);
    else {
      vec2 r = q - vec2(ms.x * (0.35 + 0.3 * h1), 0.0); r.x -= r.y * (h2 - 0.5) * 0.4;
      cone = clCone(r, 0.4, 12.0) + 0.6 * clCone(q - vec2(ms.x * (h1 > 0.5 ? 0.25 : 0.75), 0.0), 0.5, 3.5);
    }
    vec2 zn = clZone(vClC);
    bool fd = clFd(P);
    float lit = mix(smoothstep(0.55, 0.9, gain), zn.x, 0.4);
    float k = 0.45 * mix(1.0, 0.6 + 0.6 * gain, 0.5) + 1.3 * lit * mix(1.0, 0.25 + 1.5 * cone, 0.8);
    vec3 c = raw * tint * k * 1.9 * 1.05 * (fd ? 0.95 : 1.0);
    return clGrade(c, 0.55 * (0.5 + mix(h2, zn.y, 0.6)), clamp(lit * (0.4 + cone), 0.0, 1.0));
  }
  float y = (1.0 - (t.y - 1.0) / (${CM_MTN.h}.0 * 0.996)) * ${CM_MTN.y1}.0;
  float u = uv.x;
  float broad = cmLum(textureLod(uCmHall, vec2(u, min(uv.y, 0.39)), 5.5).rgb) + 0.004;
  float eq = clamp(pow(0.03 / broad, 0.25), 0.4, 3.0);
  // Uplights in loose tiers around the mountain.
  float pool = 0.0, warm = 0.0;
  for (int j = 0; j < 3; j++) {
    float tier = float(j), nC = 9.0;
    float cu = u * nC + tier * 0.41;
    for (int i = -1; i <= 1; i++) {
      float ci = floor(cu) + float(i);
      vec2 cid = vec2(mod(ci, nC), tier);
      float a1 = lmH(cid + 1.3), a2 = lmH(cid + 7.7), a3 = lmH(cid + 4.1);
      float dx = (cu - ci - 0.25 - 0.5 * a1) / nC * 90.0;
      float dy = y - (1.0 + tier * 11.0 + a2 * 4.0);
      float v = clCone(vec2(dx, dy), 0.45 + 0.25 * a3, 9.0 + 5.0 * a1) * step(0.35, a3) * (0.7 + 0.6 * a2);
      pool += v; warm += v * a1;
    }
  }
  warm = pool > 1e-3 ? warm / pool : 0.5;
  // Key lights on the faces the road sees.
  float hand = clSpot(u, y, 0.64, 14.0, 0.6, 10.0) + clSpot(u, y, 0.73, 20.0, 0.6, 9.0) + clSpot(u, y, 0.82, 12.0, 0.6, 10.0)
    + clSpot(u, y, 0.90, 18.0, 0.6, 9.0) + clSpot(u, y, 0.98, 8.0, 0.6, 10.0) + clSpot(u, y, 0.70, 4.0, 0.7, 9.0) * 0.8;
  // Spill from the two aerial walkways.
  float th = fract(u - 0.5417) * 6.2832;
  float fa = (th - 0.6) / 4.0, fb = (th - 1.2) / 4.3;
  float sp = 0.0;
  if (fa > 0.0 && fa < 1.0) sp += exp(-abs(y - mix(31.0, 27.0, fa) - 0.5) / 2.0);
  if (fb > 0.0 && fb < 1.0) sp += exp(-abs(y - mix(15.0, 13.0, fb) - 0.5) / 2.0);
  sp *= 0.4;
  float k = mix(1.0, 0.6 + 1.3 * pool, 0.5) + sp + hand * 1.0 * clamp(0.03 / broad, 0.5, 3.0) / eq;
  pool += hand * 1.0;
  float rim = mix(1.0, 0.4 + 0.6 * smoothstep(0.0, 0.7, abs(dot(N, V))), 0.4);
  vec3 c = clGrade(raw * eq * k * rim * 2.09 * 1.25, 0.55 * (0.5 + warm) + sp, clamp(0.3 + pool + sp, 0.0, 1.0));
  // The waterfall takes a lavender wash.
  float fu = (u - mix(0.553, 0.474, clamp(y / 34.0, 0.0, 1.0))) / 0.034;
  float zone = (1.0 - smoothstep(0.9, 1.6, abs(fu))) * (1.0 - smoothstep(33.0, 35.0, y));
  vec3 s = tx.rgb;
  float wm = zone * smoothstep(0.05, 0.3, (s.b - s.g) / (s.g + 0.005) + 0.08);
  float strand = lmN(vec2(fu * 9.0, y * 0.25)) * 0.6 + lmN(vec2(fu * 23.0, y * 0.6)) * 0.4;
  vec3 wc = mix(vec3(0.82, 0.9, 1.0), vec3(0.72, 0.56, 1.0), 0.5);
  float lift = 0.45 + 0.75 * exp(-y / 14.0) + 0.3 * exp(-max(34.0 - y, 0.0) / 6.0);
  vec3 water = wc * (cmLum(s) * ${CM_RANGE.toFixed(1)} * 3.4 + 0.12 * exp(-fu * fu * 1.6) * smoothstep(0.3, 0.8, strand)) * lift * 1.8;
  c += wc * raw * 1.9 * exp(-fu * fu * 0.25) * 0.6 * (1.0 - smoothstep(32.0, 37.0, y)) * lift;
  return mix(c, water, wm);
}
`;

/** Replaces the girder and strut branches of the remodelled structure. Mode 17: added gallery. */
export const CL_LEAF_CODE = /* glsl */`
    } else if (cmMode == 13) {
      col = clGirder(vLmUv.x, vLmUv.y, lmU1.x, lmWorldN, P, length(cameraPosition - vLmWorld));
    } else if (cmMode == 14) {
      // Strut: vLmInfo.z = light, vLmUv.y = 0 at the girder .. 1 at the glass.
      vec3 N = lmWorldN;
      float fc = 0.7 + 0.45 * clamp(0.6 - N.y * 0.7, 0.0, 1.2);
      float near = 1.0 + 0.15 * (1.0 - smoothstep(25.0, 70.0, length(cameraPosition - vLmWorld)));
      col = clBeam(0.1) * (min(vLmInfo.z, 1.6) * 0.5 + 0.35) * fc * 0.69 * 1.1 * near * mix(1.1, 0.8, vLmUv.y) + clSky(N);
    } else if (cmMode == 15) {
      float sh = 0.75 + 0.35 * clamp(0.5 - lmWorldN.y * 0.5, 0.0, 1.0);
      col = vLmColor.rgb * vLmInfo.z * sh;
      col = mix(col, clLampC(0.4) * cmLum(col) * 1.1, 0.7) * 1.7;
    } else if (cmMode == 17) {
      float dots = cmGrid(vLmUv.x, 3.0, 0.25, max(fwidth(vLmUv.x), 1e-3));
      col = clLampC(0.4) * vLmColor.rgb * vLmInfo.z * (0.85 + 0.5 * dots) * 0.6;
`;

/** Pools of light on the hall floor. */
export const CL_FLOOR_CODE = /* glsl */`
      vec2 zn = clZone(P.xz);
      col += clLampC(0.55 * (0.5 + zn.y)) * vec3(0.85, 0.85, 0.7) * zn.x * 0.1 * (0.6 + 0.8 * n);`;
