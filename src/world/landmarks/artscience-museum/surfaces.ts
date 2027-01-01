import { extendUber, surface, type Glow, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BAY_PARS, BAY_SHELL_CODE, BAY_SHELL_CODE2, BAY_SHELL_LIT } from './baylook';
import { PETALS, SPECS } from './lotus';
import { COL_FOOT_R, CORE_R } from './site';

/**
 * Custom shading kinds, carried in the unused `glow.speed` slot of the surface table.
 * Faces with a data kind store parameters in the vertex colour:
 *  belly, roof: r = across 0..1, g = along 0..1 (0.5 at the crotch), b = crease depth; info.y = face width (m),
 *               info.z = petal * 1000 + 500 + metres past the crotch.
 *  side:        r = belly to roof 0..1, g = along 0..1, b = crease depth; info.y = wall depth (m).
 */
const K = { belly: 11, roof: 12, side: 13, trim: 14, base: 15, ground: 16, water: 17, lobby: 18, lobbyRoof: 19, shaft: 20, sky: 21, room: 22, lamp: 23, art: 24, pad: 25 };
/** Number of bays in the diagrid. */
export const DIAGRID = 10;

const f = (v: number) => v.toFixed(3);
const bearings = SPECS.map((s) => f((s.b * Math.PI) / 180)).join(', ');
/** Output of each finger's projector, chosen so neighbours differ. */
const LEVELS = [0.9, 0.55, 0.82, 0.48, 0.78, 0.55, 0.85, 0.62, 0.95, 0.68];
const levels = LEVELS.map(f).join(', ');
/** Height of each belly at six radii, for the mirrored shell in the pond. */
const MIRROR_R = [12, 18, 24, 30, 36, 42];
const mirror = PETALS.flatMap((p) => MIRROR_R.map((r) => f(r > p.outer[0] ? 99 : p.bot.at(p.bot.y, p.bot.qAt(r))))).join(', ');
const tips = PETALS.map((p) => f(p.outer[0])).join(', ');
/** 1 while the renderer's planar reflection is on the pond. */
export const pondMirror = { value: 0 };

