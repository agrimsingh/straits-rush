// Circuit tarmac tuned for the chase camera: fine, well-kept asphalt after commons-136670776 and commons-81950997.

/** Replaces the text from `from` up to, not including, `to`. Leaves the source alone when a marker is missing. */
export function splice(src: string, from: string, to: string, body: string): string {
  const a = src.indexOf(from), b = a < 0 ? -1 : src.indexOf(to, a + from.length);
  return b < 0 ? src : src.slice(0, a) + body + src.slice(b);
}

const HEAD = /* glsl */ `
// Daylight sheen, broken up with the surface so a flat sky reflection does not wash it out.
float chSpec = 1.0;
// Resurfacing laid in sections of uneven length and width. Returns (age offset, distance to the nearest joint, joint strength, section seed).
vec4 chLay(float d, float t, float hw) {
  // Sections along the road, each boundary shifted inside its own 64 m cell.
  float ci = floor(t / 64.0);
  float b0 = (ci + 0.15 + 0.7 * tsH2(vec2(ci, 21.0))) * 64.0;
  float sec = t < b0 ? ci - 1.0 : ci;
  float along = abs(t - b0);
  float h0 = tsH2(vec2(sec, 23.0)), h1 = tsH2(vec2(sec, 29.0));
  // One or two longitudinal joints per section, placed off centre.
  float span = max(hw, 5.0);
  float j0 = (h0 - 0.5) * span * 1.2 + (tsN(vec2(t / 30.0, sec)) - 0.5) * 0.25;
  float j1 = j0 + (j0 > 0.0 ? -1.0 : 1.0) * (3.6 + 2.2 * h1);
  float two = step(0.45, h1);
  float a0 = abs(d - j0), a1 = two > 0.5 ? abs(d - j1) : 1e3;
  float run = step(j0, d) + (two > 0.5 ? step(j1, d) : 0.0);
  float h = tsH2(vec2(sec, run + 41.0));
  // Alternate fresher and older runs so neighbouring sections differ.
  float age = (mod(sec + run, 2.0) * 2.0 - 1.0) * (0.2 + 0.3 * h) + (h0 - 0.5) * 0.2;
  float across = min(a0, a1);
  // Ease the change in tone across each joint.
  age *= smoothstep(0.0, 0.35, across) * smoothstep(0.0, 0.6, along);
  float k = 0.35 + 0.65 * smoothstep(0.3, 0.7, tsN(vec2(t / 11.0, sec * 3.1 + (a0 < a1 ? 0.0 : 9.0))));
  return along < across ? vec4(age, along, 0.5 + 0.5 * smoothstep(0.3, 0.7, tsN(vec2(d / 6.0, ci))), h) : vec4(age, across, k, h);
}
// A pair of soft tyre marks, at most one per cell along the road.
float chSkid(float dl, float t, float cell, float seed, float chance, float aa) {
  float c = floor(t / cell), h = tsH2(vec2(c, seed));
  if (h > chance) return 0.0;
  float h1 = tsH2(vec2(c, seed + 7.0)), h2 = tsH2(vec2(c, seed + 13.0));
  float u = (t - c * cell) / cell, len = 0.35 + 0.5 * h1, v = (u - (1.0 - len) * h2) / len;
  if (v <= 0.0 || v >= 1.0) return 0.0;
  float x = dl - (h1 - 0.5) * 5.0 - (h2 - 0.5) * 2.4 * (v - 0.5) - sin(v * 3.1416) * (fract(h * 17.0) - 0.5);
  float w = abs(abs(x) - 0.72);
  return (1.0 - smoothstep(0.05, 0.2 + aa, w)) * smoothstep(0.0, 0.15, v) * (1.0 - smoothstep(0.35, 1.0, v)) * (0.5 + 0.5 * fract(h2 * 7.0));
}
`;

