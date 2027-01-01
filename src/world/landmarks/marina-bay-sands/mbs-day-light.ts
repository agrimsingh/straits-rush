// Daylight on the SkyPark deck, laid into the photographic skin of deckphoto.ts.
// Weathered chevron timber with firm sun and shade, glazing that mirrors sky and planting,
// and pale panelled lift cores. Off at night and in the wet.
import { CLUSTERS } from './garden';
import { CORES, GARDEN_E, GARDEN_W, LEN, PAV_H, PAV_SW, PAVILIONS, POOL0, POOL1, POOL_IN, STRIP_W, stripD } from './layout';

const f = (v: number) => v.toFixed(3);
const [C0, C1] = CORES;
const [PA, PB] = PAVILIONS;
const HALF = STRIP_W / 2, EDGE = 4.6;

const KNOTS = [0, 20, 50, 100, 130, 180, 210, 260, 300, LEN];
const STRIP = KNOTS.slice(1).map((b, i) => {
  const a = KNOTS[i];
  const seg = `mix(${f(stripD(a))}, ${f(stripD(b))}, clamp((s - ${f(a)}) / ${f(b - a)}, 0.0, 1.0))`;
  return i < KNOTS.length - 2 ? `  if (s < ${f(b)}) return ${seg};` : `  return ${seg};`;
}).join('\n');
const spans = (list: [number, number, ...unknown[]][]) => list.map(([a, b]) => `dlSpan(s, ${f(a)}, ${f(b)})`).reduce((x, y) => `min(${x}, ${y})`);
const coreBox = (c: { s: number; d: number }) => `dlBox(a, vec2(${f(c.s)}, ${f(c.d)}), vec2(9.5, 4.0))`;

export const DAY_LIGHT_PARS = /* glsl */`
float dlK = 0.0;
int dlM = 0;
vec3 dlA = vec3(0.0), dlC = vec3(0.0), dlNw = vec3(0.0, 1.0, 0.0);
float dlOcc = 1.0, dlH = 0.0;
vec2 dlArc = vec2(0.0), dlE = vec2(1.0, 0.0);
// Mean colour and luminance of the timber photograph.
const vec3 DL_WOOD = vec3(1.208, 0.957, 0.808);
const float DL_WL = 0.1297;

vec3 dlEnv(vec3 d, float r) {
#if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
  return textureLod(envMap, envMapRotation * d, roughnessToMip(r)).rgb * envMapIntensity;
#else
  return mix(vec3(0.7, 0.77, 0.85), vec3(0.3, 0.45, 0.7), sqrt(max(d.y, 0.0))) * 0.6;
#endif
}
#ifdef SR_LIT
// Display-referred linear colour to scene radiance and back.
vec3 dlScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 / max(srExposure, 0.5);
}
vec3 dlShow(vec3 c) { vec3 x = pow(max(c, 0.0) * max(srExposure, 0.5) / 1.08, vec3(1.45)); return x / (0.3334 + 0.9927 * x); }
#endif
float dlStrip(float s) {
${STRIP}
}
float dlBox(vec2 p, vec2 c, vec2 h) { vec2 q = abs(p - c) - h; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
float dlSpan(float s, float a, float b) { return max(a - s, s - b); }
// Distance over the deck to the nearest building and to the nearest bed.
vec2 dlNear(vec2 a, float c) {
  float s = a.x, d = a.y;
  float tall = min(${coreBox(C0)}, ${coreBox(C1)});
  tall = min(tall, max(max(${spans(PAVILIONS)}, c + ${f(HALF + 3.2)} - d), d - 17.9));
  tall = min(tall, max(dlSpan(s, ${f(PAV_SW[0])}, ${f(PAV_SW[1])}), d - (c - ${f(HALF + 3.2)})));
  float low = max(dlSpan(s, ${f(GARDEN_E[0])}, ${f(GARDEN_E[1])}), c + ${f(HALF + 2)} - d);
  low = min(low, max(${spans([[POOL1 + 1.5, C1.s - 10.5], GARDEN_W, [57.8, POOL0 - 1]])}, d - (c - ${f(HALF + 2)})));
  low = min(low, max(${spans(CLUSTERS.map((k) => [k - 1.5, k + 9.5]))}, abs(d - ${f(POOL_IN + 2.6)}) - 0.7));
  return vec2(max(tall, 0.0), max(low, 0.0));
}
// Filtered coverage of a joint of half width g at every whole x.
float dlGap(float x, float g, float w) {
  w = max(w, 1e-3);
  vec2 s = vec2(x + g) + vec2(-0.5, 0.5) * w;
  vec2 i = floor(s) * 2.0 * g + min(fract(s), 2.0 * g);
  return clamp((i.y - i.x) / w, 0.0, 1.0);
}
float dlLine(float x, float c, float g, float w) { w = max(w, 1e-3); return clamp((min(x + 0.5 * w, c + g) - max(x - 0.5 * w, c - g)) / w, 0.0, 1.0); }
// Timber around 1.0. m.x runs along the boards, m.y across them, in metres.
vec3 dlWood(vec2 m, vec2 dx, vec2 dy) {
  const float sc = 0.15 / 0.14;
  vec2 k = sc / vec2(14.0, 9.6);
  vec2 t = m * k;
  t.x += lmH(vec2(floor(m.y * sc / 1.2), 3.0));
  vec3 c = textureGrad(uSpWood, t, dx * k, dy * k).rgb / DL_WL;
  float rel = lmLum(c);
  float g = max(1.0 + (rel - 1.0) * (rel > 1.0 ? 0.9 : 1.1), 0.15);
  vec3 hue = mix(DL_WOOD, c / max(rel, 0.05), 0.6);
  // Each board weathers on its own; groups of boards keep some of it at a distance.
  float row = floor(m.y * sc / 0.15), wy = (abs(dx.y) + abs(dy.y)) * sc / 0.15;
  float along = lmN(vec2(m.x / 2.2 + lmH(vec2(row, 2.0)) * 90.0, row * 3.7));
  float grp = lmN(vec2(m.x / 4.0, m.y / 0.9) + 31.0);
  float w = (along - 0.5) * (1.0 - smoothstep(0.8, 2.4, wy)) + (grp - 0.5) * 0.7 * (1.0 - smoothstep(3.0, 8.0, wy));
  g *= 1.0 + w * 0.28;
  return mix(vec3(1.0), hue, 1.0 - w * 0.8) * g;
}
`;