/** Everything shares one extended material, so the custom shading costs no extra draw call. */
const uber = extendUber({
  id: 'artscience-shell-4', bounce: 0.4,
  uniforms: { uAsMirror: pondMirror },
  vertexStatic: true,
  vertexPars: 'varying vec3 vAsP;',
  vertex: 'vAsP = transformed;',
  pars: /* glsl */`
${BAY_PARS}varying vec3 vAsP;
uniform float uAsMirror;
vec3 asBounce = vec3(0.0);
vec4 asWater = vec4(0.0);
vec3 asWaterR = vec3(0.0, 1.0, 0.0);
// Authored light in display units, so it holds under the game's exposure.
float asK1() {
#ifdef SR_LIT
  return srBound ? 1.25 / max(srExposure, 0.4) : 1.0;
#else
  return 0.8;
#endif
}
const float asB[10] = float[10](${bearings});
const float asLv[10] = float[10](${levels});
const float asMir[60] = float[60](${mirror});
const float asTip[10] = float[10](${tips});
// Height of the bowl over a plan point, blended between neighbouring fingers. cover fades out past the edge.
float asBowl(vec2 p, out float cover) {
  float r = length(p), a = atan(p.x, -p.y);
  float x = clamp((r - 12.0) / 6.0, 0.0, 4.999);
  float sum = 0.0, wsum = 0.0;
  cover = 1.0 - smoothstep(22.0, 27.0, r);
  for (int i = 0; i < 10; i++) {
    float d = abs(mod(a - asB[i] + 3.14159265, 6.2831853) - 3.14159265);
    if (d > 0.7) continue;
    int k = i * 6 + int(x);
    float w = exp(-d * d * 12.0) + 1e-4;
    sum += w * mix(asMir[k], min(asMir[k + 1], asMir[k] + 12.0), fract(x));
    wsum += w;
    float hw = mix(9.0, 5.0, smoothstep(24.0, asTip[i], r));
    cover = max(cover, (1.0 - smoothstep(hw - 3.0, hw + 1.0, d * r)) * (1.0 - smoothstep(asTip[i] - 4.0, asTip[i], r)));
  }
  return sum / max(wsum, 1e-4);
}
const vec3 AS_WARM = vec3(1.0, 0.62, 0.32);
const vec3 AS_NEUTRAL = vec3(1.0, 0.84, 0.66);

// Coverage of a line of half width w at distance d, filtered over a pixel of size px.
float asLine(float d, float w, float px) {
  float h = max(w, px * 0.5);
  return (1.0 - smoothstep(h - px * 0.5, h + px * 0.5, d)) * min(1.0, w / h);
}
// Joint grid: x = coverage, yz = per-panel random.
vec3 asPanels(vec2 uv, vec2 cell, vec2 w, vec2 px, float stagger) {
  vec2 g = uv / cell;
  g.x += stagger * mod(floor(g.y), 2.0);
  vec2 id = floor(g), fr = fract(g), e = min(fr, 1.0 - fr) * cell;
  vec2 keep = 1.0 - smoothstep(0.12, 0.4, px / cell);
  vec2 c = vec2(asLine(e.x, w.x, px.x), asLine(e.y, w.y, px.y));
  c = mix(2.0 * w / cell, c, keep);
  float k = min(keep.x, keep.y);
  return vec3(max(c.x, c.y), (lmH(id + 3.7) - 0.5) * k, (lmH(id * 1.31 + 8.1) - 0.5) * k);
}
vec3 asCool(float k) {
  // deep blue in the falloff, paler in the hot core of each beam
  vec3 c = mix(vec3(0.12, 0.19, 1.0), vec3(0.21, 0.32, 1.0), smoothstep(0.2, 1.1, k));
  return mix(c, uLmShow.rgb, uLmShow.a * 0.7);
}
// Offset from the nearest mega-column foot: x radial, y tangential.
vec2 asCol(vec2 p) {
  float a = atan(p.x, -p.y), r = length(p), best = 9.0;
  for (int i = 0; i < 10; i++) {
    float d = mod(a - asB[i] + 3.14159265, 6.2831853) - 3.14159265;
    if (abs(d) < abs(best)) best = d;
  }
  return vec2(r - ${f(COL_FOOT_R)}, best * r);
}
// Plan position in the pavilion frame (along, across).
vec2 asPav(vec2 p) { return vec2(p.x - p.y, p.x + p.y) * 0.70710678; }
// Fallback for the baked night light around the core, the columns and the lobby.
vec3 asBase(vec3 P, vec3 N) {
  float r = length(P.xz);
  vec2 rad = P.xz / max(r, 0.01);
  float ang = atan(P.x, -P.z);
  float h = max(P.y, 0.0);
  // uplights outside the foot of each diagrid node
  float sc = 0.5 + 0.5 * cos(ang * ${f(DIAGRID)});
  float core = exp(-max(r - ${f(CORE_R)}, 0.0) / 3.0) * (0.35 + 0.8 * sc * sc);
  float face = 0.25 + 0.9 * clamp(dot(N.xz, rad) * 0.7 - N.y * 0.6 + 0.3, 0.0, 1.0);
  if (N.y > 0.7) face = 0.6;
  vec3 L = AS_NEUTRAL * core * face * (0.3 + 0.9 * exp(-h / 6.0));
  // one grazer on the inner side of each column
  vec2 c = asCol(P.xz) - vec2(-1.1, 0.0);
  float d = length(c);
  float lit = N.y > 0.7 ? 0.5 : 0.08 + 1.1 * clamp(-dot(N.xz, rad), 0.0, 1.0);
  L += AS_NEUTRAL * (exp(-d * d / (1.5 + h * 0.6)) * 1.1 * lit * exp(-h / 8.0) + 0.3 * exp(-d / 1.8) * exp(-h / 1.5));
  // spill from the lobby glazing
  vec2 q = asPav(P.xz), nq = asPav(N.xz);
  vec2 o = max(abs(q - vec2(37.0, 0.5)) - vec2(12.0, 7.0), 0.0);
  vec2 o2 = max(abs(q - vec2(30.0, -14.0)) - vec2(6.0, 7.0), 0.0);
  float dl = min(length(o), length(o2));
  float toward = N.y > 0.7 ? 1.0 : 0.3 + 0.7 * clamp(0.5 - dot(nq, normalize(q - vec2(37.0, 0.5) + 0.01)), 0.0, 1.0);
  L += vec3(0.8, 0.9, 1.0) * 0.25 * toward * exp(-dl / 3.5) * (1.0 - smoothstep(4.0, 9.0, h)) * (0.75 + 0.25 * sin(q.x * 1.3 + q.y));
  // bounce under the bowl
  L += AS_NEUTRAL * 0.07 * (1.0 - smoothstep(16.0, 32.0, r));
  return L;
}
`,
  code: /* glsl */`
// Keep only the strength of the baked light, which drops compression chroma.
// Light spilling from the lobby is cooler than the grazers under the bowl.
{
  vec2 bq = asPav(vAsP.xz);
  float nearHall = 1.0 - smoothstep(0.0, 7.0, length(max(abs(bq - vec2(37.0, -4.0)) - vec2(13.0, 12.0), 0.0)));
  float door = smoothstep(48.0, 50.0, bq.x) * (1.0 - smoothstep(4.0, 8.0, abs(bq.y)));
  vec3 bt = mix(vec3(1.0, 0.76, 0.54), mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.8, 0.6), door), nearHall * 0.85);
  lmBakeLight = bt / dot(bt, vec3(0.2126, 0.7152, 0.0722)) * dot(lmBakeLight, vec3(0.2126, 0.7152, 0.0722));
}
int asK = int(t7.x + 0.5);${BAY_SHELL_CODE}
vec2 asPx = max(fwidth(vLmUv), vec2(1e-4));
if (asK > 10) {
  vec3 P = vAsP;
  float r = length(P.xz);
  float night = uLmNight * uLmGlow;
  vec3 col = diffuseColor.rgb;
  vec3 emit = vec3(0.0), dayEmit = vec3(0.0);
  float occ = 1.0;
  vec2 bump = vec2(0.0);
  vec3 D = vLmColor.rgb;
  if (asK <= 13) {
    float s = D.x, t = D.y, crease = D.z;
    float width = max(vLmInfo.y, 0.5);
    float edge = min(s, 1.0 - s) * width;
    float mpx = max(asPx.x, asPx.y);
    float macro = lmN(vLmUv * 0.09 + 4.0) * 0.65 + lmN(vLmUv * 0.4) * 0.35;
    if (asK <= 12) {
      float pi = floor(vLmInfo.z / 1000.0), past = vLmInfo.z - pi * 1000.0 - 500.0;
      float h1 = lmH(vec2(pi, 1.7)), h2 = lmH(vec2(pi, 9.3));
      // GFRP skin: moulded panels bonded into one seamless surface, leaving only faint tone shifts and waviness
      vec2 cell = vec2(3.0, 1.8);
      vec3 pn = asPanels(vLmUv, cell, vec2(0.012, 0.014), asPx, 0.5);
      vec3 big = asPanels(vLmUv, vec2(6.0, 3.6), vec2(0.02, 0.04), asPx, 0.0);
      col = vec3(0.80, 0.80, 0.775) * (0.97 + 0.05 * macro) * (1.0 + pn.y * 0.015 + big.y * 0.015) * (1.0 - pn.x * 0.05 - big.x * 0.04);
      // faint run-off streaks below the lip and along the joints
      float streak = lmN(vec2(vLmUv.x * 1.4, vLmUv.y * 0.08)) * 0.7 + lmN(vec2(vLmUv.x * 5.0, vLmUv.y * 0.2)) * 0.3;
      float runoff = smoothstep(0.5, 0.85, streak) * (0.5 + 0.8 * smoothstep(0.7, 1.0, t) + 0.8 * exp(-edge / 1.5));
      col *= 1.0 - 0.07 * min(runoff, 1.5);
      roughnessFactor = clamp(0.52 + pn.z * 0.08 + (macro - 0.5) * 0.1 + runoff * 0.1, 0.3, 1.0);
#if LM_TIER >= 2
      // gelcoat orange peel and a trace of dirt at the bonded seams
      float peel = 1.0 - smoothstep(0.01, 0.05, mpx);
      roughnessFactor += (lmN(vLmUv * 18.0) - 0.5) * 0.12 * peel;
      col *= 1.0 - 0.02 * asLine(min(abs(fract(vLmUv.y / cell.y + 0.5) - 0.5) * cell.y, 1.0), 0.08, mpx) * streak;
#endif
      vec2 g = vLmUv / cell; g.x += 0.5 * mod(floor(g.y), 2.0);
      vec2 fr = fract(g) - 0.5;
      float near = 1.0 - smoothstep(0.3, 1.2, mpx);
      // faint pillowing of each bonded panel
      vec2 toEdge = (0.5 - abs(fr)) * cell;
      vec2 bev = (1.0 - smoothstep(0.0, 0.06 + mpx, toEdge)) * sign(fr) * (1.0 - smoothstep(0.03, 0.12, mpx));
      bump = (vec2(pn.y, pn.z) * 0.012 + fr * 0.015) * near + bev * 0.06 + (vec2(lmN(vLmUv * 0.25), lmN(vLmUv * 0.25 + 7.0)) - 0.5) * 0.05;
      // dark joint between neighbours and the shadow it throws; held at about a pixel far away
      float joined = 1.0 - smoothstep(-0.5, 5.0, past);
      float jw = max(0.12, mpx * 0.7);
      float joint = (1.0 - smoothstep(jw * 0.6, jw + mpx * 0.5, edge)) * (1.0 - smoothstep(0.0, 0.6, past)) * mix(1.0, 0.7, smoothstep(0.15, 0.8, mpx));
      float soft = exp(-edge / (1.2 + 2.2 * crease)) * joined;
      occ = (1.0 - 0.75 * joint) * (1.0 - (0.28 + 0.4 * crease) * soft);
      // crisp arris on the free edges
      occ *= 1.0 - 0.18 * exp(-edge / 0.35) * (1.0 - joined);
      if (asK == 11) {
        occ *= mix(0.88, 1.0, smoothstep(0.05, 0.55, t));
        float tall = 1.0 - step(4.5, pi);
        // daylight bounced up from the paving and water
        asBounce = col * occ * (0.7 + 0.3 * clamp(0.5 - lmWorldN.y, 0.0, 1.0)) * mix(0.75, 1.0, smoothstep(0.1, 0.6, t));
        // each finger is lit from below and to one side by its own projector
        float h3 = lmH(vec2(pi, 4.4));
        float b = asB[int(pi + 0.5)];
        vec2 ax = vec2(sin(b), -cos(b)), sd = vec2(-ax.y, ax.x);
        float lean = (h1 - 0.5) * 1.6;
        vec3 toL = normalize(vec3(ax.x + sd.x * lean, -0.9, ax.y + sd.y * lean));
        float facing = smoothstep(-0.1, 0.75, dot(lmWorldN, toL));
        float cs = 0.5 + lean * 0.4, ct = mix(0.55, 0.58, tall) + (h2 - 0.5) * 0.2;
        float dx = (s - cs) / (0.42 + 0.25 * h3), dt = (t - ct) / (t < ct ? 0.26 : 0.3 + 0.14 * h3);
        float pool = exp(-(dx * dx + dt * dt) * 1.3);
        float wash = smoothstep(0.2, 0.5, t) * (1.0 - 0.85 * smoothstep(0.55, 1.0, t));
        float rim = mix(0.7, 1.0, smoothstep(0.0, 3.0, edge + max(past, 0.0) * 0.3));
        // the west and south-west side of the bowl is calmer
        float sideK = 0.85 + 0.2 * cos(b - 1.0);
        float level = asLv[int(pi + 0.5)] * sideK;
        float k = (0.22 * wash + 0.85 * pool) * level * rim * mix(0.45, 1.15, facing) * smoothstep(0.12, 0.4, t);
        emit = asCool(k) * (k * 0.42 + 0.012);
        // warm scallops on the soffit above the diagrid and columns
        float ang = atan(P.x, -P.z);
        float sc = 0.5 + 0.5 * cos(ang * ${f(DIAGRID)});
        float soffit = exp(-max(r - 9.0, 0.0) / 3.2) * (0.5 + 0.7 * sc) * (1.0 - smoothstep(15.0, 22.0, r));
        vec2 c = asCol(P.xz) - vec2(0.6, 0.0);
        soffit += 0.2 * exp(-dot(c, c) / 5.0);
        emit += mix(AS_WARM, AS_NEUTRAL, 0.4) * soffit * 0.75;
      } else {
        // grazing fixtures around the hub and inside the lip of the low fingers
        float ang = atan(P.x, -P.z) * 10.0;
        float lobe = 0.5 + 0.5 * cos(ang);
        float hub = exp(-max(r - 11.0, 0.0) / 4.0) * (0.35 + 0.9 * lobe * lobe);
        float tall = 1.0 - step(4.5, pi);
        float cs = h1 < 0.5 ? 0.32 : 0.68, ct = mix(0.86, 0.36, tall);
        float dt = (t - ct) * (tall > 0.5 ? 1.0 : -1.0);
        float spread = 0.12 + max(dt, 0.0) * 1.4;
        float dx = (s - cs) / spread;
        float fan = exp(-dx * dx) * smoothstep(-0.08, 0.02, dt) * exp(-max(dt, 0.0) / mix(0.2, 0.12, tall));
        // On the tall fingers the warm fans stay low in the bowl; above them only faint spill from the outer light.
        float spill = tall * (0.05 - 0.03 * smoothstep(0.5, 1.0, t)) * (0.75 + 0.5 * h2) * (0.7 + 0.5 * exp(-(s - cs) * (s - cs) * 6.0));
        emit = AS_WARM * (hub * 0.6 + fan * mix(0.7, 0.3, tall) * (0.5 + h2) + mix(0.015, 0.0, tall)) + asCool(0.2) * (0.015 + spill);
        asBounce = col * occ * 0.6;
      }
      emit *= col * occ;
    } else {
      // bead-blasted stainless side walls in horizontal courses
      vec3 pn = asPanels(vLmUv, vec2(2.4, 3.2), vec2(0.012, 0.04), asPx, 0.0);
      col = vec3(0.66, 0.67, 0.68) * (1.0 + pn.y * 0.08) * (0.96 + 0.08 * macro) * (1.0 - pn.x * 0.45);
      roughnessFactor = 0.52 + pn.z * 0.16 + (macro - 0.5) * 0.1;
      metalnessFactor = 0.3;
      #if !defined(USE_ENVMAP) && !defined(SR_LIT)
      metalnessFactor *= 0.35;
      #endif
      bump = vec2(pn.y, pn.z) * 0.05;
      occ = mix(0.3, 1.0, smoothstep(0.0, 0.55, t)) * (1.0 - 0.6 * crease) * mix(0.8, 1.0, smoothstep(0.0, 1.5, edge));
      asBounce = col * occ * 0.6;
      emit = col * (asCool(0.1) * 0.035 * (0.4 + t) + AS_WARM * 0.3 * exp(-max(r - 9.0, 0.0) / 4.0)) * occ;
    }
    normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  } else if (asK == 14) {
    // plain skin: info.y cool light, info.z warm light
    float k = vLmInfo.y;
    emit = col * (asCool(k) * k * 0.36 + AS_WARM * vLmInfo.z * 0.8) * vLmColor.a;
    asBounce = col * vLmColor.a * (0.3 + 0.6 * clamp(0.3 - lmWorldN.y, 0.0, 1.0));
  } else if (asK == 15) {
    // Exterior surfaces. lmU0.xy = joint pitch, lmU0.z = joint strength.
    float mpx = max(asPx.x, asPx.y);
    if (lmU0.x > 0.0) {
      vec3 pn = asPanels(vLmUv, lmU0.xy, vec2(0.008), asPx, lmU0.w);
      col *= (1.0 - lmU0.z * pn.x) * (1.0 + pn.y * 0.12);
      roughnessFactor = clamp(roughnessFactor + pn.z * 0.1, 0.05, 1.0);
      vec2 g = vLmUv / lmU0.xy; g.x += lmU0.w * mod(floor(g.y), 2.0);
      vec2 fr = fract(g) - 0.5;
      bump = (1.0 - smoothstep(0.0, 0.025 + mpx, (0.5 - abs(fr)) * lmU0.xy)) * sign(fr) * 0.5 * (1.0 - smoothstep(0.02, 0.08, mpx));
      normal = normalize(normal + lmTg * bump.x + lmBt * bump.y);
    }
    occ = mix(0.75, 1.0, smoothstep(0.15, 1.0, P.y));
    // splash dirt at the foot of walls and posts, and uneven weathering
    float vert = 1.0 - abs(lmWorldN.y);
    float wn = lmN(vec2((P.x + P.z) * 2.5, P.y * 0.6));
    float foot = (1.0 - smoothstep(0.15, 0.5 + 0.5 * wn, P.y)) * vert;
    col *= 1.0 - 0.18 * foot - 0.05 * smoothstep(0.6, 0.95, wn) * vert;
    roughnessFactor = clamp(roughnessFactor + (wn - 0.5) * 0.15 + foot * 0.1, 0.2, 1.0);
    emit = (col * (1.0 - 0.5 * metalnessFactor) + 0.02) * asBase(P, lmWorldN) * vLmInfo.y * 0.7;
  } else if (asK == 16) {
    // Paving: radial courses under the bowl, a diagonal grid around the lobby.
    float ang = atan(P.x, -P.z);
    float mpx = max(asPx.x, asPx.y);
    float inner = 1.0 - step(22.4, r);
    vec2 q;
    if (inner > 0.5) {
      float row = floor(r / 0.9);
      float n = floor(row * 0.9 * 5.2);
      float u = (ang / 6.2832 + 0.5) * n + 0.5 * mod(row, 2.0);
      q = vec2(u * 1.2, r);
      float id = lmH(vec2(floor(u), row));
      float j = max(asLine(abs(fract(u + 0.5) - 0.5) * 1.2, 0.008, mpx), asLine(abs(fract(r / 0.9 + 0.5) - 0.5) * 0.9, 0.008, mpx));
      col *= (0.9 + 0.18 * id) * (1.0 - 0.4 * j);
      roughnessFactor += (id - 0.5) * 0.12;
    } else {
      q = asPav(P.xz);
      vec3 pn = asPanels(q, vec2(1.2, 0.9), vec2(0.008), vec2(mpx), 0.5);
      col *= (1.0 + pn.y * 0.2) * (pn.z > 0.42 ? 0.82 : 1.0) * (1.0 - 0.4 * pn.x);
      roughnessFactor += pn.z * 0.12;
    }
    // darker inlaid bands
    float band = asLine(abs(fract(r / 4.5 + 0.5) - 0.5) * 4.5, 0.15, mpx) + asLine(abs(fract(ang * 20.0 / 6.2832 + 0.5) - 0.5) * r * 0.31416, 0.15, mpx);
    float band2 = max(asLine(abs(fract(q.x / 6.0 + 0.5) - 0.5) * 6.0, 0.15, mpx), asLine(abs(fract(q.y / 7.2 + 0.5) - 0.5) * 7.2, 0.15, mpx));
    float edgeBand = asLine(abs(r - 22.4), 0.3, mpx);
    col *= 1.0 - 0.38 * min(mix(band2, band, inner) + edgeBand, 1.0);
    col *= 0.95 + 0.08 * lmN(P.xz * 0.3);
    // foot traffic polishes the ring walk and the approach to the doors
    vec2 pq = asPav(P.xz);
    float walk = max(exp(-pow(abs(r - 14.5) / 2.5, 2.0)), exp(-pq.y * pq.y / 12.0) * smoothstep(49.0, 51.0, pq.x));
    roughnessFactor -= 0.1 * walk;
    col *= 1.0 + 0.04 * walk;
    vec2 c = abs(asCol(P.xz)) - vec2(0.7, 0.35);
    float dc = length(max(c, 0.0));
    occ = mix(0.6, 1.0, smoothstep(0.0, 1.4, dc)) * mix(0.6, 1.0, smoothstep(${f(CORE_R + 0.3)}, ${f(CORE_R + 2.0)}, r));
    // bollard pools along the inner pond edge
    float ba = (fract(ang * 24.0 / 6.2832) - 0.5) * 6.2832 / 24.0 * 21.4;
    float boll = exp(-(ba * ba + (r - 21.4) * (r - 21.4)) / 3.0);
    emit = col * (asBase(P, vec3(0.0, 1.0, 0.0)) * 0.9 + AS_WARM * boll * 0.7 + AS_NEUTRAL * 0.03);
  } else if (asK == 17) {
    // Still pond water wherever the planar reflection is elsewhere: follow the mirrored ray up to the bowl.
    vec3 V = normalize(vLmWorld - cameraPosition);
    vec2 wob = (vec2(lmN(P.xz * vec2(1.3, 2.1) + uLmTime * 0.25), lmN(P.xz * 2.3 - uLmTime * 0.2)) - 0.5) * 0.05 * (1.0 - smoothstep(60.0, 200.0, length(vViewPosition)) * 0.7);
    vec3 R = reflect(V, normalize(vec3(wob.x, 1.0, wob.y)));
    R.y = max(R.y, 0.02);
    float hit = 0.0, hitY = 0.0;
    if (uAsMirror < 0.5) {
      // settle on the height where the ray meets the bowl
      float cover = 0.0;
      hitY = 16.0;
      for (int i = 0; i < 6; i++) hitY = mix(hitY, asBowl(P.xz + R.xz * (hitY / R.y), cover), 0.6);
      asBowl(P.xz + R.xz * (hitY / R.y), cover);
      hit = cover;
      float a = dot(R.xz, R.xz) + 1e-5, b = dot(P.xz, R.xz), disc = b * b - a * (dot(P.xz, P.xz) - 90.0);
      float tc = (-b - sqrt(max(disc, 0.0))) / a;
      float miss = length(P.xz + R.xz * max(-b / a, 0.0));
      float core = (1.0 - smoothstep(7.0, 10.5, miss)) * step(b, 0.0) * (1.0 - smoothstep(10.0, 14.0, R.y * max(tc, 0.0)));
      asWater = vec4(hit, core, hitY, 1.0);
      asWaterR = R;
      col = vec3(0.012, 0.02, 0.018);
      roughnessFactor = 0.08; metalnessFactor = 0.0;
      float graze = pow(1.0 - clamp(R.y, 0.0, 1.0), 3.0);
      float streak = 0.6 + 0.8 * lmN(vec2(atan(R.x, R.z) * 30.0, R.y * 6.0));
      float bars = 0.55 + 0.45 * smoothstep(0.2, 0.8, abs(sin(atan(P.x + R.x * tc, P.z + R.z * tc) * 10.0 + R.y * tc * 0.6)));
      emit = (asCool(0.4) * hit * 0.12 * smoothstep(15.0, 28.0, hitY) + AS_NEUTRAL * hit * 0.025 * (1.0 - smoothstep(12.0, 18.0, hitY)) + AS_NEUTRAL * core * bars * 0.05) * streak * (0.3 + 1.2 * graze);
      emit += asBase(P, vec3(0.0, 1.0, 0.0)) * 0.02;
    }
    // submerged lamps along the inner edge
    float ang = atan(P.x, -P.z);
    float ba = (fract(ang * 20.0 / 6.2832) - 0.5) * 6.2832 / 20.0 * 24.5;
    emit += vec3(0.5, 0.75, 0.9) * exp(-(ba * ba + (r - 24.5) * (r - 24.5)) / 1.2) * 0.12;
  } else if (asK <= 20) {
    // lobby glazing with a parallax interior
    vec3 V = normalize(vViewPosition);
    vec3 rv = vec3(dot(-V, lmTg), dot(-V, lmBt), max(dot(V, lmN0), 0.2));
    vec2 sl = rv.xy / rv.z;
    float mpx = max(asPx.x, asPx.y);
    float res = 1.0 - smoothstep(0.15, 0.6, mpx);
    float zone = lmN(P.xz * 0.16 + 2.0);
    vec3 tint = mix(vec3(0.7, 0.85, 1.0), AS_NEUTRAL, smoothstep(0.6, 0.8, lmN(P.xz * 0.07 + 11.0)) * 0.5);
    if (asK == 18) {
      vec2 back = vLmUv + sl * 6.0, mid = vLmUv + sl * 2.5;
      float ceil = smoothstep(5.0, 6.5, back.y);
      float floorK = 1.0 - smoothstep(0.0, 0.4, back.y);
      float spots = exp(-pow((fract(mid.x / 3.6) - 0.5) * 3.0, 2.0)) * exp(-max(6.0 - mid.y, 0.0) / 3.0);
      float wallK = 0.12 + 0.4 * smoothstep(1.0, 6.0, back.y);
      float exhibit = step(0.6, lmH(vec2(floor(back.x / 2.4), 3.0))) * (1.0 - smoothstep(2.2, 2.6, back.y));
      float people = (1.0 - smoothstep(1.5, 1.9, mid.y)) * step(0.72, lmN(vec2(mid.x * 1.3, 5.0)));
      float I = mix(wallK + 0.9 * spots, 0.5, ceil);
      I = mix(I, 0.35, floorK) * (1.0 - 0.6 * exhibit) * (1.0 - 0.7 * people);
      I = mix(0.4, I, res) * (0.2 + 1.3 * smoothstep(0.25, 0.8, zone));
      emit = tint * I * 0.45 * lmGlass * vLmInfo.y;
      col *= mix(1.0, 0.8 + 0.4 * I, lmGlass);
    } else if (asK == 19) {
      vec2 back = P.xz + sl * 4.0;
      vec2 g = fract(asPav(back) / vec2(5.0, 4.0)) - 0.5;
      float lamp = exp(-dot(g, g) * 14.0);
      emit = tint * (0.008 + 0.1 * mix(0.2, lamp, res) * zone) * lmGlass;
    } else {
      // lift shaft: one lit car and dim landings
      float car = lmBand(P.y, 12.6, 1.2, mpx) * lmBand(fract(vLmUv.x / 9.0), 0.5, 0.14, mpx / 9.0);
      float land = exp(-abs(fract(P.y / 4.0) - 0.2) * 8.0) * 0.12;
      emit = AS_NEUTRAL * (car * 0.22 + land * 0.5) * lmGlass;
    }
  } else if (asK == 21) {
    // skylights: dim interior with mullions drawn in the shader so they survive at distance
    float mpx = max(asPx.x, asPx.y);
    float m = asLine(abs(fract(vLmUv.x / 1.9 + 0.5) - 0.5) * 1.9, 0.06, mpx);
    col = mix(col, vec3(0.05), m * 0.8);
    emit = AS_WARM * 0.012 * (0.4 + lmN(P.xz * 0.08)) * (1.0 - m);
  } else if (asK == 22) {
    // Interiors. lmU0.x = level, lmU0.y = enclosure, lmU0.z = joint pitch.
    float mpx = max(asPx.x, asPx.y);
    if (lmU0.z > 0.0) {
      vec3 pn = asPanels(vLmUv, vec2(lmU0.z), vec2(0.008), asPx, 0.0);
      col *= (1.0 - 0.35 * pn.x) * (1.0 + pn.y * 0.1);
    }
    vec3 N = lmWorldN;
    roughnessFactor = clamp(roughnessFactor + (lmN(vLmUv * 1.7) - 0.5) * 0.15, 0.2, 1.0);
    vec2 q = r < 10.0 ? P.xz : asPav(P.xz);
    vec2 gq = q / 4.0, c = (fract(gq) - 0.5) * 4.0;
    float lampK = 0.45 + 0.9 * lmH(floor(gq) + 2.3);
    float pool = exp(-dot(c, c) / 3.0) * lampK;
    float lvl = r < 10.0 ? mod(P.y, 5.6) : P.y;
    float k = (0.4 + 1.8 * pool) * (0.8 + 0.3 * N.y) * mix(0.8, 1.2, smoothstep(0.0, 4.0, lvl));
    if (abs(N.y) < 0.6) {
      float along = vLmUv.x, sc = (fract(along / 2.6) - 0.5) * 2.6, drop = max(4.2 - lvl, 0.0);
      float on = 0.4 + 0.9 * lmH(vec2(floor(along / 2.6), 7.0));
      k = 0.45 + 1.8 * on * exp(-sc * sc / (0.2 + drop * drop * 0.5)) * exp(-drop * 0.3) + 0.08 * N.x;
    }
    if (N.y < -0.6) k = 0.4 + 1.3 * pool;
    k *= lmU0.x * vLmInfo.y * mix(1.0, vLmColor.a, 0.7);
    // contact shade where walls meet the floor
    k *= mix(0.7, 1.0, smoothstep(0.0, 0.6, lvl) + step(0.6, N.y));
    // warm downlights under the entry ceiling, blue-white through the rest of the hall
    float entry = smoothstep(36.0, 42.0, q.x) * (1.0 - smoothstep(4.5, 6.5, abs(q.y))) * (1.0 - smoothstep(5.3, 6.0, P.y));
    k *= 1.0 + 0.6 * entry;
    vec3 tint = r < 10.0 ? AS_NEUTRAL : mix(vec3(0.5, 0.76, 1.0), vec3(1.0, 0.74, 0.5), entry);
    // by day, skylight falls off toward the back of the hall
    float dayK = r < 10.0 ? 0.5 : mix(0.55, 1.0, smoothstep(28.0, 48.0, q.x)) * (0.75 + 0.35 * N.y) * lmU0.x * vLmInfo.y;
    vec3 li = mix(vec3(0.92, 0.97, 1.0) * 0.2 * dayK, tint * 3.6 * k, uLmNight) * asK1();
#ifdef SR_LIT
    srIndoorMix = lmU0.y; srLocalIrradiance = li * mix(lmU0.y, 1.0, uLmNight); srWetMask = 0.0;
#else
    dayEmit = col * li * 0.32;
    col *= 0.15;
#endif
  } else if (asK == 23) {
    // Lamps. lmU0.x = night, lmU0.y = day.
    emit = t2.rgb * lmU0.x * vLmInfo.y * asK1();
    dayEmit = t2.rgb * lmU0.y * max(vLmInfo.y, 0.3) * (1.0 - uLmNight) * asK1();
  } else if (asK == 24) {
    // Exhibition graphics. uv is centred, in units of the height; info.z picks the design.
    float sd = mod(floor(vLmInfo.z + 0.5), 4.0);
    vec2 uv = vLmUv;
    float px = max(asPx.x, asPx.y);
    vec3 art;
    float glowK = 1.0;
    if (sd < 0.5) {
      // orbital diagram on deep navy
      float d = length(uv * vec2(0.8, 1.3));
      float orbit = 0.0;
      for (int i = 1; i < 6; i++) orbit = max(orbit, asLine(abs(d - float(i) * 0.11), 0.004, px));
      float an = atan(uv.y * 1.3, uv.x * 0.8);
      float ringI = clamp(floor(d / 0.11 + 0.5), 1.0, 5.0);
      float pa = ringI * 2.4 + uLmTime * 0.05 / ringI;
      vec2 pc = vec2(cos(pa) / 0.8, sin(pa) / 1.3) * ringI * 0.11;
      float planet = 1.0 - smoothstep(0.02, 0.025 + px, length(uv - pc));
      art = mix(vec3(0.03, 0.07, 0.14), vec3(0.01, 0.02, 0.05), smoothstep(0.0, 1.2, d));
      art += vec3(0.35, 0.5, 0.65) * orbit * 0.6 + vec3(0.8, 0.75, 0.65) * planet;
      art += vec3(0.9, 0.7, 0.45) * (1.0 - smoothstep(0.05, 0.055 + px, length(uv))) + vec3(0.3, 0.2, 0.1) * exp(-length(uv) * 8.0);
    } else if (sd < 1.5) {
      // layered horizon print
      art = mix(vec3(0.62, 0.55, 0.46), vec3(0.3, 0.4, 0.5), smoothstep(-0.1, 0.5, uv.y));
      art = mix(art, vec3(0.75, 0.5, 0.35), 1.0 - smoothstep(0.12, 0.125 + px, length(uv - vec2(0.2, 0.12))));
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float h = -0.02 - fi * 0.11 + 0.06 * sin(uv.x * (3.0 + fi) + fi * 1.7) + 0.03 * sin(uv.x * 9.0 + fi);
        art = mix(art, mix(vec3(0.28, 0.34, 0.4), vec3(0.06, 0.1, 0.14), fi / 3.0), 1.0 - smoothstep(h - px, h + px, uv.y));
      }
      glowK = 0.45;
    } else if (sd < 2.5) {
      // interference pattern
      float w = sin(length(uv - vec2(-0.3, 0.0)) * 40.0) + sin(length(uv - vec2(0.3, 0.05)) * 40.0);
      w *= 1.0 - smoothstep(0.02, 0.06, px);
      art = mix(vec3(0.04, 0.08, 0.1), vec3(0.3, 0.45, 0.5), 0.25 + 0.25 * w) * (1.0 - 0.6 * smoothstep(0.2, 0.9, length(uv)));
      glowK = 0.8;
    } else {
      // title panel with a disc and lines of text
      art = vec3(0.6, 0.6, 0.58);
      art = mix(art, vec3(0.1, 0.22, 0.35), 1.0 - smoothstep(0.2, 0.205 + px, length(uv - vec2(-0.3, 0.08))));
      float row = floor(uv.y * 16.0);
      float len = 0.25 + 0.3 * lmH(vec2(row, 1.0));
      float txt = step(0.0, uv.x) * step(uv.x, len) * step(abs(uv.y), 0.25) * mix(step(0.5, fract(uv.y * 16.0)), 0.5, smoothstep(0.01, 0.04, px));
      art = mix(art, vec3(0.08), txt * 0.8);
      glowK = 0.4;
    }
    col = art * 0.15 + 0.01;
    emit = art * 0.9 * glowK * vLmInfo.y * asK1();
    dayEmit = art * 0.25 * glowK * vLmInfo.y * (1.0 - uLmNight) * asK1();
  } else if (asK == 25) {
    // Lily pads; uv runs -1..1 across the pad, info.z varies it.
    float d = length(vLmUv), an = atan(vLmUv.y, vLmUv.x);
    float vein = 0.5 + 0.5 * cos(an * 18.0);
    float aa = 1.0 - smoothstep(0.05, 0.3, max(asPx.x, asPx.y));
    col *= (0.85 + 0.25 * (1.0 - d)) * (1.0 + 0.12 * vein * aa);
    col = mix(col, col * vec3(1.5, 0.8, 0.6), smoothstep(0.75, 1.0, d) * step(0.7, fract(vLmInfo.z * 3.1)) * 0.7);
    occ = mix(0.6, 1.0, smoothstep(0.0, 0.5, d));
    emit = col * (asBase(P, vec3(0.0, 1.0, 0.0)) * 0.3 + vec3(0.03, 0.035, 0.05)) * vLmInfo.y;
  }
${BAY_SHELL_CODE2}  diffuseColor.rgb = col * mix(1.0, occ, 0.55);
  lmOcc *= occ;
  lmAO = clamp(vLmColor.a * lmOcc, 0.0, 1.0);
  totalEmissiveRadiance = emit * night + dayEmit;
}`,
  lit: /* glsl */`
if (asBounce.r > 0.0) {
#ifdef SR_LIT
  vec3 sky = srBound ? srSkyColor : vec3(0.5);
  // Neutral fill: sky plus sunlight returned by the pale paving, strongest on faces turned from the sun.
  float skyL = dot(sky, vec3(0.2126, 0.7152, 0.0722));
  vec3 sun = srBound ? srLightColor * srLightIntensity * 0.318 : vec3(1.0);
  float shade = 1.0 - smoothstep(-0.1, 0.6, dot(lmWorldN, srBound ? srLightDir : vec3(0.0, 1.0, 0.0)));
  vec3 fill = mix(vec3(skyL), sky, 0.5) * 0.42 + vec3(dot(sun, vec3(0.33))) * vec3(1.1, 1.0, 0.88) * 0.07 * shade;
  reflectedLight.indirectDiffuse += asBounce * fill * (1.0 - uLmNight);
#else
  reflectedLight.indirectDiffuse += asBounce * 0.13 * (1.0 - uLmNight);
#endif
}
if (asWater.w > 0.0) {
  vec3 V = normalize(cameraPosition - vLmWorld);
  float fr = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
  // Seen from above a dark basin still shows the sky.
  fr = max(fr, 0.12);
#ifdef SR_LIT
  vec3 sky = srBound ? mix(srHorizonColor, srSkyColor, smoothstep(0.0, 0.6, asWaterR.y)) : vec3(0.5);
  vec3 env = reflectedLight.indirectSpecular;
  vec3 refl = mix(env, sky * fr * 0.9, 0.6) * vec3(0.85, 1.0, 1.15);
  refl = mix(refl, sky * 0.5 * fr, asWater.x * 0.8);
  refl = mix(refl, sky * 0.15 * fr, asWater.y);
  reflectedLight.indirectSpecular = refl;
#else
  reflectedLight.indirectSpecular = mix(vec3(0.45, 0.6, 0.8), vec3(0.3), max(asWater.x, asWater.y)) * fr * (1.0 - uLmNight);
#endif
}
${BAY_SHELL_LIT}`,
});