// The first lines of each replaced section stay as the kit wrote them, since stretch shaders anchor on them.
const TARMAC = /* glsl */ `if (fam == 0) {
  // A coarser second scale is no longer used here.
  // Broad weathering and mid-scale mottling from value noise, since the road shader has no sampler to spare.
  vec2 rp = mat2(0.8, 0.6, -0.6, 0.8) * p;
  float w0 = tsN(rp / vec2(9.0, 14.0) + 17.0);
  float m0 = tsN(rp / vec2(2.6, 4.2) + 41.0);
  float m1 = mix(tsN(mat2(0.6, -0.8, 0.8, 0.6) * p / vec2(1.1, 1.7) + 5.0), 0.5, smoothstep(0.15, 0.6, fp));
  float lay = tsN(vec2(d / 0.7, t / 12.0) + 23.0);
  float weather = clamp((broad * 0.45 + w0 * 0.55 - 0.5) * 2.2, -1.0, 1.0);
  float mottle = clamp((m0 * 0.65 + m1 * 0.35 - 0.5) * 2.0, -1.0, 1.0);
  float streak = clamp((lay - 0.5) * 1.6, -1.0, 1.0);

  // Fine aggregate: the coarse second scale is gone and contrast varies with the surface.
  float gk = mix(0.95, 0.8, smoothstep(0.004, 0.03, fp)) * (1.0 + 0.3 * mottle);
  float g = clamp(grit, -0.6, 0.8) * gk;
  tsGrit = g * 0.8;
#ifdef TS_HIGH
  if (closeF > 0.0) g += (dot(textureGrad(uScanA, q * 2.7 + 0.17, qx * 2.7, qy * 2.7).rgb / uMean, vec3(0.333)) - 1.0) * 0.35 * closeF;
#endif

  vec4 L = chLay(d, t, hw);
  // Floodlight shows differences in tone more plainly than daylight does.
  float amp = mix(1.0, 0.7, uNight);
  float tone = mix(1.25, 1.12, uNight) * (1.0 + 0.28 * amp * weather) * (1.0 + 0.16 * amp * mottle) * (1.0 + 0.07 * streak) * (1.0 + L.x * mix(0.36, 0.16, uNight));
  // Older asphalt weathers a touch warmer.
  vec3 hue = mix(vec3(0.98, 1.0, 1.03), vec3(1.03, 1.0, 0.96), clamp(0.5 + L.x + weather * 0.3, 0.0, 1.0));
  alb = base * hue * tone * (1.0 + g);
  rgh = mix(0.82, dat.b, 0.4) + weather * 0.08 + mottle * 0.06 + L.x * 0.1;
  bmp = (dat.rg * 2.0 - 1.0) * 0.9;
  cav = mix(1.0, cav, 0.6);
#ifdef TS_HIGH
#ifdef PBR_API
  // Patches of a second asphalt from the shared library, blended in softly.
  float wornK = smoothstep(0.1, 0.8, weather * 0.6 + mottle * 0.6) * shared0;
  if (wornK > 0.01 && id != 2) {
    PbrSample ps = pbrSample(PBR_ASPHALT_WORN, p, gx, gy);
    alb *= 1.0 + clamp(dot(ps.rel, vec3(0.333)) - 1.0, -0.4, 0.5) * 0.3 * wornK;
    rgh += (ps.rough - 0.8) * 0.3 * wornK;
  }
#endif
#endif

  // Soft, unevenly spaced joints between sections.
  float seam = tsBand(L.y + g * 0.02, 0.025, aa2.x + 0.012) * L.z * farF * onRoad;
  float halo = (1.0 - smoothstep(0.0, 0.5, L.y + mottle * 0.15)) * L.z * onRoad;
  alb *= (1.0 - 0.2 * seam) * (1.0 - 0.06 * halo);
  rgh = mix(rgh, 0.68, seam * 0.5);
  if (id == 2) {
    // Bridge deck: an expansion joint at some section ends only, with no grid.
    float ci = floor(t / 64.0), dj = abs(t - (ci + 0.15 + 0.7 * tsH2(vec2(ci, 21.0))) * 64.0);
    float on = step(0.3, tsH2(vec2(ci, 31.0)));
    float plate = tsBand(dj, 0.1, aa2.y) * on;
    joint = tsBand(dj, 0.025, aa2.y + 0.01) * on;
    alb = mix(alb, base * 0.85 * (1.0 + g), plate * 0.6);
    alb *= 1.0 - 0.35 * joint;
    rgh = mix(rgh, 0.62, plate * 0.6);
  }

  // Wear along the racing line: a broad polished band, two wheel paths and the baked rubber.
  float dl = d - vMat.z * 0.8 + (tsN(vec2(t / 35.0, 8.0)) - 0.5) * 1.0;
  float load = 0.75 + 0.25 * vMat.w;
  float band = exp(-sq(dl / (2.6 + 0.6 * weather))) * load;
  float paths = exp(-sq((abs(dl) - 0.9) / 0.5)) * load;
  float breakup = clamp(0.85 + 0.35 * streak + 0.3 * mottle, 0.3, 1.3);
  float skid = 0.0;
  if (dist < 110.0 && onRoad > 0.5) {
    skid = max(chSkid(dl, t, 22.0, 3.0, 0.75, aa2.x), chSkid(dl, t + 11.0, 31.0, 61.0, 0.7, aa2.x));
#ifdef TS_HIGH
    skid = max(skid, chSkid(dl, t + 5.0, 19.0, 97.0, 0.45, aa2.x) * 0.8);
#endif
    skid *= farF * (0.7 + 0.4 * m1);
  }
  float wear = clamp((band * 0.6 + paths * 0.3 + rubRaw * 0.55) * breakup, 0.0, 1.0) * onRoad;
  rub = clamp(wear + skid * 0.5, 0.0, 1.0);
  alb = mix(alb, base * 0.5 * (1.0 + g * 0.5) * (1.0 + 0.12 * mottle), wear * mix(0.8, 0.62, uNight));
  alb *= 1.0 - 0.3 * amp * skid;
  rgh = mix(rgh, 0.66, rub * 0.8);
  bmp *= 1.0 - 0.5 * wear;
  tsSheen = 0.5 + 0.5 * rub + 0.1 * mottle;
  chSpec = clamp(0.7 + 0.25 * weather + 0.15 * mottle - L.x * 0.3 + 0.35 * rub, 0.35, 1.3);

  // Worn margin inside the edge line, where grit and water sit.
  float margin = (1.0 - smoothstep(0.4, 2.6, edgeD + mottle * 0.8 + weather * 0.6)) * onRoad * step(0.0, edgeD);
  alb *= 1.0 - 0.16 * margin * (0.75 + 0.25 * streak);
  rgh += 0.05 * margin;
`;