export const DAY_LIGHT_CODE = /* glsl */`
#ifdef SR_LIT
if (srBound && vLmInfo.z > -99.0)
  dlK = (1.0 - smoothstep(0.0, 0.3, uLmNight)) * smoothstep(0.08, 0.3, srSunDir.y) * (1.0 - smoothstep(0.1, 0.6, max(srWetness, srRain)));
#endif
if (dlK > 0.0) {
  vec2 E = normalize(vLmWorld.xz - spCentre), Nn = vec2(E.y, -E.x);
  dlM = mode; dlArc = arc; dlH = h; dlNw = N; dlE = E;
  float c0 = dlStrip(arc.x);
  float fs = abs(ax.x) + abs(ay.x), fa = abs(ax.y) + abs(ay.y), fy = abs(wx.y) + abs(wy.y);
  vec2 n2 = vec2(dot(N.xz, Nn), dot(N.xz, E));
  bool along = abs(n2.y) > abs(n2.x);
  float cs = arc.x < 150.0 ? ${f(C0.s)} : ${f(C1.s)};
  float fx = along ? fs : fa;
  if (mode <= 2) {
    // Chevron boards meet down the middle of the walk, between lengthwise borders.
    float rel = mode == 1 ? uv.y : arc.y - c0, a = abs(rel);
    float side = rel < 0.0 ? -1.0 : 1.0;
    float ang = 0.85 * side, off = side * 9.0, tone = 1.0, seam = dlLine(rel, 0.0, 0.012, fa);
    if (a >= ${f(HALF)}) { ang = 1.5708; off = 40.0; seam = 0.0; }
    else if (a > ${f(EDGE)}) { ang = 0.0; off = 17.0; tone = 0.85; seam = 0.0; }
    seam = max(seam, max(dlLine(a, ${f(EDGE)}, 0.015, fa), dlLine(a, ${f(HALF)}, 0.015, fa)));
    vec2 bd = vec2(cos(ang), sin(ang));
    mat2 R = mat2(bd.x, -bd.y, bd.y, bd.x);
    vec3 w = dlWood(R * vec2(arc.x, rel) + off, R * ax, R * ay) * tone * (1.0 - 0.6 * seam);
    float mac = lmN(arc * vec2(0.06, 0.25)) * 0.65 + lmN(arc * vec2(0.35, 0.7) + 7.0) * 0.35;
    w *= 1.0 + (mac - 0.5) * 0.18;
    dlC = w;
    col = mix(col, w * DL_WL, dlK);
    // Contact shade at the foot of buildings, beds and the track kerb.
    vec2 nr = dlNear(arc, c0);
    dlOcc = (1.0 - 0.4 * exp(-nr.x / 2.5)) * (1.0 - 0.4 * exp(-nr.y / 0.8)) * (1.0 - 0.25 * exp(-abs(a - ${f(HALF)}) / 0.35));
    dlA = vec3(Nn * bd.x + E * bd.y, lmLum(w));
  } else if (mode == 3) {
    float t = uLmTime * 0.25;
    vec3 w1 = spTile(uSpPool, arc + vec2(t, 0.0), vec2(5.0, 3.0), ax, ay), w2 = spTile(uSpPool, arc + vec2(3.1, -t), vec2(8.0, 5.0), ax, ay);
    vec2 sl = (vec2(w1.g, w2.g) - 0.144) * 0.8;
    vec2 wd = Nn * sl.x + E * sl.y;
    dlNw = normalize(vec3(wd.x, 1.0, wd.y));
    dlC = col * 4.0;
  } else if (mode == 4) {
    vec3 V = normalize(cameraPosition - vLmWorld);
    bool core = abs(arc.x - cs) < 10.0 && arc.y < -6.5 && arc.y > -15.5;
    float top = core ? 3.4 : ${f(PAV_H)};
    // Bays follow the columns of each building.
    float x, bw, seed;
    if (core) {
      if (along) { x = arc.x - cs + 9.5; bw = 3.8; } else { x = arc.y + 15.0; bw = 4.0; }
      seed = floor(cs) + (along ? 7.0 : 13.0) + ((along ? n2.y : n2.x) > 0.0 ? 3.0 : 0.0);
    } else {
      vec2 sp = arc.x > 200.0 ? vec2(${f(PB[0])}, ${f(PB[1])}) : arc.y < c0 ? vec2(${f(PAV_SW[0])}, ${f(PAV_SW[1])}) : vec2(${f(PA[0])}, ${f(PA[1])});
      if (along) { x = arc.x - sp.x; bw = (sp.y - sp.x) / max(1.0, floor((sp.y - sp.x) / 6.0 + 0.5)); }
      else { x = arc.y + 40.0; bw = 6.0; }
      seed = sp.x + sp.y + (along ? 0.0 : (n2.x > 0.0 ? 5.0 : 9.0));
    }
    vec2 v2 = vec2(dot(V.xz, Nn), dot(V.xz, E));
    float vt = along ? v2.x : v2.y, vn = max(along ? abs(v2.y) : abs(v2.x), 0.3);
    float bay = floor(x / bw), hb = lmH(vec2(bay + 3.0, seed));
    float pw = bw / (core ? 3.0 : 4.0);
    float hp = lmH(vec2(floor(x / pw), seed + 3.0));
    // The room stands behind the glass; each bay shows another stretch of it.
    float par = clamp(-vt / vn, -3.0, 3.0) * 0.35;
    float u = (x - bay * bw + par) / bw * (core ? 0.65 : 1.0) * (hb < 0.5 ? -1.0 : 1.0) + floor(fract(hb * 7.13) * 4.0) * 0.25 + 0.03;
    vec3 room = textureGrad(uSpCafe, vec2(u, clamp(h / top, 0.03, 0.97)), vec2(fx / 6.0, 0.0), vec2(0.0, fy / top)).rgb;
    dlC = room * (0.7 + 0.55 * fract(hb * 5.7)) * (core ? 0.75 : 1.0);
    // Panes sit a little out of true.
    dlNw = normalize(N + vec3(-N.z, 0.0, N.x) * (hp - 0.5) * 0.04 + vec3(0.0, (fract(hp * 9.1) - 0.5) * 0.04 + 0.08, 0.0));
    dlA = vec3(core ? dlGap(x / pw, 0.035 / pw, fx / pw) : 0.0, h / top, 0.0);
    col = mix(col, vec3(0.03), dlK);
  } else if (mode == 5) {
    vec3 c = col;
    if (lmU0.z > 0.0 && abs(N.y) < 0.5) {
      // Calm panel faces with crisp joints on the lift cores.
      const vec2 ps = vec2(2.5, 1.24);
      vec2 pq = vec2(along ? arc.x - cs : arc.y - ${f(C0.d)}, h - 3.8) / ps;
      float j = max(dlGap(pq.x, 0.015 / ps.x, fx / ps.x), dlGap(pq.y, 0.015 / ps.y, fy / ps.y));
      float pid = lmH(floor(pq) + 2.0 + (along ? 0.0 : 17.0));
      c = mix(vec3(0.48), col, 0.35) * (1.0 - 0.6 * j) * (1.0 + (pid - 0.5) * 0.1);
      dlA = vec3(1.0, pid, 0.0);
    }
    col = mix(col, c * 1.1, dlK);
    emit = mix(emit, col * 0.06 * lmDisplay(), dlK);
  } else if (mode == 6) {
    col = mix(col, mix(vec3(lmLum(col)), col, 0.75) * 0.85, dlK);
    dlOcc = 1.0 - 0.35 * (1.0 - smoothstep(0.0, 0.45, h)) * (1.0 - abs(N.y));
  } else if (mode == 8) {
    col = mix(col, mix(vec3(lmLum(col)), col, 0.85) * 0.9, dlK);
    dlOcc = 1.0 - 0.45 * smoothstep(2.4, 4.0, h) - 0.25 * (1.0 - smoothstep(0.0, 0.5, h));
  }
}
`;