const glassUber = extendUber({
  id: 'artscience-glass-2', pass: 'glass',
  pars: /* glsl */`
float asFres = 0.0, asBody = 0.0;
float asK1() {
#ifdef SR_LIT
  return srBound ? 1.25 / max(srExposure, 0.4) : 1.0;
#else
  return 0.8;
#endif
}`,
  code: /* glsl */`
vec3 V = normalize(vViewPosition);
float ndv = clamp(abs(dot(lmN0, V)), 0.0, 1.0);
float fres = lmU0.x + (1.0 - lmU0.x) * pow(1.0 - ndv, 3.0);
vec2 pane = floor(vLmUv / 2.2) + floor(vLmInfo.z * 97.0);
float pr = lmH(pane + 1.7);
normal = normalize(lmN0 + (lmTg * (pr - 0.5) + lmBt * (lmH(pane + 5.3) - 0.5)) * 0.014);
diffuseColor.rgb = vLmColor.rgb;
metalnessFactor = 1.0;
// each pane weathers a little differently; dust gathers low on the wall
float dust = (1.0 - smoothstep(1.2, 2.6, vLmUv.y)) * step(abs(lmWorldN.y), 0.6);
roughnessFactor = 0.04 + 0.06 * pr + 0.08 * dust;
asFres = fres * mix(1.0, 0.5, uLmNight) * (0.85 + 0.3 * pr);
asBody = lmU0.y * mix(1.0, 0.5, uLmNight);
`,
  // Reflections stay at full strength while the pane remains see-through.
  lit: /* glsl */`
vec3 env = reflectedLight.indirectSpecular;
#ifdef SR_LIT
// a floor under the environment so the panes still carry the sky where probes are missing
if (srBound) {
  vec3 rw = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
  env = max(env, mix(srHorizonColor, srSkyColor, smoothstep(0.0, 0.5, rw.y)) * vLmColor.rgb * mix(0.25, 0.8, smoothstep(-0.05, 0.1, rw.y)) * (1.0 - uLmNight));
}
#endif
vec3 refl = (env + min(reflectedLight.directSpecular, vec3(6.0))) * asFres * 2.0;
float lum = dot(refl, vec3(0.3, 0.6, 0.1)) / asK1();
float a = clamp(max(asBody + asFres * 0.7, lum / (lum + 0.8)), 0.03, 0.92);
reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = refl / a;
totalEmissiveRadiance = vec3(0.0);
diffuseColor.a = a;
`,
});


