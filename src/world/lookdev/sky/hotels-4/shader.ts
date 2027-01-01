// Surfaces of the NS Square works, spliced into a copy of the shared building shader so they take the
// same daylight, probes and exposure as the city around them. Night light comes from placed work lamps.
import { FRAMES } from './parts';
import { KIND, S } from './pen';
import { LAMPS, ZONES } from './site';

const f = (n: number) => n.toFixed(3);
const defs = Object.entries(S).map(([k, v]) => `#define NS_${k} ${v}`).join('\n');
const NL = LAMPS.length, NZ = ZONES.length;

export const NS_PARS = /* glsl */ `
${defs}
uniform vec4 nsK; // work light gain, ambient fill, lit share of bays, inverse exposure
uniform vec4 nsD; // circuit spill, crane light, lamp gain, albedo gain
uniform vec4 nsE; // day fill, filter width, interior tone, rolloff

const vec4 NS_L[${NL}] = vec4[${NL}](${LAMPS.map(([x, h, z, r]) => `vec4(${f(x)}, ${f(h)}, ${f(z)}, ${f(r)})`).join(',')});
const vec2 NS_I[${NL}] = vec2[${NL}](${LAMPS.map((l) => `vec2(${f(l[4])}, ${f(l[5])})`).join(',')});
const vec3 NS_ZC[${NZ}] = vec3[${NZ}](${ZONES.map((z) => `vec3(${f(z[0])}, ${f(z[1])}, ${f(z[2])})`).join(',')});
const vec3 NS_ZH[${NZ}] = vec3[${NZ}](${ZONES.map((z) => `vec3(${f(z[3])}, ${f(z[4])}, ${f(z[5])})`).join(',')});
const vec2 NS_ZI[${NZ}] = vec2[${NZ}](${ZONES.map((z) => `vec2(${f(z[6])}, ${f(z[7])})`).join(',')});
const vec2 NS_F[${FRAMES.length}] = vec2[${FRAMES.length}](${FRAMES.map(([a, b]) => `vec2(${f(a)}, ${f(b)})`).join(',')});

float nsInt(float x, float a, float b) { return floor(x) * (b - a) + clamp(fract(x) - a, 0.0, b - a); }
// Exact box filter of a periodic interval.
float nsPer(float x, float a, float b, float px) {
  float w = clamp(px * (nsE.y + 0.6 * smoothstep(0.3, 0.7, px)), 1e-3, 1.5);
  return (nsInt(x + w, a, b) - nsInt(x - w, a, b)) / (2.0 * w);
}
float nsBar(float x, float hw, float px) { return nsPer(x + hw, 0.0, 2.0 * hw, px); }
float nsIn(float x, float a, float b, float px) { return bPulse(x, a, b, max(px * 0.5, 0.005)); }
float nsH(vec2 c, float s) { return bH(c + vec2(s * 7.31, s * 3.17)); }
vec3 nsCol(float warm) { return mix(vec3(0.9, 0.97, 1.08), vec3(1.12, 0.95, 0.76), warm); }

// Pools of light from the work lamps, plus spill from the circuit lighting on Raffles Avenue.
vec3 nsWork(vec3 p, vec3 n, float wrap) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${NL}; i++) {
    vec3 d = NS_L[i].xyz - p;
    float r = NS_L[i].w, d2 = dot(d, d);
    if (d2 < r * r * 1.2) {
      float l = sqrt(d2);
      float q = d2 / (r * r);
      float fall = 2.6 / (1.0 + q * 22.0) * (1.0 - smoothstep(0.25, 1.2, q));
      float nd = clamp((dot(n, d / max(l, 0.01)) + wrap) / (1.0 + wrap), 0.0, 1.0);
      sum += nsCol(NS_I[i].y) * NS_I[i].x * fall * nd;
    }
  }
  // circuit truss along the avenue
  float road = -738.0 + (p.x - 700.0) * 0.04;
  float dz = max(p.z - road, 0.0);
  float sp = exp(-dz / 24.0) * exp(-max(p.y - 10.0, 0.0) / 12.0) * clamp(0.3 - n.z * 0.8 + n.y * 0.3, 0.0, 1.0);
  sp *= 0.55 + 0.45 * sin(p.x * 0.21 + sin(p.x * 0.05) * 2.0);
  return sum * nsK.x + vec3(0.95, 0.98, 1.04) * sp * nsD.x;
}

// Temporary fittings strung through a few runs of the open frames, one storey each.
// n is the receiving normal; pass a zero normal for an undirected level.
vec3 nsZone(vec3 p, vec3 n) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${NZ}; i++) {
    vec3 c = NS_ZC[i], h = NS_ZH[i], o = p - c;
    if (abs(o.y) < h.y + 0.4 && abs(o.x) < h.x + 4.0 && abs(o.z) < h.z + 4.0) {
      bool alongX = h.x > h.z;
      float L = alongX ? h.x : h.z, u = alongX ? o.x : o.z;
      float cnt = max(1.0, floor(L * 2.0 / 8.0 + 0.5)), pitch = L * 2.0 / cnt;
      float k0 = floor((u + L) / pitch);
      float acc = 0.0;
      for (int j = -1; j <= 1; j++) {
        float k = k0 + float(j);
        if (k < 0.0 || k >= cnt) continue;
        float fu = -L + (k + 0.5) * pitch;
        vec3 fp = c + vec3(alongX ? fu : 0.0, h.y * 0.55, alongX ? 0.0 : fu);
        vec3 d = fp - p;
        float d2 = dot(d, d);
        float nd = dot(n, n) < 0.5 ? 1.0 : clamp(dot(n, d / sqrt(max(d2, 0.01))) * 0.75 + 0.3, 0.0, 1.0);
        float w = 0.25 + 1.35 * bH(vec2(k, float(i) * 3.0));
        acc += w * nd * 30.0 / (d2 * 2.4 + 6.0);
      }
      vec2 e = max(abs(o.xz) - h.xz, 0.0);
      sum += nsCol(NS_ZI[i].y) * NS_ZI[i].x * acc * (1.0 - smoothstep(0.0, 4.0, max(e.x, e.y)));
    }
  }
  return sum;
}

// Grain of the shared concrete surface.
float nsGrain(vec2 uv, vec2 dx, vec2 dy, float tile) {
  return textureGrad(bDetail, vec3(uv / tile, 0.0), dx / tile, dy / tile).b * 2.0;
}

// Falsework: standards, ledgers and cross braces. Returns coverage.
float nsGrid(vec2 q, vec2 px, float heavy) {
  vec2 c = vec2(1.2, 1.5);
  vec2 g = q / c, w = px / c;
  float v = nsBar(g.x, 0.07 * heavy, w.x), h = nsBar(g.y, 0.05 * heavy, w.y);
  float m = nsBar(g.x / 5.0, 0.03, w.x / 5.0);
  vec2 b = q / vec2(6.0, 6.0);
  float bw = max(px.x, px.y) / 6.0;
  float on = step(0.5, bH(floor(b) + 3.0));
  float br = max(nsBar(b.x + b.y, 0.018, bw * 1.4), nsBar(b.x - b.y, 0.018, bw * 1.4)) * on;
  return clamp(max(max(v, h), max(m, br)), 0.0, 1.0);
}

vec3 nsMural(vec2 q, float px) {
  // Original abstract panels: flowing bands, suns, foliage and a low skyline on a pale ground.
  float W = 12.0, id = floor(q.x / W);
  vec2 p = vec2(q.x - id * W, q.y);
  vec3 r = bH3(vec2(id, 5.0));
  vec3 pal[6] = vec3[6](vec3(0.55, 0.1, 0.08), vec3(0.07, 0.26, 0.14), vec3(0.07, 0.18, 0.42), vec3(0.7, 0.45, 0.1), vec3(0.55, 0.24, 0.3), vec3(0.08, 0.34, 0.36));
  int k = int(r.x * 6.0);
  vec3 c0 = pal[k], c1 = pal[(k + 1) % 6], c2 = pal[(k + 3) % 6], c3 = pal[(k + 4) % 6];
  vec3 ground = vec3(0.66, 0.66, 0.64);
  float e = max(px, 0.01);
  vec3 c = mix(ground, c2, 0.08 + 0.18 * smoothstep(1.0, 3.2, p.y));
  // sun
  vec2 o = p - vec2(2.5 + r.z * 7.0, 1.9);
  float rad = length(o);
  c = mix(c, c3 * 1.1, smoothstep(0.95 + e, 0.95 - e, rad));
  c = mix(c, c0, smoothstep(0.08 + e, 0.08 - e, abs(rad - 1.25)) * 0.8);
  // layered hills
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float hgt = 1.7 - fi * 0.45 + 0.35 * sin(p.x * (0.5 + 0.3 * fi) + r.y * 6.0 + fi * 2.0) + 0.12 * sin(p.x * 1.9 + fi);
    vec3 hc = i == 0 ? mix(c1, ground, 0.25) : i == 1 ? c1 * 1.15 : c2;
    c = mix(c, hc, smoothstep(e, -e, p.y - hgt));
  }
  // ribbon
  float wave = 1.6 + 0.7 * sin(p.x * 0.55 + r.y * 6.0);
  float rib = abs(p.y - wave);
  c = mix(c, c0 * 1.15, smoothstep(0.3 + e, 0.3 - e, rib));
  c = mix(c, c3, smoothstep(0.08 + e, 0.08 - e, abs(p.y - wave - 0.45)));
  // skyline
  float bi = floor(p.x / 0.7), bh = 0.6 + 1.5 * bH(vec2(bi, id));
  float blk = step(p.y, bh) * step(0.55, bH(vec2(floor(p.x / 4.0), id + 9.0)));
  vec3 bc = mix(c2, c0, step(0.6, bH(vec2(bi, id + 2.0)))) * (0.8 + 0.3 * bH(vec2(bi, id + 4.0)));
  bc *= 0.8 + 0.3 * step(0.55, fract(p.y * 3.5)) * step(0.3, fract(p.x / 0.35));
  c = mix(c, bc, blk);
  // foliage clusters
  vec2 lq = p * 2.2; vec2 li = floor(lq); vec2 lf = fract(lq) - 0.5;
  float cl = step(0.62, bH(floor(p / vec2(3.0, 1.8)) + id * 7.0));
  float ang = bH(li + id) * 6.28;
  lf = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * lf;
  float leaf = smoothstep(0.45, 0.35, length(lf * vec2(1.0, 2.2))) * cl * step(0.3, bH(li + id * 3.0));
  c = mix(c, pal[1] * (0.8 + 0.6 * bH(li + 4.0)), leaf);
  float frame = step(0.3, p.x) * step(p.x, W - 0.3) * step(0.35, p.y) * step(p.y, 3.2);
  c = mix(ground, c, frame);
  return mix(c, mix(vec3(0.5), c1, 0.4), smoothstep(0.15, 0.6, px));
}
`;