export const DAY_LIGHT_LIT = /* glsl */`
#ifdef SR_LIT
if (dlK > 0.0) {
  vec3 alb = max(material.diffuseContribution, vec3(2e-3));
  vec3 D0 = reflectedLight.directDiffuse, I0 = reflectedLight.indirectDiffuse;
  vec3 S0 = reflectedLight.directSpecular, S1 = reflectedLight.indirectSpecular, E0 = totalEmissiveRadiance;
  vec3 D = D0, I = I0, SD = S0, SI = S1, EM = E0;
  vec3 V = normalize(cameraPosition - vLmWorld);
  vec3 key = srLightColor * srLightIntensity * 0.3183;
  float clear = 1.0 - smoothstep(0.15, 0.75, srOvercast);
  float ndl = max(dot(lmWorldN, srLightDir), 0.0);
  // Share of the sun that reaches this point, read back from the lit result.
  float vis = ndl > 0.02 ? clamp(lmLum(D0) / max(lmLum(alb * key) * ndl, 1e-5) * 1.1, 0.0, 1.0) : 0.0;
  if (dlM <= 2) {
    const float lit = 0.17;
    vec3 shd = mix(vec3(1.0), vec3(0.86, 1.0, 1.22), 0.6) * 0.04;
    vec3 L = mix(shd * dlOcc, vec3(1.04, 1.0, 0.95) * lit * mix(1.0, dlOcc, 0.4), vis);
    L = mix(vec3(lit * 0.6) * dlOcc, L, clear);
    vec3 o = dlC * L;
    // Sheen of worn timber, stronger where the grain runs toward the eye.
    float F = 0.04 + 0.96 * pow(1.0 - max(V.y, 0.0), 5.0);
    float an = mix(1.0, mix(0.5, 1.5, abs(dot(normalize(V.xz + 1e-5), dlA.xy))), 0.6);
    vec3 sky = dlShow(dlEnv(reflect(-V, vec3(0.0, 1.0, 0.0)), 0.5));
    o += sky * min(F, 0.6) * 0.25 * an * clamp(dlA.z, 0.3, 1.5) * mix(0.35, 1.0, vis) * dlOcc;
    // One chroma on every board, so the camera's ground metering treats the whole deck alike.
    vec3 e = pow(max(o, 0.0), vec3(1.0 / 2.2));
    vec3 own = dlC / max(lmLum(dlC), 0.05) - 1.0;
    vec3 dv = vec3(0.5, -0.05, -0.5) * 0.075 * (1.0 + 0.3 * clamp((own.r - own.b) / 0.4 - 1.0, -0.5, 0.5));
    dv = mix(vec3(-0.0075, 0.0, 0.0125), dv - lmLum(dv), vis);
    o = pow(max(lmLum(e) + dv, 0.0), vec3(2.2));
    D = vec3(0.0); I = dlScene(o); SD = vec3(0.0); SI = vec3(0.0); EM = vec3(0.0);
  } else if (dlM == 3) {
    vec3 R = reflect(-V, dlNw); R.y = max(abs(R.y), 0.02);
    float F = 0.1 + 0.9 * pow(1.0 - max(dot(dlNw, V), 0.0), 5.0);
    vec3 sky = dlShow(dlEnv(normalize(R), 0.1)) * 1.1;
    vec3 body = mix(vec3(lmLum(dlC)), dlC, 0.7) * mix(0.5, 1.0, vis);
    D = vec3(0.0); I = dlScene(mix(body, sky, F)); SI = vec3(0.0); EM = vec3(0.0);
  } else if (dlM == 4) {
    vec3 R = reflect(-V, dlNw);
    float F = min(0.1 + 0.9 * pow(1.0 - max(dot(lmWorldN, V), 0.0), 4.0), 0.9);
    vec3 Ra = vec3(dot(R.xz, vec2(dlE.y, -dlE.x)), dot(R.xz, dlE), R.y);
    vec3 sky = dlShow(dlEnv(normalize(vec3(R.x, max(R.y, 0.03), R.z)), 0.04)) * 1.3;
    // Planting on the far side of the deck, as a plane along the arc.
    float far = dlStrip(dlArc.x) + (Ra.y > 0.0 ? 10.0 : -10.0);
    float tt = clamp((far - dlArc.y) / (abs(Ra.y) < 0.05 ? 0.05 * sign(Ra.y + 1e-4) : Ra.y), 4.0, 80.0);
    float hx = dlArc.x + Ra.x * tt, hy = dlH + Ra.z * tt;
    float fl = mix(0.45, 1.0, clamp(dot(-lmWorldN, srLightDir) * 2.0 + 0.3, 0.0, 1.0)) * mix(0.6, 1.0, clear);
    float hedge = 1.6 + 1.4 * lmN(vec2(hx * 0.35, 1.0));
    float ph = lmH(vec2(floor(hx / 5.0), 2.0));
    float px = (fract(hx / 5.0) - 0.5) * 5.0 + (ph - 0.5) * 2.0;
    float ptop = 7.0 + 4.0 * fract(ph * 7.0);
    float trunk = (1.0 - smoothstep(0.1, 0.3, abs(px))) * step(hy, ptop);
    vec2 cq = vec2(px, (hy - ptop + 0.6) * 1.6);
    float crown = 1.0 - smoothstep(1.6, 2.6, length(cq) + 0.8 * lmN(vec2(hx * 2.0, hy * 2.0)));
    float cov = max(1.0 - smoothstep(hedge - 0.3, hedge + 0.3, hy), max(trunk, crown) * step(0.35, ph) * (1.0 - smoothstep(30.0, 70.0, tt))) * 0.85;
    vec3 trees = vec3(0.035, 0.06, 0.025) * (0.5 + 1.2 * lmN(vec2(hx * 1.7, hy * 1.7))) * fl * 1.6;
    vec2 gp = dlArc + Ra.xy * min(dlH / max(-Ra.z, 0.01), 80.0);
    vec3 deck = vec3(0.16, 0.14, 0.12) * (0.8 + 0.4 * lmN(gp * 0.3)) * mix(0.6, 1.0, clear);
    vec3 env = mix(mix(sky, trees, cov), deck, 1.0 - smoothstep(-0.1, 0.1, hy));
    vec3 room = pow(max(mix(vec3(lmLum(dlC)), dlC, 0.95), 0.0) / 0.16, vec3(1.4)) * 0.16;
    room *= mix(1.0, 0.55, smoothstep(0.45, 1.0, dlA.y));
    vec3 o = mix(room * (1.0 - F) + env * F * vec3(0.93, 1.0, 1.02), vec3(0.03) + 0.1 * vis, dlA.x);
    D = vec3(0.0); I = dlScene(o); SI = vec3(0.0); EM = vec3(0.0);
  } else if (dlM == 5) {
    D *= mix(1.0, 1.1, clear);
    float vert = 1.0 - abs(lmWorldN.y);
    // Sun thrown back up off the deck, and a little form between faces turned away from it.
    float bounce = 0.25 * vert * mix(1.0, 0.6, smoothstep(0.0, 10.0, dlH)) * clear;
    float turn = 0.5 + 0.5 * dot(normalize(lmWorldN.xz + 1e-5), normalize(srLightDir.xz + 1e-5));
    I = I * mix(1.0, mix(0.85, 1.15, turn), vert) + alb * key * vec3(1.04, 1.0, 0.96) * bounce * (1.0 - smoothstep(0.05, 0.4, ndl));
    if (dlA.x > 0.0) {
      I *= mix(0.75, 1.0, smoothstep(3.8, 5.0, dlH));
      // Satin metal panels catch a little sky.
      SI = dlEnv(reflect(-V, normalize(lmWorldN + vec3(0.0, (dlA.y - 0.5) * 0.08, 0.0))), 0.35) * 0.06;
    }
  } else {
    D *= mix(1.0, 1.15, clear) * mix(1.0, dlOcc, 0.5);
    I *= mix(1.0, 0.85, clear) * dlOcc;
  }
  reflectedLight.directDiffuse = mix(D0, D, dlK);
  reflectedLight.indirectDiffuse = mix(I0, I, dlK);
  reflectedLight.directSpecular = mix(S0, SD, dlK);
  reflectedLight.indirectSpecular = mix(S1, SI, dlK);
  totalEmissiveRadiance = mix(E0, EM, dlK);
}
#endif
`;