const DECALS = /* glsl */ `  if (cell <= 2 || cell == 14) {
    c *= clamp(1.0 - grit * 0.5, 0.6, 1.2) * 0.6;
    if (fam == 0) { alb = mix(alb, base * 0.35, c * 0.7); rgh = mix(rgh, 0.64, c); }
    else alb = mix(alb, base * (fam == 6 ? 0.65 : 0.45), c * 0.8);
    bmp *= 1.0 - 0.4 * c;
  } else if (cell <= 5) {
    alb *= 1.0 - (fam == 0 ? 0.3 : 0.35) * c; rgh = mix(rgh, fam == 0 ? 0.62 : 0.7, c); bmp *= 1.0 - 0.4 * c;
  } else if (cell == 11 || cell == 12) {
    // A repair that has weathered in: wide feathered edge, little change in tone, no outline.
    vec2 e2 = abs(l * A.zw) - A.zw * 0.7;
    float sd = length(max(e2 + 0.4, 0.0)) + min(max(e2.x, e2.y) + 0.4, 0.0) - 0.4 + (mid - 0.5) * 0.3;
    float inside = (1.0 - smoothstep(-0.25 - fp, 0.2 + fp, sd)) * B.w * (1.0 - 0.6 * rub);
    alb *= 1.0 + (cell == 11 ? -0.1 : 0.07) * inside;
    rgh += (cell == 11 ? -0.04 : 0.03) * inside;
  }
  // Cracks, tar snakes and broken edges stay off a maintained circuit.
`;