export const NS_MAIN = /* glsl */ `
if (kind == ${KIND}) {
  int st = int(vBKind.y + 0.5), aux = int(vBKind.w + 0.5);
  float gk = vBGlow / 60.0, sd = float(tag);
  float nk = smoothstep(0.1, 0.5, night);
  vec3 col = vBTint.rgb * nsD.w;
  vec3 alb = col;
  vec3 E = vec3(0.0);       // self-lit
  float recv = 1.0;         // share of work light reaching this pixel
  float wrap = 0.25;
  vec3 ln = N;              // normal used for work light
  float fw = max(pax.x, pax.y);
  vec3 P = vec3(vBWorld.x, hag, vBWorld.z);
  vec3 rd = vec3(-dot(V, T), -dot(V, Bt), max(dot(V, N), 0.08));
  vec2 sl = rd.xy / max(rd.z, 0.18);
  wallMask = 0.0;
  bo.rough = 0.85;

  if (st == NS_CONC || st == NS_CORE) {
    vec4 n1 = bNz(uv / 23.0 + sd * 0.37, dux / 23.0, duy / 23.0);
    vec4 n2 = bNz(uv / vec2(5.0, 14.0) + sd, dux / vec2(5.0, 14.0), duy / vec2(5.0, 14.0));
    alb = col * (0.8 + 0.36 * n1.r) * mix(1.0, nsGrain(uv + sd, dux, duy, 4.8), 0.9);
    if (abs(N.y) < 0.7) {
      // run-off streaks and blotches of each pour
      alb *= 1.0 - 0.28 * smoothstep(0.5, 0.95, n2.g) * (0.4 + 0.6 * n1.b);
      alb *= 0.9 + 0.2 * n2.b;
    }
    if (abs(N.y) < 0.7 && aux != 1) {
      vec2 c = vec2(4.8, 3.0);
      vec2 g = uv / c;
      float j = max(nsBar(g.x, 0.008, pax.x / c.x), nsBar(g.y, 0.014, pax.y / c.y));
      float tone = mix(1.0, 0.86 + 0.24 * nsH(floor(g), sd), bRes(fw / 3.0));
      alb *= tone * (1.0 - 0.3 * j);
    }
    if (aux == 2) alb *= 1.0 - 0.25 * nsBar(uv.x / 2.4, 0.015, pax.x / 2.4);
    if (st == NS_CORE && abs(N.y) < 0.7) {
      vec2 c = vec2(5.0, 6.0), g = (uv + vec2(1.3, 0.5)) / c;
      float o = nsPer(g.x, 0.38, 0.62, pax.x / c.x) * nsPer(g.y, 0.1, 0.55, pax.y / c.y);
      float on = step(0.3, nsH(floor(g), sd));
      o *= mix(0.7, on, bRes(fw / 5.0));
      float lit = step(0.8, nsH(floor(g), sd + 4.0));
      alb = mix(alb, vec3(0.03), o);
      E = nsCol(0.2) * o * lit * 0.5 * nsK.x;
      recv = 1.0 - o;
    }
  } else if (st == NS_FRAME || st == NS_INNER) {
    vec2 C2 = NS_F[clamp(aux, 0, ${FRAMES.length - 1})];
    vec2 g = uv / C2, w = pax / C2, id = floor(g), p = (g - id) * C2;
    float res = bRes(max(w.x, w.y) * 1.5);
    // work lights inside a few runs of bays, more of them low down
    vec2 run = vec2(floor((id.x + floor(nsH(vec2(id.y, 1.0), sd) * 3.0)) / 2.0), id.y);
    float share = nsK.z * mix(1.5, 0.5, clamp(hag / 24.0, 0.0, 1.0));
    float lr = nsH(run, sd + 3.0);
    float lit = mix(share, step(lr, share), bRes(max(w.x, w.y)));
    vec3 lc = nsCol(nsH(run, sd + 8.0) * 0.6) * lit * (0.5 + 0.6 * nsH(run, sd + 5.0)) * nsK.x;
    if (nk > 0.0) lc += nsZone(P - N * (st == NS_INNER ? 1.0 : 4.0), vec3(0.0)) * nsK.x * 1.1;
    bool inner = st == NS_INNER;
    float slab = inner ? 0.0 : 0.9, cw = inner ? 0.0 : (aux == 3 ? 1.3 : 1.1);
    float open = inner ? 1.0 : nsPer(g.x + 0.0, cw / C2.x, 1.0, w.x) * nsPer(g.y, 0.0, 1.0 - slab / C2.y, w.y);
    // interior: floor or soffit, then a back wall
    float D = inner ? 12.0 : 12.0, H = C2.y - slab;
    float y0 = clamp(p.y, 0.0, H);
    float ty = sl.y > 0.0 ? (H - y0) / max(sl.y, 1e-3) : y0 / max(-sl.y, 1e-3);
    float tz = min(ty, D);
    vec2 hp = vec2(uv.x + sl.x * tz, y0 + sl.y * tz);
    float dk = tz / D;
    bool onBack = ty >= D, onSoffit = !onBack && sl.y > 0.0;
    float face = onBack ? 0.62 : onSoffit ? 0.6 : 0.95;
    // rows of columns receding through the floor plate
    float ic = nsBar(hp.x / C2.x + 0.5, 0.06, w.x * 1.8) * (onBack ? 1.0 : 0.0);
    float d2 = D * 0.35, d3 = D * 0.68;
    float x2 = uv.x + sl.x * d2, x3 = uv.x + sl.x * d3;
    float ic2 = nsBar(x2 / C2.x + 0.25, 0.055, w.x * 1.3) * step(d2, tz);
    float ic3 = nsBar(x3 / C2.x + 0.75, 0.05, w.x * 1.6) * step(d3, tz);
    // a shear wall closing off some bays part way in
    float d4 = D * 0.5, x4 = uv.x + sl.x * d4;
    vec2 wc = vec2(floor(x4 / C2.x), id.y);
    float wall = step(0.72, nsH(wc, sd + 21.0)) * nsPer(x4 / C2.x, 0.1, 0.75, w.x * 1.4) * step(d4, tz);
    float props = nsBar(x3 / 1.5, 0.05, pax.x / 1.2) * step(0.6, nsH(vec2(floor(x3 / 9.0), id.y), sd)) * step(d3, tz);
    float beam = onSoffit ? max(nsBar(hp.x / 4.5, 0.07, pax.x / 3.0), nsBar(tz / 4.5, 0.07, pax.y / 2.0)) : 0.0;
    vec2 mc = vec2(floor(x3 / 2.2), id.y);
    float mh = nsH(mc, sd + 11.0), y3 = y0 + sl.y * d3;
    float stuff = step(d3, tz) * step(0.6, mh) * step(y3, 0.5 + 1.5 * nsH(mc, sd + 12.0)) * res;
    // openings in the back wall
    float gapB = onBack ? nsPer(hp.x / C2.x, 0.15, 0.85, w.x * 1.8) * nsIn(hp.y, 0.0, H - 0.8, pax.y * 2.0) * step(0.35, nsH(vec2(floor(hp.x / C2.x), id.y), sd + 30.0)) : 0.0;
    vec4 gr = bNz(vec2(hp.x, hp.y + tz) / 9.0 + sd, dux / 6.0, duy / 6.0);
    float grain = 0.75 + 0.5 * gr.r;
    float shade = mix(0.8, 0.3, dk) * face * (1.0 - 0.35 * beam) * (1.0 + 0.6 * ic) * (1.0 - 0.5 * gapB) * grain;
    shade = mix(shade, 0.42 * grain, wall);
    shade = mix(0.36, shade, res);
    vec3 inA = col * shade * nsE.z * (1.0 - 0.3 * props * res);
    inA = mix(inA, mix(vec3(0.2, 0.15, 0.1), vec3(0.1, 0.16, 0.26), step(0.8, mh)) * 0.6, stuff);
    inA = mix(inA, col * 0.4 * nsE.z, ic3 * 0.7 * res);
    inA = mix(inA, col * 0.55 * nsE.z, ic2 * 0.75 * res);
    // pools under temporary lamps hung at uneven spacing
    float pitchL = 11.0;
    float lx = hp.x / pitchL + nsH(vec2(id.y, 3.0), sd) * 5.0;
    vec2 lid = vec2(floor(lx), id.y);
    vec3 lh = bH3(lid + sd * 1.7);
    vec2 lp = vec2((fract(lx) - 0.3 - 0.4 * lh.x) * pitchL, hp.y - H * 0.8);
    float lz = (tz - D * (0.3 + 0.5 * lh.y));
    float ld = dot(lp, lp) * 0.09 + lz * lz * 0.05;
    float on1 = step(0.3, lh.z);
    float pool = on1 * (0.5 + 1.6 * (lh.z - 0.3)) / (1.0 + ld * ld * 1.5 + ld);
    float tube = nsIn(hp.y, H - 1.2, H - 0.95, pax.y) * (1.0 - smoothstep(0.5, 0.9, abs(lp.x))) * (onBack ? 1.0 : 0.0) * step(0.4, lh.z);
    float tube2 = onSoffit ? (1.0 - smoothstep(0.15, 0.45, abs(lz))) * (1.0 - smoothstep(0.5, 0.9, abs(lp.x))) : 0.0;
    float surf = onBack ? (1.0 - 0.6 * gapB) * 0.9 : onSoffit ? 0.75 * (1.0 - 0.4 * beam) : 1.15;
    float lit0 = (0.07 + 1.2 * pool) * surf * grain * (1.0 - 0.4 * ic);
    lit0 = mix(lit0, (0.07 + 0.9 * pool) * grain, wall);
    lit0 *= (1.0 - 0.4 * props) * (1.0 - 0.6 * stuff);
    lit0 = mix(lit0, 0.1 + 0.35 * pool, ic3 * 0.8);
    lit0 = mix(lit0, 0.06 + 0.2 * pool, ic2 * 0.85);
    float hidden = (1.0 - ic2) * (1.0 - wall);
    vec3 inE = lc * (mix(0.35, lit0, res) + (tube + tube2) * 4.0 * res * hidden * on1);
    vec3 frA = col * (0.92 + 0.14 * nsH(id, sd + 1.0));
    if (aux == 1 && !inner) frA = mix(frA, vec3(0.2, 0.06, 0.065), nsPer(g.y, 1.0 - 1.6 / C2.y, 1.0 - 0.5 / C2.y, w.y) * step(0.5, nsH(vec2(id.y, 7.0), sd)));
    // edge netting
    float netOn = aux == 2 ? 0.6 : 0.25;
    float net = inner ? 0.0 : nsPer(g.y, 0.0, 1.4 / C2.y, w.y) * mix(netOn, step(nsH(id, sd + 2.0), netOn), res) * open;
    alb = mix(frA, inA, open);
    alb = mix(alb, vec3(0.1, 0.2, 0.38), net * 0.8);
    bo.ao *= mix(1.0, 0.55, open);
    bo.sun = mix(1.0, inner ? 0.25 : 0.3 * (1.0 - dk * res), open);
    E = inE * open * (1.0 - 0.6 * net);
    recv = mix(1.0, inner ? 0.5 : 0.45, open * (1.0 - net));
  } else if (st == NS_SLAB) {
    // surfaces inside an open frame: soffits and floors, columns, stored material
    vec4 n1 = bNz(uv / 17.0 + sd * 0.37, dux / 17.0, duy / 17.0);
    alb = col * (0.8 + 0.36 * n1.r);
    if (aux < 2) alb *= mix(1.0, nsGrain(uv + sd, dux, duy, 4.8), 0.7);
    if (aux == 1) alb *= 1.0 - 0.25 * smoothstep(0.5, 0.95, n1.g);
    if (aux == 2) alb *= 0.8 + 0.3 * nsPer(uv.y / 0.3, 0.0, 0.7, pax.y / 0.3);
    bo.ao *= aux == 1 ? 0.9 : 0.6;
    bo.sun = aux == 1 ? 0.8 : 0.35;
    recv = aux == 1 ? 1.0 : 0.55;
    wrap = 0.4;
    if (nk > 0.0) {
      vec3 z = nsZone(P + N * 0.4, N);
      E = alb * 1.9 * z * nsK.x;
    }
  } else if (st == NS_CAGE) {
    vec2 q = uv + sd * 0.7;
    vec2 c = vec2(1.2, 1.5), g = q / c;
    float tu = max(0.05, pax.x * 0.5), tv = max(0.04, pax.y * 0.5);
    vec2 e = abs(fract(g + 0.5) - 0.5) * c;
    bool on = e.x < tu * 0.5 + 0.01 || e.y < tv * 0.5 + 0.01;
    vec2 b = q / vec2(4.8, 6.0);
    float dg = abs(fract(b.x + b.y) - 0.5) * 5.0;
    if (bH(floor(b) + sd) > 0.65 && dg < max(0.05, fw * 0.5)) on = true;
    // further out the shaded core behind carries the pattern alone
    if (fw > 0.16) on = false;
    if (!on) discard;
    alb = col * (0.85 + 0.25 * bH(floor(g)));
    bo.rough = 0.5; bo.metal = 0.3; wrap = 1.0; recv = 1.4;
    if (nk > 0.0) E = alb * nsZone(P, vec3(0.0)) * 1.0 * nsK.x;
  } else if (st == NS_SCAF) {
    vec2 q = uv + sd * 1.7;
    float heavy = aux == 1 ? 1.25 : 1.1;
    float a = nsGrid(q, pax, heavy);
    float b = nsGrid(q + sl * 1.2 + vec2(0.4, 0.0), pax * 1.2, heavy);
    float c = nsGrid(q + sl * 2.6 + vec2(0.9, 0.3), pax * 1.6, heavy * 1.5);
    vec4 n1 = bNz(q / 30.0, dux / 30.0, duy / 30.0);
    // working lifts boarded every few metres
    float lift = nsPer(q.y / 6.0, 0.0, 0.06, pax.y / 6.0);
    float bay = mix(1.0, 0.82 + 0.3 * nsH(floor(q / vec2(6.0, 6.0)), sd), bRes(fw / 6.0));
    // concrete of the structure showing through the falsework
    float core = nsBar((q.x + sl.x * 4.0) / 9.0, 0.12, pax.x / 9.0);
    vec3 back = mix(vec3(0.08, 0.082, 0.085), vec3(0.2, 0.2, 0.19), core * 0.7) * (0.7 + 0.7 * n1.r) * (aux == 1 ? 0.8 : 1.0);
    alb = mix(back, col * 0.42, c);
    alb = mix(alb, col * 0.7, b);
    alb = mix(alb, col * bay, a);
    alb = mix(alb, vec3(0.24, 0.2, 0.15), lift * 0.8);
    bo.metal = 0.2 * a; bo.rough = 0.55;
    bo.ao *= mix(0.7, 1.0, a);
    bo.sun = mix(0.5, 1.0, max(a, b * 0.6));
    recv = 0.7 + 1.0 * a + 0.5 * b;
    wrap = 0.6;
    if (nk > 0.0) E += alb * nsZone(P, vec3(0.0)) * nsK.x;
  } else if (st == NS_SHEET) {
    vec2 c = aux == 1 ? vec2(2.4, 2.6) : vec2(3.2, 6.0);
    vec2 g = uv / c, id = floor(g), p = g - id, w = pax / c;
    float res = bRes(max(w.x, w.y));
    float r = nsH(id, sd);
    vec4 n1 = bNz(uv / vec2(9.0, 20.0) + sd, dux / vec2(9.0, 20.0), duy / vec2(9.0, 20.0));
    // each bay bellies between its ties
    float belly = sin(p.x * 3.1416);
    float sag = sin(clamp(p.y, 0.0, 1.0) * 3.1416);
    float fold = sin(p.x * 18.0 + n1.g * 8.0 + r * 6.0) * 0.5 * bRes(pax.x / 1.0);
    float drape = sin((p.y * 5.0 - belly * 1.5) * 3.1416) * smoothstep(0.5, 1.0, p.y) * step(0.6, r);
    float tone = mix(1.0, 0.86 + 0.24 * r, res);
    float seam = max(nsBar(g.x, 0.02, w.x), nsBar(g.y, 0.012, w.y));
    float ties = nsBar(uv.y / 2.0, 0.02, pax.y / 2.0);
    alb = col * tone * (0.85 + 0.3 * n1.r) * (1.0 - 0.3 * seam) * (1.0 - 0.12 * ties);
    alb *= mix(1.0, 0.82 + 0.22 * belly * (0.6 + 0.4 * sag) + 0.06 * fold + 0.1 * drape, res);
    vec2 tilt = vec2((p.x - 0.5) * 0.9 + fold * 0.3, (p.y - 0.5) * 0.5 + drape * 0.4) * res;
    bo.n = normalize(N + T * tilt.x + Bt * tilt.y); ln = bo.n;
    if (aux == 0) {
      // gaps where a sheet hangs open
      float gap = step(0.93, nsH(id, sd + 6.0)) * smoothstep(0.0, 0.05, 0.35 * (1.0 - p.y) - abs(p.x - 0.5)) * res;
      alb = mix(alb, vec3(0.03), gap);
    } else alb *= 0.8 + 0.3 * nsPer(uv.x / 0.6, 0.0, 0.5, pax.x / 0.6);
    bo.rough = 0.9;
    recv = 0.9;
  } else if (st == NS_STEEL) {
    vec4 n1 = bNz(uv / 7.0 + vBWorld.xz * 0.05, dux / 7.0, duy / 7.0);
    alb = col * (0.9 + 0.2 * n1.r);
    bo.rough = 0.55; bo.metal = 0.2;
    wrap = 0.6;
    if (aux == 1) alb *= 1.0 - 0.25 * nsBar(uv.x / 3.0, 0.012, pax.x / 3.0);
  } else if (st == NS_LATTICE) {
    float th = sd / 100.0;
    // keep members at least about a pixel wide
    float tv = max(th, pax.y * 0.75), tu = max(th, pax.x * 0.75);
    float x = fract(uv.x), y = uv.y;
    float cov = (y < tv || y > 1.0 - tv) ? 1.0 : 0.0;
    float cell = floor(uv.x);
    float dg;
    if (aux == 0) dg = mod(cell, 2.0) < 0.5 ? abs(y - x) : abs(y - (1.0 - x));
    else if (aux == 1) dg = min(abs(y - x), min(x, 1.0 - x) * 1.2);
    else dg = min(min(abs(y - x), abs(y - (1.0 - x))), min(x, 1.0 - x) * 1.2);
    if (dg < max(th, max(pax.x, pax.y) * 0.8) * 0.8) cov = 1.0;
    // once bays shrink below a few pixels, hold a steady core instead of shimmering
    float far = smoothstep(0.18, 0.4, max(pax.x, pax.y * 1.5));
    if (far > 0.5) cov = abs(y - 0.5) < 0.22 + th ? 1.0 : 0.0;
    if (cov < 0.5) discard;
    alb = col * mix(1.0, 0.85, far);
    bo.rough = 0.5; bo.metal = 0.2;
    wrap = 1.0;
    E = min(alb, vec3(0.4)) * vec3(0.95, 0.97, 1.02) * nsD.y * gk * smoothstep(20.0, 45.0, hag);
  } else if (st == NS_RAIL || st == NS_NET) {
    float H = sd / 10.0;
    if (st == NS_RAIL) {
      float t = max(0.04, pax.y * 0.6), u = max(0.04, pax.x * 0.6);
      float post = abs(fract(uv.x / 2.0 + 0.5) - 0.5) * 2.0;
      bool on = uv.y > H - t * 1.5 || abs(uv.y - H * 0.5) < t * 0.6 || post < u || uv.y < 0.15;
      if (pax.y > 0.25) on = uv.y > H - max(0.2, pax.y * 0.5) && pax.y < 0.6;
      if (!on) discard;
      wrap = 1.0;
    } else {
      vec4 n1 = bNz(uv / 6.0, dux / 6.0, duy / 6.0);
      float sag = 0.12 * sin(fract(uv.x / 3.0) * 3.1416);
      if (uv.y > H - sag) discard;
      alb = col * (0.75 + 0.4 * n1.r) * (1.0 - 0.4 * nsBar(uv.x / 3.0, 0.015, pax.x / 3.0));
      wrap = 0.8; recv = 0.8;
    }
  } else if (st == NS_TIER) {
    // uv.y climbs the rake
    float row = 1.5, g = uv.y / row, w = pax.y / row;
    float riser = nsPer(g, 0.0, 0.45, w);
    float aisle = nsBar(uv.x / 14.0, 0.05, pax.x / 14.0);
    vec4 n1 = bNz(uv / 25.0 + sd, dux / 25.0, duy / 25.0);
    float sec = mix(1.0, 0.88 + 0.2 * nsH(vec2(floor(uv.x / 14.0), floor(uv.y / 6.0)), sd), bRes(fw / 6.0));
    vec3 tread = col * 1.05, rise = col * 0.5;
    if (aux == 2) { tread = col * 0.8; rise = col * 0.25; }
    if (aux == 3) rise = col * 0.55;
    alb = mix(tread, rise, riser) * sec * (0.88 + 0.22 * n1.r);
    alb = mix(alb, col * 0.5, aisle * 0.8);
    // vomitory openings
    vec2 vc = vec2(28.0, 40.0);
    float vom = aux == 0 ? nsPer(uv.x / vc.x + 0.25, 0.2, 0.3, pax.x / vc.x) * nsIn(uv.y, 11.0, 15.0, pax.y) : 0.0;
    alb = mix(alb, vec3(0.03), vom);
    E = nsCol(0.4) * vom * 0.25 * nsK.x;
    bo.n = normalize(mix(N, normalize(vec3(N.x, 0.15, N.z) + 1e-4), riser * 0.6));
    bo.ao *= 1.0 - 0.25 * riser;
    recv = (1.0 - 0.35 * riser) * (1.0 - vom);
    wrap = 0.5;
  } else if (st == NS_DECK) {
    vec2 q = uv + sd * 13.1;
    vec4 n1 = bNz(q / 30.0, dux / 30.0, duy / 30.0), n2 = bNz(q / 6.0, dux / 6.0, duy / 6.0);
    alb = col * (0.82 + 0.3 * n1.r) * (0.92 + 0.16 * n2.b);
    if (aux == 3) {
      float j = max(nsBar(q.x / 2.25, 0.1, pax.x / 2.25), nsBar(q.y / 6.75, 0.05, pax.y / 6.75));
      alb = mix(vec3(0.06, 0.055, 0.05), col, j);
      wrap = 0.8;
    } else if (aux == 2) {
      // profiled metal decking laid in sheets
      alb *= 1.0 - 0.35 * nsPer(uv.x / 1.5, 0.0, 0.35, pax.x / 1.5);
      alb *= mix(1.0, 0.88 + 0.24 * bH(floor(uv / vec2(3.0, 6.0)) + sd), bRes(fw / 3.0));
      alb *= 1.0 - 0.45 * nsBar(uv.y / 6.0, 0.03, pax.y / 6.0);
      bo.rough = 0.6; bo.metal = 0.3;
      wrap = 0.5;
    } else if (aux == 4) {
      // reinforcement mat over formwork
      float m = max(nsBar(q.x / 0.6, 0.1, pax.x / 0.6), nsBar(q.y / 0.6, 0.1, pax.y / 0.6));
      float band = nsBar(q.x / 6.0, 0.06, pax.x / 6.0);
      alb = mix(vec3(0.2, 0.17, 0.14), vec3(0.1, 0.08, 0.07), clamp(m * 1.4 + band, 0.0, 1.0)) * (0.8 + 0.4 * n1.r);
      wrap = 0.5;
    } else if (aux == 0) {
      // pours of bare slab, rebar mat and plywood formwork, with stacked material
      vec2 c = vec2(18.0, 12.0), g = q / c, id = floor(g);
      float r = nsH(id, sd), res = bRes(fw / 12.0);
      vec3 z = alb * (0.9 + 0.2 * nsH(id, sd + 3.0));
      float mesh = max(nsBar(q.x / 0.5, 0.12, pax.x / 0.5), nsBar(q.y / 0.5, 0.12, pax.y / 0.5));
      if (r < 0.16) z = vec3(0.15, 0.12, 0.1) * (0.8 + 0.5 * mesh) * (0.85 + 0.3 * n2.r);
      else if (r < 0.26) z = vec3(0.28, 0.22, 0.15) * (0.9 + 0.18 * bH(floor(q / vec2(2.4, 1.2))));
      vec2 sc = vec2(5.0, 3.0), sg = q / sc, si = floor(sg), sp = fract(sg);
      vec3 h3 = bH3(si + sd);
      float item = step(0.78, h3.x) * step(0.1, sp.x) * step(sp.x, 0.5 + 0.4 * h3.y) * step(0.25, sp.y) * step(sp.y, 0.5 + 0.35 * h3.z);
      vec3 ic = h3.y < 0.35 ? vec3(0.42) : h3.y < 0.5 ? vec3(0.13, 0.2, 0.32) : h3.y < 0.8 ? vec3(0.26, 0.2, 0.13) : vec3(0.16, 0.08, 0.08);
      z = mix(z, ic, item * bRes(fw / 3.0) * 0.85);
      alb = mix(alb * vec3(0.96, 0.93, 0.9), z, res);
      alb *= 1.0 - 0.3 * max(nsBar(g.x, 0.008, pax.x / c.x), nsBar(g.y, 0.01, pax.y / c.y));
    }
    wrap = max(wrap, 0.5);
  } else if (st == NS_YARD) {
    vec2 q = vBWorld.xz;
    float gw = max(length(dwx), length(dwy));
    vec4 n1 = bNz(q / 70.0, dwx / 70.0, dwy / 70.0), n2 = bNz(q / 13.0 + 0.3, dwx / 13.0, dwy / 13.0);
    float grit = textureGrad(bDetail, vec3(q / 5.0, 11.0), dwx / 5.0, dwy / 5.0).b * 2.0;
    vec3 soil = vec3(0.19, 0.165, 0.135) * (0.8 + 0.4 * n2.r);
    vec3 hard = col * (0.88 + 0.22 * n2.b);
    alb = mix(hard, soil, aux == 1 ? 1.0 : smoothstep(0.45, 0.7, n1.r + (n2.b - 0.5) * 0.3)) * mix(1.0, grit, 0.7);
    if (aux == 0) {
      // haul roads of compacted fill, plated in stretches
      float dA = abs(q.y + 548.0 + 2.0 * sin(q.x * 0.03)), dB = abs(q.x - 700.0 + 3.0 * sin(q.y * 0.05));
      float dC = abs(q.x - 590.0 + 4.0 * sin(q.y * 0.04));
      float hd = min(min(dA, dB), dC);
      float haul = 1.0 - smoothstep(3.5, 6.0, hd + (n2.r - 0.5) * 3.0);
      vec2 pc = dA <= min(dB, dC) ? vec2(2.0, 6.0) : vec2(6.0, 2.0);
      float plates = step(0.55, bH(floor(q / 16.0)));
      vec3 road = vec3(0.22, 0.205, 0.185) * (0.85 + 0.3 * n2.b);
      road *= 1.0 - 0.15 * (1.0 - smoothstep(0.2, 0.8, abs(hd - 1.3)));
      vec3 plate = vec3(0.15, 0.13, 0.12) * (0.85 + 0.3 * bH(floor(q / pc))) * (1.0 - 0.4 * max(nsBar(q.x / pc.x, 0.02, gw / pc.x), nsBar(q.y / pc.y, 0.02, gw / pc.y)));
      alb = mix(alb, mix(road, plate, plates), haul * 0.8);
    }
    bo.rough = 0.95; wrap = 0.6; recv = 0.8;
  } else if (st == NS_MURAL) {
    alb = nsMural(uv, fw) * nsD.w;
    alb *= 1.0 - 0.25 * nsBar(uv.x / 2.4, 0.01, pax.x / 2.4);
    if (uv.y < 0.25) alb = vec3(0.2);
    bo.rough = 0.6;
    if (aux == 1) {
      float tube = 0.75 + 0.25 * cos(uv.x * 1.5708);
      E = alb * vec3(1.04, 1.0, 0.94) * (0.12 + 0.28 * smoothstep(0.0, 3.4, uv.y)) * tube * nsK.x;
    }
  } else if (st == NS_PILE) {
    vec4 n1 = bNz(uv / vec2(8.0, 12.0), dux / vec2(8.0, 12.0), duy / vec2(8.0, 12.0));
    float g = uv.x / 1.6;
    float rib = aux == 1 ? 0.5 : nsPer(g, 0.0, 0.5, pax.x / 1.6);
    alb = col * (0.7 + 0.6 * n1.r) * mix(0.55, 1.1, rib);
    alb *= mix(0.55, 1.0, smoothstep(-3.0, -1.0, hag));
    if (aux == 0) bo.n = normalize(N + T * (rib - 0.5) * 0.8);
    bo.rough = 0.85; bo.metal = 0.0;
  } else if (st == NS_LAMP) {
    alb = col * 0.5;
    if (aux == 1) { E = col * gk * 0.25 * nsK.x; recv = 0.0; }
    else { bo.emit = vBTint.rgb * gk * nsD.z * nk * nsK.w; recv = 0.0; gk = 0.0; }
  } else if (st == NS_FINS) {
    float m = nsPer(uv.x / 2.4, 0.0, aux == 1 ? 0.2 : 0.35, pax.x / 2.4);
    alb = mix(col * 0.25, col, m);
  } else if (st == NS_CABIN) {
    vec2 c = vec2(3.05, 2.8), g = uv / c, w = pax / c, id = floor(g);
    float seam = max(nsBar(g.x / 2.0, 0.01, w.x / 2.0), nsBar(g.y, 0.03, w.y));
    alb = col * (1.0 - 0.12 * nsPer(uv.x / 0.3, 0.0, 0.4, pax.x / 0.3)) * (1.0 - 0.4 * seam);
    if (aux == 0) {
      float win = nsPer(g.x, 0.25, 0.75, w.x) * nsPer(g.y, 0.35, 0.75, w.y);
      float lit = mix(0.35, step(0.65, nsH(id, sd)), bRes(max(w.x, w.y)));
      alb = mix(alb, vec3(0.04, 0.05, 0.06), win);
      E = nsCol(0.3) * win * lit * 0.6 * nsK.x;
    }
    bo.rough = 0.6;
  }

  bo.alb = alb;
  if (nk > 0.0) {
    if (gk > 0.0) {
      // sky glow and bounce from the lit city keep unlit faces just readable
      vec3 amb = vec3(0.92, 0.96, 1.06) * nsK.y * (0.7 + 0.5 * clamp(ln.y * 0.5 + 0.5, 0.0, 1.0)) * (0.8 + 0.4 * clamp(0.5 - ln.x * 0.5 - ln.z * 0.3, 0.0, 1.0));
      E += alb * nsWork(P, ln, wrap) * recv * gk;
      // gather the work light into pools: faint spill falls away, cores stay bright
      float pk = max(max(E.r, E.g), E.b);
      E *= 1.5 * pk / (pk + 0.12);
      E += alb * amb * mix(0.5, 1.0, clamp(recv, 0.0, 1.0)) * gk;
    }
    E /= 1.0 + max(max(E.r, E.g), E.b) * nsE.w;
    bo.emit += E * nk * nsK.w;
  }
  if (nk < 1.0) bo.emit += alb * nsE.x * (1.0 - nk) * (1.0 - 0.7 * clamp(dot(N, bSun) * 2.0, 0.0, 1.0)) * bo.ao;
}
`;