const S = (s: SurfaceSpec) => surface({ bake: false, ...s, uber });
const lit = (color: number, intensity: number): Glow => ({ mode: 'flood', color, intensity, base: 1e4 });
/** Surface shaded by one of the custom kinds above. */
const C = (kind: number, s: SurfaceSpec) => S({ ...s, glow: { mode: 'emit', color: 0, intensity: 0, speed: kind } });
/** Exterior surface that takes baked light; `j` is [pitch u, pitch v, strength, stagger]. */
const X = (s: SurfaceSpec, j: number[] = [], keep = 0.15): Surface => C(K.base, { variation: 0.08, grime: 0, bake: { keep }, params: j, ...s });
const trim = { bake: false as const };
const room = (color: number, s: SurfaceSpec = {}, k = 1, joint = 0, enc = 0.75) => C(K.room, { color, roughness: 0.65, variation: 0.06, wet: 0, params: [k, enc, joint], ...s });
const lamp = (c: number, night: number, day = 0, body = 0xd8d4cc) => C(K.lamp, { color: body, color2: c, roughness: 0.4, variation: 0, params: [night, day] });
const G = (color: number, f0: number, body: number) => surface({ color, opacity: 0.3, variation: 0, grime: 0, wet: 0, params: [f0, body], uber: glassUber });
const metal = { scan: 'metal-painted' as const, scanStrength: 0.5 };