const EDGES = /* glsl */ `if (fam == 0 || fam == 2) {
  // Grit and dust collect off line along the edges.
if (fam == 2) {
  float dust = (1.0 - smoothstep(0.0, 2.6, edgeD + (mid - 0.5) * 1.5)) * (1.0 - rub);
  alb = mix(alb, vec3(0.12, 0.112, 0.1) * (1.0 + grit), dust * 0.25);
  alb = mix(alb, vec3(0.2, 0.19, 0.17), smoothstep(0.35, 0.7, grit) * dust * 0.6 * closeF);
} else if (fam == 0 && onRoad > 0.5) {
  // Dust and loose grit collect off line along the edges.
  float dust = (1.0 - smoothstep(0.0, 2.4, edgeD + (mid - 0.5) * 1.5)) * (1.0 - rub);
  alb = mix(alb, base * vec3(1.35, 1.3, 1.22) * (1.0 + grit * 0.6), dust * 0.25 * smoothstep(0.4, 0.7, mid));
  alb = mix(alb, base * 2.0, smoothstep(0.3, 0.7, grit) * dust * 0.5 * closeF);
  // Concrete gutter along the foot of the barrier, with a drain grate now and then.
#ifndef TS_LANES
  float gut = (1.0 - smoothstep(0.2, 0.22 + aa2.x, edgeD)) * step(-0.01, edgeD);
  float slab = tsBand((0.5 - abs(fract(t / 2.4) - 0.5)) * 2.4, 0.012, aa2.y);
  alb = mix(alb, base * 1.6 * (1.0 + grit * 0.5) * (0.85 + 0.3 * mid) * (1.0 - 0.35 * slab), gut * 0.8);
  alb *= 1.0 - 0.35 * tsBand(edgeD - 0.21, 0.015, aa2.x);
  float gt = t + (d > 0.0 ? 0.0 : 9.0), gi = floor(gt / 32.0), gd = abs(gt - (gi + 0.3 + 0.4 * tsH2(vec2(gi, 3.0))) * 32.0);
  float grate = tsBand(gd, 0.4, aa2.y) * gut * step(0.35, tsH2(vec2(gi, sign(d))));
  alb = mix(alb, vec3(0.03), grate * 0.8);
#endif
}
}
`;

const LINE = /* glsl */ `if ((d > 0.0 ? vExt.x : vExt.z) > 0.5) {
  // Crisp painted edge line with only light wear.
  float ln = tsBand(edgeD - 0.45 + grit * 0.006, 0.14, max(aa2.x * 0.6, 0.004));
  float worn = smoothstep(0.55, 0.9, tsN(vec2(t / 3.0, d)) * 0.7 + mid * 0.4);
  ln *= (0.97 - 0.2 * worn) * (1.0 - 0.3 * rub);
  alb = mix(alb, uLine * (0.95 + grit * 0.25), ln);
  rgh = mix(rgh, 0.55, ln); retro = max(retro, ln * 0.6); bmp *= 1.0 - ln * 0.8;
}
`;

/** Scales the daylight specular of the road by the sheen set in the tarmac section. */
export const chaseRoadAfter = (after: string) => after + /* glsl */ `
{
  float k = mix(chSpec, 1.0, max(max(uNight, uWet), retro));
  reflectedLight.directSpecular *= k; reflectedLight.indirectSpecular *= k;
}
`;

export const chaseRoadHead = (head: string) => head + HEAD;

/** The circuit road shader with the tarmac, decal, edge and line sections replaced. */
export function chaseRoad(src: string): string {
  let s = splice(src, 'if (fam == 0) {\n', '} else if (fam == 1) {', TARMAC);
  s = splice(s, '  if (cell <= 2 || cell == 14) {', '}\n\nif (fam == 0 || fam == 2) {', DECALS);
  s = splice(s, 'if (fam == 0 || fam == 2) {', '#if defined(TS_HIGH)', EDGES);
  s = splice(s, 'if ((d > 0.0 ? vExt.x : vExt.z) > 0.5) {', '#ifdef TS_LOCAL\n// Streets', LINE);
  return s;
}