export const M = {
  belly: C(K.belly, { color: 0xffffff, roughness: 0.46, scan: 'render', scanScale: 8, scanStrength: 0.25, scanMacro: 0.3 }),
  roof: C(K.roof, { color: 0xffffff, roughness: 0.46, scan: 'render', scanScale: 8, scanStrength: 0.25, scanMacro: 0.3 }),
  steel: C(K.side, { color: 0xffffff, roughness: 0.4, scan: 'metal-brushed', scanScale: 4, scanStrength: 0.5 }),
  shell: C(K.trim, { color: 0xe4e4df, roughness: 0.55, variation: 0.06, grime: 0.05 }),
  frame: S({ color: 0xe0e0db, roughness: 0.55, variation: 0.04, grime: 0.05, glow: lit(0x6078ff, 0.08) }),
  gutter: S({ color: 0x6a655e, roughness: 0.8, variation: 0.3 }),
  vent: S({ color: 0x3a3c3e, roughness: 0.6 }),
  sky: C(K.sky, { color: 0x4f6a62, roughness: 0.14, metalness: 0.4, variation: 0.1, grime: 0 }),
  skyMullion: S({ color: 0x3b4444, roughness: 0.4, metalness: 0.5 }),
  window: S({ color: 0x34444c, color2: 0x2c3034, pattern: 'curtain', coated: true, cell: [1.6, 3.4], fill: [0.95, 0.96], reflect: 0.6, glow: { mode: 'emit', intensity: 0.012, color: 0x8090ff } }),
  shaft: S({ color: 0x3c3c3c, roughness: 0.8, glow: lit(0xffc890, 0.4) }),
  plant: S({ color: 0x9a9d9e, pattern: 'panels', cell: [1.2, 1.2], metalness: 0.4, roughness: 0.5 }),

  column: X({ color: 0x9a9c9c, roughness: 0.45, metalness: 0.25, wet: 0.3, ...metal, bake: { keep: 0.1, density: 1.4 } }, [1.4, 2.4, 0.3, 0]),
  diagrid: X({ color: 0xdcd8ce, roughness: 0.5, wet: 0.2, scan: 'render', scanStrength: 0.6, bake: { keep: 0.2, density: 1.5 } }),
  collar: X({ color: 0xcfcac0, roughness: 0.5, wet: 0.2, scan: 'render', scanStrength: 0.6, bake: { keep: 0.3 } }),
  coreFar: C(K.base, { color: 0xa8a398, roughness: 0.75, wet: 0 }),
  plinth: X({ color: 0xa59f94, roughness: 0.7, scan: 'cast-stone', bake: { keep: 0.15, density: 0.6 } }, [1.2, 0.6, 0.4, 0.5]),
  coping: X({ color: 0xbdb7ac, roughness: 0.6, scan: 'granite', bake: { keep: 0.2, density: 1.2 } }, [1.5, 1.5, 0.4, 0]),
  kerb: X({ color: 0x34363a, roughness: 0.5, scan: 'granite', ...trim }),
  paving: C(K.ground, { color: 0xa8a398, roughness: 0.68, variation: 0.15, scan: 'granite', scanScale: 2.4, scanStrength: 0.8, bake: { keep: 0.2, density: 0.8 } }),
  water: C(K.water, { color: 0x10181a, roughness: 0.08, variation: 0, grime: 0, wet: 0 }),
  lily: C(K.pad, { color: 0xffffff, roughness: 0.7, variation: 0, grime: 0, wet: 0.3 }),
  stem: X({ color: 0x4a5a2a, roughness: 0.8, ...trim }),
  lilyBed: C(K.base, { color: 0x44592a, pattern: 'foliage', cell: [0.6, 0.6], roughness: 0.92, wet: 0 }),
  bloom: lamp(0xffe0f0, 0.05, 0, 0xffffff),
  // Distant stand-ins for the glazing.
  glass: C(K.lobby, { color: 0x4c5f68, color2: 0x3a4044, pattern: 'trigrid', cell: [2.4, 2.4], fill: [0.95, 0.96], reflect: 0.6, variation: 0.25, relief: 0.4 }),
  glassRoof: C(K.lobbyRoof, { color: 0x4a5c66, color2: 0x3a4044, pattern: 'trigrid', cell: [2.4, 2.4], fill: [0.94, 0.94], reflect: 0.6, variation: 0.3, relief: 0.4 }),
  liftGlass: C(K.shaft, { color: 0x3e4c55, color2: 0x3a4044, pattern: 'curtain', coated: true, cell: [2.9, 2.8], fill: [0.96, 0.97], reflect: 0.6 }),
  clear: G(0x9cc4bc, 0.18, 0.1),
  clearRoof: G(0x9cb4bc, 0.26, 0.18),
  clearCore: G(0xa4b4b4, 0.16, 0.1),
  balustrade: G(0xa8c0c0, 0.06, 0.06),
  glassDark: X({ color: 0x2e3438, roughness: 0.3, metalness: 0.3, ...trim }),
  mullion: X({ color: 0x2c3033, roughness: 0.4, metalness: 0.4, ...trim }),
  white: X({ color: 0xd6d6d0, roughness: 0.45, metalness: 0.1, ...metal, ...trim }),
  stair: X({ color: 0xc8c8c2, roughness: 0.5, metalness: 0.15, ...metal, bake: { keep: 0.2, density: 1.2 } }),
  tread: X({ color: 0x8c8c88, roughness: 0.6, metalness: 0.3, scan: 'metal-brushed', ...trim }),
  rail: X({ color: 0xaeb2b4, roughness: 0.38, metalness: 0.7, ...trim }),
  timber: X({ color: 0x7a5236, roughness: 0.6, scan: 'timber', ...trim }),
  paint: X({ color: 0xffffff, roughness: 0.5, ...trim }),
  soil: X({ color: 0x3a3226, roughness: 1, pattern: 'foliage', cell: [0.25, 0.25], ...trim }),
  lamp: lamp(0xffc98a, 2.6, 0, 0x8a8078),
  strip: lamp(0xffd7a8, 0.8, 0, 0x6a645c),
  letter: lamp(0xfff0dc, 1.5, 0, 0xe4e2dc),
  signLetter: lamp(0xf4f6ff, 2.6, 0, 0xf0eee8),
  letterSide: X({ color: 0xc4c4c0, roughness: 0.35, metalness: 0.4, ...trim }),

  inFloor: room(0xa09a90, { scan: 'granite', roughness: 0.42 }, 1.1, 1.2, 0.9),
  inSteel: room(0xd4d8d8, { roughness: 0.5, ...metal }, 1.1, 0, 0.8),
  inWall: room(0xa8a8a4, { scan: 'render' }, 0.85, 0, 0.9),
  inCore: room(0x9a8c78, { scan: 'concrete' }, 0.6, 1.5, 0.9),
  inWood: room(0x8a6444, { scan: 'timber' }),
  inDark: room(0x303236, { roughness: 0.5 }),
  inPaint: room(0xffffff, { roughness: 0.45 }, 0.9),
  inLamp: lamp(0xe4eeff, 4, 1.2),
  inWarm: lamp(0xffc890, 4, 1.5),
  art: C(K.art, { color: 0x202020, roughness: 0.4, variation: 0, wet: 0 }),
};
