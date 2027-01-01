/**
 * One extension of the kit shader for the Esplanade: ray-traced foyers behind the shell glazing,
 * fixture-driven light on hoods and structure, the far sunshade skin and room-mapped facades.
 */
import * as THREE from 'three';
import { extendUber, surface, type Surface, type SurfaceSpec } from '../_kit/kit';
import { BAKE_CODE, BAKE_PARS, bakeUniforms } from './esp-bake';
import { FRONT_CODE, FRONT_PARS } from './esp-geo-front';
import { EL_LIT, EL_PARS, EL_POST } from './esplanade-light';
import { OY, type V3 } from './layout';
import { CONCERT, Shape, THEATRE, type ShellSpec } from './shape';
import { opening, zoneAt } from './zones';

export const shells = { concert: new Shape(CONCERT), theatre: new Shape(THEATRE) };

const f = (x: number) => x.toFixed(4);
const v2 = (a: number, b: number) => `vec2(${f(a)}, ${f(b)})`;
const v3 = (a: number, b: number, c: number) => `vec3(${f(a)}, ${f(b)}, ${f(c)})`;
const v4 = (a: number, b: number, c: number, d: number) => `vec4(${f(a)}, ${f(b)}, ${f(c)}, ${f(d)})`;

interface Inside {
  /** Auditorium core: centre along u, half length, half width, roof height. */
  core: [number, number, number, number];
  /** Heights of the three foyer galleries. */
  decks: [number, number, number];
  perim: number;
}
const INSIDE: Record<string, Inside> = {
  concert: { core: [-1, 29, 17, 32], decks: [7.5, 13, 18.5], perim: 262 },
  theatre: { core: [-2, 36, 22, 29], decks: [7, 12, 16.5], perim: 280 },
};

function domeConst(s: ShellSpec, sh: Shape) {
  const I = INSIDE[s.name], B = (s.B0 + s.B1) / 2, top = Math.max(...s.top), mid = (s.y0 + s.y1) / 2;
  return `D.c = ${v2(s.cx, s.cz)}; D.ax = ${v2(sh.fx, sh.fz)}; D.ext = ${v4(s.A, B, s.y0, (s.y1 - s.y0) / (2 * s.A))};
    D.shell = ${v4(s.A * 1.05, top - mid + 6, B * 1.05, mid - 4)}; D.core = ${v4(...I.core)}; D.deck = ${v3(...I.decks)}; D.perim = ${f(I.perim)};`;
}

const ZW = 256, ZH = 48;

/** Bake the zone layout over (around, up) so LOD2 shows the same boundaries as the near LODs. */
function zoneTexture() {
  const data = new Uint8Array(ZW * ZH * 2 * 4);
  [shells.concert, shells.theatre].forEach((sh, k) => {
    const rim = sh.rim(ZW);
    for (let j = 0; j < ZH; j++) for (let i = 0; i < ZW; i++) {
      const p: V3 = sh.meridian(rim[i], ((j + 0.5) / ZH) * 0.999);
      const n = sh.n(p), z = zoneAt(sh, p, n), d = opening(z, n);
      const o = ((k * ZH + j) * ZW + i) * 4;
      data[o] = Math.round(z.open * 255); data[o + 1] = z.led ? 255 : 0;
      data[o + 2] = Math.round((d[0] * 0.5 + 0.5) * 255); data[o + 3] = Math.round((d[2] * 0.5 + 0.5) * 255);
    }
  });
  const t = new THREE.DataTexture(data, ZW, ZH * 2, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

const COMMON = /* glsl */`
// Scale from display units to scene units under the game's exposure.
float eK() {
#ifdef SR_LIT
  return srBound ? 1.25 / max(srExposure, 0.5) : 1.0;
#else
  return 0.8;
#endif
}
// Partial compensation for the exposure the game adds after dark.
float eExpo() {
#ifdef SR_LIT
  return srBound ? clamp(pow(4.0 / max(srExposure, 1.0), 0.7), 0.55, 1.1) : 1.0;
#else
  return 1.0;
#endif
}
float eProbe(vec3 p) {
#if defined(SR_BAKE_API) && defined(SR_LIT)
  return srProbeCover(p);
#else
  return 0.0;
#endif
}
`;

const PARS = /* glsl */`
uniform sampler2D uEspZones;
// Measured from night photos: deep gold through the green-tinted glass, pale green-white floods.
const vec3 E_WARM = vec3(1.0, 0.54, 0.08);
const vec3 E_GOLD = vec3(1.0, 0.68, 0.2);
const vec3 E_COOL = vec3(0.64, 0.88, 0.80);
${COMMON}
// Daylight bounced onto shaded aluminium, handed to the lighting stage.
vec3 eBounce = vec3(0.0);
// Share of the scene's own light that reaches this surface.
float eAmb = 1.0;
const vec3 E_LED = vec3(0.80, 0.60, 1.0);

struct EDome { vec4 ext; vec4 shell; vec4 core; vec3 deck; vec2 c; vec2 ax; float perim; float id; };
EDome eDome(bool concert) {
  EDome D;
  if (concert) { ${domeConst(CONCERT, shells.concert)} D.id = 0.0; }
  else { ${domeConst(THEATRE, shells.theatre)} D.id = 1.0; }
  return D;
}
vec3 eDir(EDome D, vec3 d) { return vec3(dot(d.xz, D.ax), d.y, dot(d.xz, vec2(-D.ax.y, D.ax.x))); }
vec3 eLocal(EDome D, vec3 W) { return eDir(D, W - vec3(D.c.x, ${f(OY)}, D.c.y)); }
float eBase(EDome D, float u) { return D.ext.z + D.ext.w * (u + D.ext.x); }
float eAng(EDome D, vec3 p) { return atan(p.z / D.ext.y, p.x / D.ext.x + 1e-5); }
float eBell(float x, float c, float r) { float q = (x - c) / r; return exp(-q * q); }
float eWrap(float a) { return atan(sin(a), cos(a)); }
float ePool(float deg, float c, float r) { return eBell(degrees(eWrap(radians(deg - c))), 0.0, r); }

// Large-scale occupancy of the foyer light around each shell (0..1.5). deg 0 = outer end, +90 = +w flank.
float eField(EDome D, float deg) {
  if (D.id < 0.5) return 0.1 + 1.6 * ePool(deg, -75.0, 30.0) + 0.85 * ePool(deg, -20.0, 14.0) + 0.95 * ePool(deg, 55.0, 22.0) + 0.6 * ePool(deg, 120.0, 12.0) + 0.6 * ePool(deg, -160.0, 12.0);
  return 0.1 + 1.2 * ePool(deg, 0.0, 26.0) + 0.95 * ePool(deg, 150.0, 13.0) + 0.85 * ePool(deg, -110.0, 15.0) + 0.85 * ePool(deg, 110.0, 12.0);
}

// Cool floods standing just inside the eave.
vec3 eFlood(EDome D, vec3 p, float spread) {
  float h = p.y - eBase(D, p.x);
  float n = floor(D.perim / 12.5);
  float s = (eAng(D, p) / 6.28318 + 0.5) * n;
  float id = mod(floor(s), n), r = lmH(vec2(id, D.id * 17.0 + 3.0));
  float x = (fract(s) - 0.5 + (r - 0.5) * 0.06) * 12.5;
  float hh = max(h, 0.0);
  float wdt = (0.6 + 0.22 * hh) * spread;
  float on = (0.7 + 0.4 * fract(r * 13.7)) * (0.75 + 0.25 * smoothstep(0.1, 0.7, eField(D, degrees(eAng(D, p)))));
  float k = exp(-x * x / (wdt * wdt)) * exp(-hh / (3.6 + 1.4 * fract(r * 5.3))) * smoothstep(-1.5, 0.5, h);
  // The south end of the Theatre is lit by warm floods from the eave.
  float warm = D.id * smoothstep(-0.6, -0.85, p.x / D.ext.x) * smoothstep(-6.0, 6.0, p.z);
  return mix(E_COOL, E_GOLD, warm) * k * on;
}

// Ray against a vertical elliptic cylinder. Returns (near, far), or (-1, -1).
vec2 eCyl(vec2 o, vec2 d, vec2 r) {
  o /= r; d /= r;
  float a = dot(d, d) + 1e-8, b = dot(o, d), c = dot(o, o) - 1.0, q = b * b - a * c;
  if (q < 0.0) return vec2(-1.0);
  q = sqrt(q);
  return vec2(-b - q, -b + q) / a;
}

// Light on an inside wall at arc position s and height y.
vec3 eCore(EDome D, float s, float y, float field, float px) {
  float top = D.core.w;
  float soft = 1.0 - smoothstep(0.3, 1.2, px);
  float base = D.deck.y;
  vec3 col;
  if (y > base) {
    // timber drum washed from above in bays, grouped into lit clusters
    float bw = D.id < 0.5 ? 3.6 : 4.2;
    float g = s / bw, id = floor(g), x = fract(g) - 0.5;
    float grp = lmN(vec2(s * 0.07, D.id * 9.0 + 2.0));
    float r = lmH(vec2(id, 4.0 + D.id));
    float on = smoothstep(0.45, 1.0, field * (0.4 + 1.1 * grp));
    float dn = top - y - 1.5 - 4.0 * lmN(vec2(s * 0.08, 8.0));
    float wdt = 0.14 + 0.03 * max(dn, 0.0);
    float wash = exp(-x * x / (wdt * wdt)) * (0.12 + 1.6 * exp(-max(dn, 0.0) / (5.0 + 4.0 * r))) * smoothstep(-1.0, 0.5, dn);
    // second row of grazers above the upper gallery
    float up = y - D.deck.z;
    wash += exp(-x * x / 0.09) * exp(-max(up, 0.0) / 3.5) * step(0.0, up) * 0.6;
    float seamK = mix(0.8, 0.55 + 0.45 * smoothstep(0.0, 0.06, 0.5 - abs(x)), soft);
    float lamp = eBell(x * bw, 0.0, 0.35 + px) * eBell(dn, 0.6, 0.35 + px);
    wash = mix(0.5, wash, 0.4 + 0.5 * soft);
    vec3 tint = mix(E_WARM, E_GOLD, r * 0.7);
    col = tint * (on * (0.35 + 1.0 * r) * (wash * seamK * 1.1 + lamp * 3.0 * soft + 0.05) + 0.008);
    col *= 0.35 + 0.65 * smoothstep(0.0, 0.5, abs(up));
    col *= 1.0 - smoothstep(top - 5.0, top, y);
    if (D.id > 0.5) col += vec3(0.2, 0.3, 1.0) * step(0.6, r) * eBell(x * bw, 0.8, 0.5 + px) * eBell(y, base + 11.0, 0.3 + px) * 1.5 * on;
  } else {
    // lower storeys: concourse wall with doorways and grazing light under each slab
    float fl = (y - 2.0) / 5.2, st = floor(fl), fy = fract(fl);
    float g = s / 9.0 + st * 0.37, id = floor(g), x = fract(g);
    float r = lmH(vec2(id, st + D.id * 7.0));
    float on = smoothstep(0.25, 0.8, field * (0.5 + 1.0 * r));
    float pool = eBell(x, 0.5, 0.32) * (0.35 + 1.2 * fy * fy);
    float door = step(abs(x - 0.5), 0.12) * step(fy, 0.5) * soft;
    col = mix(E_GOLD, E_WARM, r) * on * pool * (1.0 - 0.6 * door) * 1.1 + vec3(0.01, 0.012, 0.014);
    col *= mix(0.85, smoothstep(0.0, 0.08, fy), soft);
  }
  return col;
}

// Light reaching the eye from inside the shell. wood = relative brightness for daylight.
vec3 eInside(EDome D, vec3 o, vec3 d, float px, out float day) {
  vec2 cc = vec2(D.core.x, 0.0);
  vec3 c = o - vec3(cc.x, 0.0, 0.0);
  // shell far side
  vec3 so = (o - vec3(0.0, D.shell.w, 0.0)) / D.shell.xyz, sd = d / D.shell.xyz;
  float a = dot(sd, sd), b = dot(so, sd), q = max(0.0, b * b - a * (dot(so, so) - 1.0));
  float T = max(2.0, (-b + sqrt(q)) / a);
  int kind = 0; float lvl = 0.0;
  if (d.y < -1e-3) { float t = (1.5 - o.y) / d.y; if (t < T) { T = t; kind = 1; } }
  vec2 h = eCyl(c.xz, d.xz, D.core.yz);
  if (h.y > 0.0) {
    float t0 = max(h.x, 0.0), y0 = o.y + d.y * t0;
    if (y0 < D.core.w) { if (t0 < T) { T = t0; kind = 2; } }
    else if (d.y < 0.0) { float t = (D.core.w - o.y) / d.y; if (t < h.y && t < T) { T = t; kind = 3; } }
  }
  // galleries
  for (int i = 0; i < 3; i++) {
    float y = D.deck[i];
    vec2 R = D.core.yz + vec2(6.0 - 1.5 * float(i), 4.0 - 1.0 * float(i));
    vec2 g = eCyl(c.xz, d.xz, R);
    if (g.y <= 0.0) continue;
    float te = g.x;
    if (te > 0.0 && te < T) {
      float ye = o.y + d.y * te;
      if (ye > y - 0.9 && ye < y) { T = te; kind = 4; lvl = (ye - y + 0.9) / 0.9 + float(i) * 2.0; }
    }
    if (abs(d.y) > 1e-3) {
      float yp = o.y > y ? y : y - 0.9;
      float t = (yp - o.y) / d.y;
      if (t > 0.0 && t < T && t > g.x && t < g.y) { T = t; kind = o.y > y ? 5 : 6; lvl = float(i); }
    }
  }
  vec3 p = c + d * T;
  float deg = degrees(atan(p.z, p.x * 0.7 + 1e-5));
  float fld = max(eField(D, deg), 0.8 * eField(D, degrees(eAng(D, o))));
  float s = radians(deg) * 24.0;
  float fpx = px * 1.3;
  vec3 col;
  if (kind == 2) {
    col = eCore(D, s, p.y, fld, fpx);
    // fade toward the silhouette so the drum does not read as a cut-out
    vec2 cn = normalize(p.xz / (D.core.yz * D.core.yz));
    col *= 0.25 + 0.75 * smoothstep(0.1, 0.7, dot(cn, -normalize(d.xz + 1e-5)));
    day = 0.9 + 0.3 * lmH(vec2(floor(s / 4.0), 1.0)); }
  else if (kind == 3) { col = E_COOL * 0.05; day = 0.8; }
  else if (kind == 4) {
    float i = floor(lvl / 2.0), fy = lvl - 2.0 * i;
    float on = smoothstep(0.3, 0.9, fld + 0.5 * (lmN(vec2(s * 0.05, i * 3.0)) - 0.4));
    vec3 strip = mix(E_COOL * 0.7, E_GOLD * 0.7, D.id < 0.5 ? 0.8 : 0.15);
    col = strip * on * (0.2 + 1.0 * eBell(fy, 0.8, 0.18 + fpx * 0.4) / (1.0 + fpx)) + vec3(0.015); day = 1.5;
  } else if (kind == 5 || kind == 6) {
    float r = length(p.xz / D.core.yz);
    float on = smoothstep(0.25, 0.9, fld * (0.6 + 0.8 * lmN(vec2(s * 0.06, lvl * 5.0))));
    float cell = fract(s / 3.0) - 0.5;
    float lampm = (1.0 - smoothstep(0.3, 1.0, fpx)) * eBell(cell, 0.0, 0.12 + fpx * 0.2) * eBell(r, 1.17, 0.04);
    col = kind == 6 ? E_GOLD * on * (0.4 - 0.3 * smoothstep(1.0, 1.3, r) + 2.0 * lampm) : E_WARM * on * 0.45 * (1.0 - 0.7 * smoothstep(1.0, 1.35, r));
    day = kind == 6 ? 0.6 : 1.1;
  } else if (kind == 1) {
    col = E_GOLD * smoothstep(0.2, 1.0, fld * (0.5 + lmN(p.xz * 0.08))) * 0.4 + vec3(0.01); day = 1.0;
  } else {
    vec3 w = o + d * T;
    float hb = w.y - eBase(D, w.x);
    vec2 gq = vec2(w.x + w.z, w.y * 1.2 - w.z) / 3.2;
    vec2 gf = abs(fract(gq) - 0.5);
    float truss = mix(0.8, 0.55 + 0.5 * smoothstep(0.38, 0.5, max(gf.x, gf.y)), 1.0 - smoothstep(0.2, 0.8, fpx));
    float ambi = (D.id > 0.5 ? 1.0 : 0.45) * smoothstep(0.3, 1.2, fld);
    col = E_COOL * (0.004 + 0.07 * ambi * exp(-max(hb, 0.0) / 8.0)) * truss + eFlood(D, w, 1.5) * 0.25;
    // warm bounce around the drum
    vec2 q2 = c.xz / D.core.yz, e2 = d.xz / D.core.yz;
    float tc = max(0.0, -dot(q2, e2) / (dot(e2, e2) + 1e-6));
    float near = length(q2 + e2 * tc), yc = o.y + d.y * tc;
    col += E_WARM * 0.08 * smoothstep(0.3, 1.2, fld) * exp(-max(near - 1.0, 0.0) * 5.0) * (1.0 - smoothstep(D.core.w - 6.0, D.core.w + 4.0, yc));
    day = 0.75 * truss;
  }
  return col * mix(1.0, 0.75, smoothstep(20.0, 70.0, T));
}

// Coverage of lattice lines. g in cells, fw footprint.
float eLines(vec2 g, float w, float fw, float diag) {
  vec2 q = fract(g);
  float e = min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y));
  if (diag > 0.5) e = min(e, abs(q.x - q.y) * 0.7071);
  float W = max(w, fw * 0.5);
  return (1.0 - smoothstep(W - fw * 0.5, W + fw * 0.5, e)) * min(1.0, w / W * 1.4);
}

// Shades a glazed shell fragment. frame: 0..1 coverage of the outer frame, truss: inner chord.
void eGlaze(EDome D, vec3 p, vec3 d, float ndv, float frame, float truss, float gain, float px, out vec3 alb, out float rough, out float metal, out vec3 emit) {
  float day;
  vec3 inner = eInside(D, p, d, px, day);
  float h = p.y - eBase(D, p.x);
  vec3 fl = eFlood(D, p, 1.0);
  float fr = pow(1.0 - ndv, 4.0);
  float trans = (1.0 - 0.6 * fr) * gain * 0.85 * mix(1.0, 0.55, smoothstep(6.0, 22.0, h));
  vec3 tint = D.id > 0.5 ? vec3(0.04, 0.11, 0.085) : vec3(0.028, 0.056, 0.052);
  vec3 gAlb = tint * (0.55 + 0.6 * day);
  vec3 fAlb = vec3(0.06, 0.075, 0.072);
  alb = mix(gAlb * mix(1.0, 1.5, truss), fAlb, frame);
  rough = mix(0.2, 0.55, frame);
  metal = mix(0.12 + 0.4 * fr, 0.2, frame);
  vec3 fam = E_COOL * (D.id > 0.5 ? 0.04 : 0.015) * eField(D, degrees(eAng(D, p))) * exp(-max(h, 0.0) / 12.0);
  vec3 bounce = eField(D, degrees(eAng(D, p))) * exp(-max(h, 0.0) / 8.0) * E_WARM * 0.03;
  vec3 lit = (fl * 1.3 + fam + bounce) * gain;
  vec3 thru = inner * trans * vec3(0.92, 1.0, 0.9) + lit * 0.14;
  thru = mix(thru, thru * 0.2 + lit * 0.9 + vec3(0.002, 0.003, 0.004), truss * 0.9);
  emit = mix(thru, lit * 0.7 + vec3(0.002, 0.002, 0.003), frame);
}

// Light spilling from a warm foyer onto the hoods above it.
vec3 eSpill(EDome D, vec3 p) {
  float h = max(p.y - eBase(D, p.x), 0.0);
  return eFlood(D, p, 1.0) * 0.45 + E_WARM * smoothstep(0.6, 1.3, eField(D, degrees(eAng(D, p)))) * exp(-h / 6.0) * 0.14;
}
// Daylight glint of one tilted aluminium facet, lit by the key light.
vec3 eGlint(vec3 n, vec3 V, float sharp) {
#if NUM_DIR_LIGHTS > 0
  vec3 L = directionalLights[0].direction;
  vec3 c = min(directionalLights[0].color, vec3(4.0));
#elif defined(SR_LIT)
  // The game's sun is a cascaded SunLight, so read it from the shared state.
  if (!srBound) return vec3(0.0);
  vec3 L = normalize(mat3(viewMatrix) * srLightDir);
  vec3 c = min(srLightColor * srLightIntensity, vec3(4.0)) * (1.0 - 0.8 * srOvercast);
#else
  vec3 L = vec3(0.0, 1.0, 0.0), c = vec3(0.0);
#endif
  float k = max(dot(n, normalize(L + V)), 0.0);
  return c * pow(k, sharp) * smoothstep(-0.1, 0.3, dot(n, L));
}
// Fine rain streaks running down a wall, 0..1.
float eStreak(vec2 uv, float seed) {
  float a = lmN(vec2(uv.x * 2.6 + seed, uv.y * 0.18)), b = lmN(vec2(uv.x * 7.0 + seed, uv.y * 0.45));
  return smoothstep(0.45, 0.95, a * 0.65 + b * 0.35 + 0.12);
}
// Row of uplights washing a wall.
float eWash(vec2 uv, float y, float reach, float sp, float seed, float px) {
  float h = uv.y - y, g = uv.x / sp, id = floor(g), x = (fract(g) - 0.5) * sp;
  float r = lmH(vec2(id, seed)), hh = max(h, 0.0), wd = sp * 0.1 + hh * 0.3;
  float aa = 1.0 - smoothstep(sp * 0.3, sp, px);
  return mix(0.4, exp(-x * x / (wd * wd)) * (0.6 + 0.7 * r) * 1.4, aa) * exp(-hh / reach) * smoothstep(-0.3, 0.2, h);
}
vec3 eSoft(vec3 c) { float m = max(c.r, max(c.g, c.b)) * 0.3; return c / (1.0 + m); }

// Box room behind a window. q = position in the room's front rectangle (m), size = (w, h, depth), r = ray (x, y, into room).
vec3 eRoom(vec2 q, vec3 size, vec3 r, float seed, vec3 lc, float px, out float day) {
  r.z = max(r.z, 0.12);
  vec3 rr = vec3(abs(r.x) < 1e-3 ? 1e-3 : r.x, abs(r.y) < 1e-3 ? 1e-3 : r.y, r.z);
  vec3 o = vec3(q, 0.0);
  vec3 tb = vec3(((rr.x > 0.0 ? size.x : 0.0) - o.x) / rr.x, ((rr.y > 0.0 ? size.y : 0.0) - o.y) / rr.y, size.z / rr.z);
  float t = min(min(tb.x, tb.y), tb.z);
  vec3 p = o + rr * t;
  float depthK = exp(-p.z / (size.z * 0.9));
  vec2 tile = vec2(2.4, 2.4);
  vec2 lp = (fract(p.xz / tile) - 0.5) * tile;
  float sharp = 1.0 - smoothstep(0.15, 0.6, px);
  float lampm = mix(0.12, 1.0 - smoothstep(0.25, 0.4 + px, max(abs(lp.x) * 0.6, abs(lp.y) * 1.6)), sharp);
  vec3 alb = mix(vec3(1.0, 0.92, 0.82), vec3(0.85, 0.95, 1.0), step(0.7, fract(seed * 7.1))) ;
  float k;
  if (t == tb.y) {
    if (rr.y > 0.0) { k = 0.55 * depthK + 0.2 + lampm * 2.2; day = 0.9; }
    else { k = 0.28 * depthK + 0.08 * lmN(p.xz * 0.7); day = 0.5; alb *= vec3(0.8, 0.7, 0.62); }
  } else {
    float along = t == tb.z ? p.x : p.z + 40.0;
    float fy = p.y / size.y;
    float pool = 0.55 + 0.6 * pow(0.5 + 0.5 * cos(along * 2.618), 2.0);
    k = (0.18 + 0.75 * fy * fy) * pool * (t == tb.z ? 0.85 : 0.75 * depthK + 0.15);
    float furn = step(p.y, 0.8 + 0.9 * lmH(vec2(floor(along / 1.6), seed * 50.0))) * step(0.35, lmH(vec2(floor(along / 3.2), seed * 9.0)));
    k *= 1.0 - 0.65 * furn * sharp;
    day = t == tb.z ? 0.7 : 0.6;
  }
  return lc * alb * k;
}

// Light inside a modelled room. kind: 0 plain, 1 timber slats, 2 floor tiles, 3 ceiling lamps, 4 washed wall, 5 shelving.
// Returns irradiance in display units; lamp receives direct lamp emission.
vec3 eRoomLight(int kind, vec2 uv, vec3 n, vec3 lc, float lvl, float sp, float px, inout vec3 alb, out vec3 lamp) {
  lamp = vec3(0.0);
  float aa = 1.0 - smoothstep(0.04, 0.2, px);
  float k = 1.0;
  vec2 g = uv / sp, q = (fract(g) - 0.5) * sp;
  if (kind == 1) {
    float s = uv.x / 0.9, id = floor(s), x = fract(s);
    alb *= 0.82 + 0.3 * lmH(vec2(id, 3.0)) * aa + 0.15 * (1.0 - aa);
    alb *= 1.0 - 0.45 * aa * (1.0 - smoothstep(0.0, 0.04 + px, min(x, 1.0 - x) * 0.9));
#if LM_TIER >= 2
    float fine = abs(fract(uv.x / 0.15) - 0.5);
    alb *= 1.0 - 0.18 * (1.0 - smoothstep(0.01, 0.05, px)) * smoothstep(0.35, 0.5, fine);
#endif
  }
  if (kind == 1 || kind == 4) {
    // scallops from wall washers under each ceiling
    float fl = mod(uv.y, 4.6), dn = 4.6 - fl;
    float fr = lmH(vec2(floor(uv.x / sp), 31.0));
    float x = (fract(uv.x / sp) - 0.5 + (fr - 0.5) * 0.12) * sp, wd = 0.22 + dn * (0.38 + 0.15 * fr);
    k = 0.16 + 1.9 * (0.7 + 0.55 * fract(fr * 7.3)) * exp(-x * x / (wd * wd)) * exp(-dn / 2.2) + 0.2 * fl / 4.6;
    lc *= mix(vec3(1.0, 0.94, 0.86), vec3(0.97, 1.03, 1.12), fract(fr * 3.7));
    alb *= 0.94 + 0.12 * lmN(uv * vec2(0.6, 0.4));
    k *= 0.55 + 0.45 * smoothstep(0.0, 0.5, fl);
  } else if (kind == 2) {
    vec2 t = uv / 1.2, e = (0.5 - abs(fract(t) - 0.5)) * 1.2;
    alb *= (0.9 + 0.2 * lmH(floor(t))) * (1.0 - 0.3 * aa * (1.0 - smoothstep(0.01, 0.02 + px, min(e.x, e.y))));
    k = (0.4 + 0.8 * exp(-dot(q, q) / (sp * sp * 0.1))) * (0.85 + 0.3 * lmH(floor(g)));
  } else if (kind == 3) {
    float d = length(q), W = max(0.11, px * 0.8);
    float pt = (1.0 - smoothstep(W * 0.6, W * 1.3, d)) * min(1.0, 0.16 / W);
    float lr = lmH(floor(g) + 4.0);
    lamp = lc * pt * lvl * 5.0 * (0.6 + 0.7 * lr) * step(0.12, lr);
    k = 0.3 + 0.8 * exp(-d / (sp * 0.28)) * (0.6 + 0.7 * lr);
  } else if (kind == 5) {
    vec2 c = vec2(uv.x / 0.7, uv.y / 0.45), id = floor(c), fr = fract(c);
    float r = lmH(id + 11.0);
    vec3 hue = mix(vec3(1.0), 0.5 + 0.5 * lmHue(r), 0.3);
    float item = step(fr.y, 0.45 + 0.4 * fract(r * 7.0)) * step(0.1, fr.x) * step(0.25, fract(r * 3.1));
    alb = mix(alb * 0.8, mix(alb * 0.35, alb * hue * 1.3, item), aa);
    k = 0.7 + 0.6 * fr.y * aa;
  } else {
    k = 0.6 + 0.4 * n.y + 0.4 * exp(-dot(q, q) / (sp * sp * 0.15));
  }
#if LM_TIER >= 2
  // a second, offset row of fittings
  vec2 q2 = (fract(g + 0.5) - 0.5) * sp;
  k *= 0.85 + 0.35 * exp(-dot(q2, q2) / (sp * sp * 0.06));
#endif
#if LM_TIER >= 3
  if (kind == 2) lamp += lc * lvl * 0.12 * exp(-dot(q, q) / 0.25);
#endif
  return lc * k * lvl;
}
`;

const CODE = /* glsl */`
float eKey = t5.x;
int em = int(mod(eKey, 100.0) + 0.5);
float night = uLmNight * uLmGlow * eExpo();
float eProbeK = eProbe(vLmWorld);
vec3 eDay = vec3(0.0);
vec3 eV = normalize(vViewPosition);
vec3 eRay = inverseTransformDirection(-eV, viewMatrix);
float ndv = clamp(dot(lmN0, eV), 0.0, 1.0);
vec3 dWp = fwidth(vLmWorld);
float pxm = max(max(dWp.x, dWp.y), max(dWp.z, 1e-3));
// uv change per metre travelled along the view ray
vec2 slide;
{
  vec3 a = dFdx(vLmWorld), b = dFdy(vLmWorld);
  vec3 n = cross(a, b); float nn = max(dot(n, n), 1e-12);
  vec3 r1 = cross(b, n) / nn, r2 = cross(n, a) / nn;
  slide = vec2(dot(r1 * lmDu1.x + r2 * lmDu2.x, eRay), dot(r1 * lmDu1.y + r2 * lmDu2.y, eRay));
}
vec3 alb = diffuseColor.rgb, emit = vec3(0.0);
float rough = roughnessFactor, metal = metalnessFactor, occ = 1.0;
vec2 bump = vec2(0.0);
bool custom = true;
vec3 spark = vec3(0.0), glint = vec3(0.0);

if (em >= 10 && em < 20 && !(ebOn() && uLmNight >= 1.0)) {
  EDome D = eDome(eKey < 50.0);
  vec3 p = eLocal(D, vLmWorld), d = eDir(D, eRay);
  // After dark the shells are lit by their own fittings; the sky adds little.
  eAmb = mix(1.0, 0.3, uLmNight);
  if (em == 10) {
    // shell pane: uv in lattice cells
    vec2 g = vLmUv; float fw = max(fwidth(g.x), fwidth(g.y));
    float lw = 0.045 / t1.x;
    float fr = eLines(g, lw, fw, 1.0);
    float far = smoothstep(0.35, 0.9, fw);
    fr = mix(fr, lw * 2.0 * 3.4 * 1.2, far);
    // Where the frame is modelled only the diagonal seam stays in the shader.
    if (lmU0.x > 0.5) fr *= mix(0.6, 1.0, far);
    float tdepth = 1.1 / max(ndv, 0.3);
    float tr = eLines(g + slide * tdepth + 0.5, lw * 2.4, fw * 1.5, 1.0);
    tr = mix(tr, lw * 4.8 * 2.6, far);
    vec2 id = floor(g);
    float r = lmH(id + 20.0);
    eGlaze(D, p, d, ndv, fr, tr, vLmInfo.y, pxm, alb, rough, metal, emit);
    float k = 1.0 - far;
    bump = (vec2(r, lmH(id + 71.0)) - 0.5) * 0.1 * k * (1.0 - fr);
    rough += (r - 0.5) * 0.14 * k + far * 0.12;
    alb *= 1.0 + (r - 0.5) * 0.16 * k;
    // each cell shows a different slice of the interior
    emit *= mix(0.85, 0.65 + 0.45 * lmH(id + 33.0), k * smoothstep(0.03, 0.12, fw));
    occ = 0.5;
  } else if (em == 11) {
    // foyer curtain wall: uv in metres
    vec2 g = vLmUv / vec2(2.1, 4.6);
    vec2 fw = fwidth(g);
    vec2 q = abs(fract(g) - 0.5);
    vec2 hw = vec2(0.035, 0.04);
    vec2 W2 = max(hw / vec2(2.1, 4.6), fw * 0.5);
    vec2 l = (smoothstep(0.5 - W2 - fw * 0.5, 0.5 - W2 + fw * 0.5, q)) * min(vec2(1.0), 1.5 * (hw / vec2(2.1, 4.6)) / W2);
    float fr = max(l.x, l.y);
    vec2 g2 = g + slide * (2.5 / max(ndv, 0.35)) / vec2(2.1, 4.6);
    g2.x /= 3.0; g2.y = 0.5;
    float tr = (1.0 - smoothstep(0.02, 0.03 + fw.x * 0.4, abs(fract(g2.x) - 0.5)));
    eGlaze(D, p, d, ndv, fr, tr, vLmInfo.y, pxm, alb, rough, metal, emit);
    // lift the dimmer concourse seen from the street
    float s = vLmUv.x;
    float fld = eField(D, degrees(eAng(D, p)));
    float day;
    float stH = 5.2;
    vec2 rp = vec2(mod(s, 25.2), mod(p.y - 2.0, stH));
    float sid = lmH(vec2(floor(s / 25.2), floor((p.y - 2.0) / stH) + D.id * 5.0));
    float on = 0.55 + 0.45 * smoothstep(0.25, 0.85, sid * 0.9 + fld * 0.45 - 0.1 * floor((p.y - 2.0) / stH));
    vec3 lc = mix(E_WARM, E_GOLD, fract(sid * 9.3));
    vec3 room = eRoom(rp, vec3(25.2, stH, 14.0), vec3(slide.x * 0.6, slide.y, 1.0) / vec3(vec2(max(ndv, 0.35)), 1.0), sid, lc, pxm, day);
    emit = mix(emit * 0.8 + room * on * 0.1 * vLmInfo.y * (1.0 - 0.5 * pow(1.0 - ndv, 4.0)), emit, max(fr, tr * 0.8)) ;
    alb *= mix(0.7 + 0.4 * day, 1.0, fr);
    rough = mix(0.14 + 0.08 * lmH(floor(g)), 0.55, fr);
    metal = mix(0.4, 0.3, fr);
  } else if (em == 16) {
    // Backdrop closing the modelled foyer: the deeper volume of the shell continues behind it.
    float day;
    vec3 inner = eInside(D, p, d, pxm, day);
    alb = vec3(0.0);
    rough = 1.0; metal = 0.0; occ = 0.0;
    emit = inner * vLmInfo.y * 0.45;
    eDay = vec3(0.016, 0.02, 0.02) * (0.4 + 0.7 * day) * eK();
  } else if (em == 17) {
    // Modelled glazing frame on the shell.
    float h = max(p.y - eBase(D, p.x), 0.0);
    vec3 fl = eFlood(D, p, 1.0);
    float fld = eField(D, degrees(eAng(D, p)));
    alb = vLmColor.rgb; rough = 0.5; metal = 0.25;
    emit = alb * (fl * 2.0 + E_WARM * fld * exp(-h / 7.0) * 0.14 + E_COOL * 0.02 * fld * exp(-h / 10.0)) * vLmInfo.y;
  } else if (em == 12) {
    // far skin
    vec2 zuv = vec2(vLmUv.x, (clamp(vLmUv.y, 0.5 / ${f(ZH)}, 1.0 - 0.5 / ${f(ZH)}) + D.id) * 0.5);
    vec4 Z = textureLod(uEspZones, zuv, 0.0);
    float open = Z.r, crown = smoothstep(0.3, 0.7, Z.g);
    vec3 n = eDir(D, lmWorldN);
    float h = p.y - eBase(D, p.x);
    // unwrap outward from the ridge so cells keep their size down the flanks
    float cell = 2.0;
    vec2 rad2 = vec2(p.x - clamp(p.x, -D.ext.x * 0.45, D.ext.x * 0.45), p.z);
    float drop = max(D.shell.y + D.shell.w - 2.0 - p.y, 0.0);
    vec2 g = (p.xz + rad2 / (length(rad2) + 6.0) * drop * 0.6) / cell;
    if (D.id > 0.5) g = mat2(0.7071, 0.7071, -0.7071, 0.7071) * g;
    float fw = pxm / cell;
    float aa = 1.0 - smoothstep(0.2, 0.55, fw);
    vec2 q = fract(g) - 0.5;
    float o = smoothstep(0.2, 1.0, open);
    // visors hide more glass when seen against their opening
    vec2 mouth = Z.ba * 2.0 - 1.0;
    vec3 nH = normalize(vec3(n.x, 0.0, n.z) + 1e-4);
    vec2 lat = vec2(-nH.z, nH.x);
    float side = clamp(dot(mouth, lat) * 1.5, -1.0, 1.0);
    float facing = -dot(d.xz, lat) * side;
    float cover = mix(1.0, 0.3, o);
    cover = clamp(cover - 0.25 * facing * o + 0.12 * clamp(-d.y, 0.0, 1.0) * o, 0.1, 1.0);
    float tri = (q.y * 0.8 + abs(q.x) * 0.6 + (q.x * side) * 0.3);
    float th = mix(0.75, -0.2, o);
    float m = mix(cover, 1.0 - smoothstep(th - fw, th + fw, tri), aa * 0.85);
    m *= mix(1.0, smoothstep(0.8, 2.0, h), o);
    float gr, gm; vec3 gal; vec3 ge;
    eGlaze(D, p, d, ndv, 0.16, 0.1, vLmInfo.y, max(pxm, 0.5), gal, gr, gm, ge);
    vec3 alu = vLmColor.rgb;
    float under = clamp(0.5 + 0.5 * (d.y * 2.0 + facing), 0.0, 1.0) * o;
    vec3 aAlb = alu * mix(0.9, mix(0.6, 0.3, under), o) * (1.0 + (step(0.0, q.x) - 0.5) * 0.3 * aa);
    vec3 sp = eSpill(D, p);
    alb = mix(gal, aAlb, m);
    rough = mix(0.35, 0.5, m);
    metal = mix(gm * 0.6, 0.3, m);
    emit = mix(ge * 0.8, alu * sp * mix(0.1, 0.8, o) * (0.6 + under), m);
    float dt = length(q);
    float dotm = mix(0.05, (1.0 - smoothstep(0.06, 0.14 + fw * 0.6, dt)) * 1.6 / (1.0 + fw * 6.0), aa);
    spark = E_LED * dotm * 2.2 * crown;
    bump = vec2(sign(q.x), -0.3) * 0.3 * m * aa * o;
  } else if (em == 13 || em == 14) {
    // hood skin; vLmInfo.z = panel seed, uv across the panel
    float r = vLmInfo.z, r2 = fract(r * 7.77);
    bool inner = em == 14;
    float sheen = lmN(vLmWorld.xz * 0.08 + vLmWorld.y * 0.1);
    float res = 1.0 - smoothstep(0.25, 0.7, pxm / t1.x);
    float hgt = max(p.y - eBase(D, p.x), 0.0);
    alb = vLmColor.rgb * (0.95 + 0.1 * sheen) * (inner ? 1.0 : 1.0 + (r - 0.5) * 0.12 * res);
    // Anodised aluminium: a satin sheen that differs from panel to panel, dulled by dust low down.
    float dust = exp(-hgt / 5.0);
    rough = inner ? 0.65 : mix(0.42, 0.3 + 0.2 * r2 + 0.08 * sheen + 0.08 * dust, res);
    metal = inner ? 0.1 : t0.y;
    if (!inner) {
      vec3 j = vec3(r, r2, fract(r * 31.7)) - 0.5;
      vec3 gn = normalize(lmN0 + mat3(viewMatrix) * j * 1.5);
      glint = (eGlint(gn, eV, 110.0) * 0.35 + eGlint(gn, eV, 18.0) * 0.01) * (0.4 + 0.6 * res) * step(0.65, fract(r * 3.3));
      // grime gathers on the lower courses above the gutter
      alb *= 1.0 - 0.08 * exp(-hgt / 4.0) * (0.5 + r2);
    }
#if LM_TIER >= 2
    // brushed grain and faint run-off on each panel
    float near = 1.0 - smoothstep(0.02, 0.08, pxm);
    if (near > 0.0) {
      vec2 gu = vLmUv + r * 37.0;
      float grain = lmN(gu * vec2(3.0, 60.0)) - 0.5, run = eStreak(gu * 1.5, r * 9.0);
      rough += (grain * 0.08 + run * 0.1) * near;
      alb *= 1.0 - run * 0.07 * near;
      bump += vec2(0.0, grain * 0.05 * near);
    }
#endif
#if LM_TIER >= 3
    // secondary sparkle from the dimpled sheet
    if (!inner && res > 0.0) {
      vec2 cell = floor(vLmUv * 3.0);
      vec3 jj = vec3(lmH(cell + r), lmH(cell + 3.1), lmH(cell + 8.7)) - 0.5;
      glint += eGlint(normalize(lmN0 + jj * 0.9), eV, 200.0) * 0.25 * step(0.8, lmH(cell + 1.3)) * (1.0 - smoothstep(0.05, 0.15, pxm));
    }
#endif
    // Sky and ground bounce keeps shaded flanks silver.
    float sky = 0.55 + 0.45 * lmWorldN.y;
    eBounce = vLmColor.rgb * vec3(1.0, 0.97, 0.9) * (inner ? 0.05 : D.id > 0.5 ? 0.04 + 0.08 * (1.0 - sky) : 0.01 + 0.03 * (1.0 - sky)) * (0.85 + 0.3 * r2) * vLmColor.a * (1.0 - 0.6 * eProbeK);
    vec3 sp = eSpill(D, p + vec3(0.0, 0.5, 0.0));
    float down = clamp(0.5 - lmWorldN.y, 0.0, 1.0);
    emit = vLmColor.rgb * sp * (inner ? 2.0 : 0.05 + 0.28 * down) * vLmInfo.y * (0.75 + 0.5 * r2);
    // cavities between neighbouring hoods see little sky
    occ = inner ? 0.6 : mix(D.id > 0.5 ? 0.55 : 0.35, 1.0, smoothstep(0.55, 1.0, vLmColor.a));
    bump += (vec2(r, r2) - 0.5) * 0.12 * res;
  } else if (em == 15) {
    // crown panel with one LED at uv (0,0); uv in metres
    float r = vLmInfo.z;
    float sheen = lmN(vLmWorld.xz * 0.07 + D.id * 5.0);
    alb = vLmColor.rgb * (0.93 + 0.1 * sheen) * (0.95 + 0.08 * r);
    rough = 0.36 + 0.2 * fract(r * 5.3);
    glint = eGlint(normalize(lmN0 + mat3(viewMatrix) * (vec3(r, fract(r * 7.1), fract(r * 19.3)) - 0.5) * 0.8), eV, 120.0) * 0.3 * (1.0 - smoothstep(0.25, 0.7, pxm / t1.x)) * step(0.8, fract(r * 3.3));
    float dist = length(vLmUv);
    float rad = 0.07, W = max(rad, pxm * 0.75);
    float core = (1.0 - smoothstep(W - pxm * 0.6, W + pxm * 0.6, dist)) * pow(rad / W, 1.45);
    float cellA = t1.x * t1.x;
    float far = smoothstep(0.35, 0.9, pxm / t1.x);
    float I = mix(core * 10.0, 9.0 * 3.14 * rad * rad / cellA * 1.9, far);
    spark = E_LED * I * (0.75 + 0.5 * r) + E_LED * alb * 0.04 * exp(-dist * 5.0);
    bump = (vec2(r, fract(r * 3.1)) - 0.5) * 0.16;
  }
} else if (em == 20) {
  // structure lit from fixtures baked per vertex
  custom = false;
  float wear = eStreak(vLmUv, t4.y) * lmVert * (0.4 + t4.z);
  float foot = 1.0 - smoothstep(0.0, 1.2, vLmWorld.y - ${f(OY)});
  float flat_ = smoothstep(0.8, 0.95, lmWorldN.y);
  // foot traffic polishes broad bands of paving
  float trod = flat_ * smoothstep(0.35, 0.75, lmN(vLmUv * vec2(0.12, 0.5)));
  diffuseColor.rgb *= (1.0 - 0.16 * wear) * (1.0 - 0.15 * foot * lmVert) * (1.0 + 0.06 * trod);
  roughnessFactor = clamp(roughnessFactor + 0.15 * wear + (lmFine - 0.5) * 0.14 + (lmMacro - 0.5) * 0.16 - 0.12 * trod, 0.05, 1.0);
  emit = t3.rgb * diffuseColor.rgb * vLmInfo.y;
  eAmb = mix(1.0, 1.0 - lmU0.x, uLmNight);
} else if (em == 25) {
  // Modelled interior. lmU0 = kind, daylight share, fixture spacing, gain.
  custom = false;
  vec3 lamp;
  vec3 a = diffuseColor.rgb;
  vec3 li = eRoomLight(int(lmU0.x + 0.5), vLmUv, lmWorldN, t3.rgb, vLmInfo.y * lmU0.w, lmU0.z, pxm, a, lamp);
  float K = eK();
  vec3 irr = mix(vec3(0.92, 1.0, 1.05) * lmU0.y * 0.2 * (0.75 + 0.35 * lmWorldN.y) + li * 0.06, li * 2.0, uLmNight) * K * mix(1.0, vLmColor.a, 0.7);
  spark = lamp * 0.3;
  eDay = lamp * 0.08 * K;
#ifdef SR_LIT
  diffuseColor.rgb = a;
  srIndoorMix = 1.0; srLocalIrradiance = irr; srWetMask = 0.0;
#else
  diffuseColor.rgb = a * 0.12;
  totalEmissiveRadiance = vec3(0.0);
  eDay += a * irr * 0.32 * (1.0 - uLmNight);
  emit = a * irr * 0.32;
#endif
} else if (em == 26) {
  // Lamp lens, faintly visible by day.
  spark = t3.rgb * vLmInfo.y * (0.8 + 0.35 * lmH(floor(vLmWorld.xz * 0.7)));
  eDay = t3.rgb * vLmInfo.y * lmU0.x * eK();
  rough = 0.4; metal = 0.0;
} else if (em == 27) {
  // Masonry of the modelled facades. lmU0 = wash height, reach, spacing, weathering.
  vec2 bc = t1.xy;
  vec2 bg = vLmUv / bc; bg.x += mod(floor(bg.y), 2.0) * 0.5 + (lmH(vec2(floor(bg.y), t4.y)) - 0.5) * 0.3;
  vec2 be = (0.5 - abs(fract(bg) - 0.5)) * bc;
  float baa = 1.0 - smoothstep(0.02, 0.12, pxm);
  float pr = lmH(floor(bg) + t4.y);
  float joint = baa * (1.0 - smoothstep(0.006, 0.012 + pxm, min(be.x, be.y)));
  float k = (1.0 + (pr - 0.5) * 0.14 * baa) * (1.0 - 0.14 * joint);
  k *= 0.95 + 0.1 * lmN(vLmUv * vec2(0.07, 0.12));
  // vLmInfo.z carries how exposed this spot is to run-off below sills and copings
  float st = eStreak(vLmUv, t4.y);
  float soil = st * (0.35 + vLmInfo.z) * lmU0.w;
  float gy = vLmWorld.y - ${f(OY)};
  k *= (1.0 - 0.3 * soil) * (0.78 + 0.22 * smoothstep(0.0, 1.4, gy));
  alb = mix(vLmColor.rgb, vLmColor.rgb * vec3(1.03, 1.0, 0.97), pr * baa) * k;
  rough = 0.78 + (pr - 0.5) * 0.16 * baa + (lmMacro - 0.5) * 0.12 + soil * 0.08;
  // warm light thrown back from sunlit paving
  eBounce = alb * vec3(1.0, 0.96, 0.94) * 0.12 * (0.5 + 0.5 * lmVert) * vLmColor.a;
  eAmb = mix(1.0, 0.7, uLmNight);
  metal = 0.0;
  occ = 1.0 - 0.15 * joint;
  vec2 dir = (fract(bg) - 0.5) * 2.0;
  float bev = (1.0 - smoothstep(0.0, 0.025 + pxm, min(be.x, be.y))) * baa;
  bump = (be.x < be.y ? vec2(sign(dir.x), 0.0) : vec2(0.0, sign(dir.y))) * bev * 0.3;
#if LM_TIER >= 2
  float near = 1.0 - smoothstep(0.015, 0.06, pxm);
  float speck = lmN(vLmUv * 22.0) * 0.6 + lmN(vLmUv * 61.0) * 0.4;
  alb *= 1.0 + (speck - 0.5) * 0.16 * near;
  bump += (vec2(lmH(floor(bg) + 5.0), pr) - 0.5) * 0.03 * baa;
  rough += (speck - 0.5) * 0.2 * near;
#endif
  emit = t3.rgb * alb * (lmU0.z > 0.0 ? eWash(vLmUv, lmU0.x, lmU0.y, lmU0.z, t4.y, pxm) + 0.005 : 1.0) * vLmInfo.y;
} else if (em == 21) {
  // wall washed by a row of uplights. uv metres; t5.y fixture height, t5.z reach, t7.x spacing
  custom = false;
  float h = vLmUv.y - t5.y;
  if (t4.x > 1.5) h = -h;
  float sp = t7.x, g = vLmUv.x / sp, id = floor(g), x = (fract(g) - 0.5) * sp;
  float r = lmH(vec2(id, t4.y));
  float hh = max(h, 0.0);
  float wd = sp * 0.12 + hh * 0.32;
  float aa = 1.0 - smoothstep(sp * 0.3, sp, pxm);
  float k = mix(0.55, exp(-x * x / (wd * wd)) * (0.6 + 0.7 * r) * 1.5, aa) * exp(-hh / t5.z) * smoothstep(-0.3, 0.2, h);
  emit = t3.rgb * diffuseColor.rgb * (k + t8.x) * vLmInfo.y;
  eAmb = mix(1.0, 0.65, uLmNight);
} else if (em == 22) {
  // soffit with a grid of downlights. t5.z spacing
  custom = false;
  float sp = t5.z;
  vec2 g = vLmUv / sp, id = floor(g), q = (fract(g) - 0.5) * sp;
  float r = lmH(id + t4.y), dist = length(q);
  float W = max(0.18, pxm);
  float on = step(1.0 - t4.x, r);
  float pt = (1.0 - smoothstep(W * 0.5, W * 1.2, dist)) * min(1.0, 0.18 / W * 1.5);
  float halo = mix(0.3 * t4.x, exp(-dist / (sp * 0.22)) * on, 1.0 - smoothstep(sp * 0.3, sp, pxm));
  emit = t3.rgb * vLmInfo.y * (diffuseColor.rgb * (halo * 0.8 + t8.x));
  spark = t3.rgb * vLmInfo.y * pt * on * 4.0;
} else if (em == 23) {
  // Banded stone cladding. t1 = panel size, course spacing, course offset. t5.y/.z/.w = uplight height, reach; t7.x spacing.
  vec2 bc = t1.xy;
  float course = (vLmUv.y - t1.w) / t1.z, ci = floor(course), cy = fract(course) * t1.z;
  vec2 bg = vLmUv / bc; bg.x += mod(floor(bg.y), 2.0) * 0.5 + 0.25 * mod(ci, 2.0);
  vec2 be = (0.5 - abs(fract(bg) - 0.5)) * bc;
  float baa = 1.0 - smoothstep(0.03, 0.14, pxm);
  float pr = lmH(floor(bg) + t4.y);
  float k = lmAlbK * (1.0 + (pr - 0.5) * 0.16 * baa) * (1.0 - 0.25 * baa * (1.0 - smoothstep(0.006, 0.012 + pxm, min(be.x, be.y))));
  k *= 1.0 + (mod(ci, 2.0) - 0.5) * (lmU0.x > 0.0 ? lmU0.x : 0.12);
  k *= 0.95 + 0.1 * lmN(vLmUv * vec2(0.09, 0.15));
  k *= 1.0 - 0.1 * eStreak(vLmUv, t4.y) * (1.0 - smoothstep(0.0, t1.z, t1.z - cy));
  float d = min(cy, t1.z - cy);
  float groove = lmBand(cy, 0.0, 0.07, pxm) + lmBand(cy, t1.z, 0.07, pxm);
  float lip = lmBand(cy, 0.16, 0.08, pxm);
  float streak = (1.0 - smoothstep(0.0, 1.6, t1.z - cy)) * smoothstep(0.4, 0.9, lmN(vec2(vLmUv.x * 1.8, ci * 3.0)));
  k *= (1.0 - 0.5 * groove) * (1.0 + 0.15 * lip) * (1.0 - 0.12 * streak);
  k *= 0.78 + 0.22 * smoothstep(0.0, 1.8, vLmWorld.y - ${f(OY)});
  alb = mix(vLmColor.rgb, vLmColor.rgb * vec3(1.04, 0.99, 0.97), pr * baa) * k;
  rough = 0.72 + (pr - 0.5) * 0.15 * baa + (lmMacro - 0.5) * 0.15 + streak * 0.1;
  metal = 0.0;
  occ = 1.0 - 0.4 * groove;
  bump = vec2(0.0, (cy < t1.z * 0.5 ? 1.0 : -1.0) * (1.0 - smoothstep(0.05, 0.15, d)) * 0.6 * baa);
  eBounce = alb * vec3(1.0, 0.96, 0.94) * 0.12 * vLmColor.a;
  eAmb = mix(1.0, 0.7, uLmNight);
  emit = t3.rgb * alb * (eWash(vLmUv, t5.y, t5.z, t7.x, t4.y, pxm) + t8.x * 0.5) * vLmInfo.y;
} else if (em == 30 || em == 31) {
  // facade. t1 = bay size, opening size. t5.y = floor height of first row. t5.z = rows.
  // t3.w.. light; t6 = second light; t2 = glass + reflect; t4.x lit; t7.x share of bays open; t7.z group size; t7.w panes across
  bool shop = em == 31;
  vec2 cs = t1.xy, ws = t1.zw;
  vec2 uv = vLmUv - vec2(0.0, t5.y);
  vec2 id = floor(uv / cs), q = (uv / cs - id - 0.5) * cs;
  vec3 ray = vec3(slide / max(ndv, 0.2), 1.0);
  float grp = floor((id.x + id.y * 2.0) / t7.z);
  float gr = lmH(vec2(grp + t4.y, id.y * 3.0 + 2.0));
  float br = lmH(id + t4.y * 1.7);
  float present = step(0.0, id.y) * step(id.y, t5.z - 0.5) * step(gr + 0.001, t7.x);
  if (shop) present = step(0.0, id.y) * step(id.y, t5.z - 0.5);
  // lmU0.x: 1 = pane inside a modelled opening, 2 = flat stand-in for one at distance.
  bool built = lmU0.x > 0.5;
  if (built) present = 1.0;
  float rowsAcross = t8.x, blinds = t4.w;
  float aa = 1.0 - smoothstep(cs.y * 0.2, cs.y * 0.6, pxm);
  // masonry
  vec2 bc = vec2(1.2, 0.6);
  vec2 bg = vLmUv / bc; bg.x += mod(floor(bg.y), 2.0) * 0.5;
  vec2 be = (0.5 - abs(fract(bg) - 0.5)) * bc;
  float baa = 1.0 - smoothstep(0.02, 0.1, pxm);
  float wallK = lmAlbK * (1.0 + (lmH(floor(bg)) - 0.5) * 0.14 * baa) * (1.0 - 0.3 * baa * (1.0 - smoothstep(0.006, 0.012 + pxm, min(be.x, be.y))));
  wallK *= 0.92 + 0.16 * lmN(vLmUv * vec2(0.08, 0.2));
  float below = (1.0 - smoothstep(0.0, 1.8, -(q.y + ws.y * 0.5))) * step(q.y, -ws.y * 0.5) * lmBand(q.x, 0.0, ws.x * 0.5, 0.2) * present;
  wallK *= 1.0 - 0.22 * below * lmN(vec2(vLmUv.x * 3.0, vLmUv.y * 0.3)) ;
  wallK *= 0.8 + 0.2 * smoothstep(0.0, 1.5, vLmWorld.y - ${f(OY)});
  vec3 wall = vLmColor.rgb * wallK;
  float cov = built ? 1.0 : lmBand(q.x, 0.0, ws.x * 0.5, pxm) * lmBand(q.y, 0.0, ws.y * 0.5, pxm) * present;
  // reveal
  float rec = built && lmU0.x < 1.5 ? 0.0 : shop ? 0.15 : 0.4;
  vec2 q2 = q + ray.xy * rec;
  float inner = rec == 0.0 ? 1.0 : lmBand(q2.x, 0.0, ws.x * 0.5, pxm) * lmBand(q2.y, 0.0, ws.y * 0.5, pxm);
  vec3 reveal = wall * (q2.y < -ws.y * 0.5 ? 1.15 : 0.55);
  float nx = t7.w;
  vec2 pf = (q2 / ws + 0.5) * vec2(nx, rowsAcross);
  vec2 pe = (0.5 - abs(fract(pf) - 0.5)) * ws / vec2(nx, rowsAcross);
  float e = min(min(pe.x, pe.y), min(ws.x * 0.5 - abs(q2.x), ws.y * 0.5 - abs(q2.y)));
  float mw = max(0.04, pxm * 0.5);
  float mul_ = (1.0 - smoothstep(mw - pxm * 0.5, mw + pxm * 0.5, e)) * min(1.0, 0.06 / mw) * aa;
  if (rec == 0.0) mul_ = 0.0;
  // rooms span a group
  float rx0 = grp * t7.z - id.y * 2.0;
  float roomW = t7.z * cs.x;
  vec2 rp = vec2(q2.x + cs.x * (0.5 + id.x - rx0), q2.y + cs.y * 0.5);
  float lr = lmH(vec2(grp * 1.3 + 7.0, id.y + t4.y));
  float on = step(lr, t4.x);
  if (built) { lr = vLmInfo.z; on = step(0.01, vLmInfo.y); }
  vec3 lc = mix(t3.rgb, t6.rgb, smoothstep(0.5, 1.0, fract(lr * 17.3))) * (0.5 + 0.9 * fract(lr * 41.7));
  float day;
  vec3 room = eRoom(rp, vec3(roomW, cs.y, shop ? 12.0 : 7.0), ray, fract(lr * 3.3), lc, pxm, day);
  float blindR = lmH(vec2(grp + 3.0, id.y * 2.0 + t4.y));
  if (built) blindR = fract(lr * 5.7);
  float blindH = shop ? 0.0 : (blindR < blinds ? 0.45 + 0.55 * fract(blindR * 23.0) - 0.2 * step(0.8, br) : 0.0);
  float blind = lmBand(q2.y, ws.y * 0.5 - blindH * ws.y * 0.5, blindH * ws.y * 0.5, pxm) * step(0.01, blindH);
  vec3 glass = t2.rgb * (0.6 + 0.6 * day) * (0.95 + 0.1 * br);
  glass = mix(glass, vec3(0.30, 0.29, 0.26), blind);
  vec3 roomE = mix(room, lc * 0.35, blind) * on * (0.85 + 0.3 * br);
  float gk = inner * (1.0 - mul_);
  alb = mix(wall, mix(reveal, mix(vec3(0.07, 0.068, 0.064), glass, 1.0 - mul_), inner), cov);
  float gm = gk * cov * (1.0 - blind * 0.7);
  rough = mix(shop && cov > 0.0 ? 0.5 : 0.78 + (lmMacro - 0.5) * 0.2, 0.1 + 0.12 * br, gm);
  if (built) bump = (vec2(lmH(floor(pf) + id * 7.0), lmH(floor(pf) + id * 3.0 + 1.0)) - 0.5) * 0.02;
  lmScanMask = 1.0 - cov;
  metal = mix(t0.y, clamp(t2.w * 0.8 + 0.35 * pow(1.0 - ndv, 3.0), 0.0, 1.0), gm);
  emit = roomE * gk * cov * vLmInfo.y + lc * reveal * cov * (1.0 - inner) * on * 0.25;
  // optional grazing light on the masonry, carried in the ambient slot
  vec3 wash = lmT(9, lmRow).rgb;
  if (!shop && wash.r > 0.0) emit += wash * wall * (1.0 - cov) * (eWash(vLmUv, t5.y - 0.2, 3.5, 8.0, t4.y, pxm) + 0.02);
  occ = 1.0 - 0.35 * cov * (1.0 - inner);
  eBounce = wall * (1.0 - cov) * vec3(1.0, 0.96, 0.94) * 0.12 * vLmColor.a;
  eAmb = mix(1.0, 0.7, uLmNight);
  emit *= 0.75;
}
${BAKE_CODE}
${FRONT_CODE}
${EL_POST}
if (custom) {
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
  metal *= 0.35; rough = max(rough, 0.3);
#endif
  diffuseColor.rgb = alb;
  roughnessFactor = clamp(rough, 0.04, 1.0);
  metalnessFactor = clamp(metal, 0.0, 1.0);
  normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
  lmOcc = occ; lmAO = clamp(vLmColor.a * occ, 0.0, 1.0);
#ifdef SR_LIT
  srPorosity = (1.0 - metal) * smoothstep(0.2, 0.9, rough);
#endif
} 
totalEmissiveRadiance = (eSoft(emit) + spark) * night + (glint + eDay) * (1.0 - uLmNight);
`;

// Added to the diffuse term, so real reflections from probes stay untouched.
const LIT = /* glsl */`
reflectedLight.indirectDiffuse *= eAmb; reflectedLight.indirectSpecular *= eAmb;
reflectedLight.directDiffuse *= eAmb; reflectedLight.directSpecular *= eAmb;
// Fill only where the key light is weak, so sunlit faces keep their contrast.
float eSun = dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1));
reflectedLight.indirectDiffuse += eBounce * (1.0 - uLmNight) / (1.0 + 6.0 * eSun);
${EL_LIT}`;

const GLASS_PARS = /* glsl */`
${COMMON}
float eFres = 0.0, eBody = 0.0;
`;
// Clear glazing over modelled rooms. lmU0 = reflectance head-on, body, pane size.
const GLASS = /* glsl */`
vec3 V = normalize(vViewPosition);
float ndv = clamp(abs(dot(lmN0, V)), 0.0, 1.0);
vec2 pane = floor(vLmUv / lmU0.zw);
float pr = lmH(pane + 1.7), pr2 = lmH(pane + 5.3);
vec2 tilt = (vec2(pr, pr2) - 0.5) * 0.014;
// dust settles along the foot of each pane; cleaning leaves faint vertical wipes
float smudge = 0.07 * (1.0 - smoothstep(0.0, 0.15, fract(vLmUv.y / lmU0.w))) + 0.04 * lmN(vLmUv * vec2(2.5, 0.3));
#if LM_TIER >= 2
// roller-wave distortion of toughened glass
tilt += vec2(sin(vLmUv.y * 9.0 + pr * 6.0), sin(vLmUv.x * 2.0 + pr2 * 6.0)) * 0.0025;
smudge += 0.04 * lmN(vLmUv * vec2(9.0, 1.5));
#endif
normal = normalize(lmN0 + lmTg * tilt.x + lmBt * tilt.y);
diffuseColor.rgb = vLmColor.rgb;
metalnessFactor = 1.0;
roughnessFactor = 0.07 + 0.06 * pr + smudge;
float fres = lmU0.x + (1.0 - lmU0.x) * pow(1.0 - ndv, 4.0);
eFres = fres * mix(1.0, 0.55, uLmNight);
eBody = lmU0.y * mix(1.0, 0.3, uLmNight);
`;
const GLASS_LIT = /* glsl */`
vec3 refl = (reflectedLight.indirectSpecular + min(reflectedLight.directSpecular, vec3(6.0))) * eFres * mix(1.6, 1.25, uLmNight);
float lum = dot(refl, vec3(0.3, 0.6, 0.1)) / eK();
float a = clamp(max(eBody + eFres * 0.6, lum / (lum + 1.0)), 0.04, 0.88);
reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = refl / a;
totalEmissiveRadiance = vec3(0.0);
diffuseColor.a = a;
`;

const uber = extendUber({ id: 'esplanade-skin', bounce: 0.4, pars: PARS + BAKE_PARS + FRONT_PARS + EL_PARS, code: CODE, lit: LIT, uniforms: { uEspZones: { value: zoneTexture() }, ...bakeUniforms } });
const glassUber = extendUber({ id: 'esplanade-glass', pass: 'glass', pars: GLASS_PARS, code: GLASS, lit: GLASS_LIT });
glassUber.side = THREE.FrontSide;

/** Surface on the Esplanade skin shader, for the modules that extend it. */
export const skinSurface = (spec: SurfaceSpec): Surface => surface({ ...spec, uber });

/** Marks a surface of this shader for the night light in esplanade-light. */
export const elTagged = (s: Surface, tag: number): Surface => {
  const p = [...(s.spec.params ?? [])];
  while (p.length < 7) p.push(0);
  p[6] = tag;
  return surface({ ...s.spec, params: p, uber });
};

/** See-through glazing for modelled interiors. */
export const clearGlass = (color = 0xc4d4d0, f0 = 0.1, body = 0.12, pane: [number, number] = [1.5, 3]): Surface =>
  surface({ color, opacity: 0.3, variation: 0, grime: 0, wet: 0, params: [f0, body, pane[0], pane[1]], uber: glassUber });

const EMIT = { mode: 'emit' as const, day: -1 };

/** Dome-specific surfaces. `cell` is the lattice pitch. */
export function domeSkin(name: string, pitch: number) {
  const k = name === 'theatre' ? 100 : 0, cell: [number, number] = [pitch, pitch];
  const s = (mode: number, spec: SurfaceSpec) => surface({ grime: 0, variation: 0, cell, ...spec, shift: mode + k, uber });
  return {
    pane: s(10, { color: 0x3a4c4a, roughness: 0.2, metalness: 0.4, params: [pitch < 2 ? 1 : 0] }),
    back: s(16, { color: 0x202424, roughness: 1, wet: 0 }),
    frame: s(17, { color: 0x4a5250, roughness: 0.45, metalness: 0.3 }),
    foyer: s(11, { color: 0x3a4c4a, roughness: 0.15, metalness: 0.5, wet: 0 }),
    far: s(12, { color: ALU, roughness: 0.5, metalness: 0.3 }),
    hood: s(13, { color: ALU, roughness: 0.45, metalness: 0.3 }),
    under: s(14, { color: 0x7a807c, roughness: 0.55, metalness: 0.15, wet: 0 }),
    crown: s(15, { color: ALU, roughness: 0.45, metalness: 0.45 }),
  };
}
export const ALU = 0xd6cfc2;

/** Any kit surface whose albedo catches fixture light in proportion to per-vertex glow. `dusk` dims the scene light on it after dark. */
export const lit = (spec: SurfaceSpec, color = 0xffd2a0, intensity = 1, dusk = 0.3, role = 0): Surface =>
  surface({ ...spec, params: role ? [dusk, 0, 0, 0, role] : [dusk], shift: 20, uber, glow: { ...EMIT, color, intensity } });

/** Wall grazed by a row of fixtures at height y (uv metres), spaced every `every` metres. */
export const grazed = (spec: SurfaceSpec, o: { y: number; reach: number; every: number; color?: number; intensity: number; down?: boolean; floor?: number; seed?: number }): Surface =>
  surface({ ...spec, shift: 21, uber, seed: o.seed ?? 5, glow: { ...EMIT, color: o.color ?? 0xffc890, intensity: o.intensity, base: o.y, reach: o.reach, speed: o.every, lit: o.down ? 2 : 0, floor: o.floor ?? 0.04 } });

/** Ceiling with a grid of downlights. */
export const ceiling = (spec: SurfaceSpec, o: { every?: number; share?: number; color?: number; intensity?: number; floor?: number } = {}): Surface =>
  surface({ wet: 0, ...spec, shift: 22, uber, seed: 11, glow: { ...EMIT, color: o.color ?? 0xffc890, intensity: o.intensity ?? 0.8, reach: o.every ?? 4, lit: o.share ?? 0.8, floor: o.floor ?? 0.06 } });

export interface Facade {
  wall: number; bay: [number, number]; opening: [number, number];
  /** Floor height of the first row and number of rows. */
  y: number; rows: number;
  lit?: number; open?: number; group?: number; panes?: [number, number]; blinds?: number;
  /** Strength of grazing uplights on the masonry. */
  wash?: number;
  light?: number; light2?: number; intensity?: number; glass?: number; reflect?: number; seed?: number; shop?: boolean;
}
/** Masonry wall with grouped openings over ray-traced rooms. Build it with explicit uvs in metres. */
export function facade(o: Facade, built = 0): Surface {
  return surface({
    params: [built],
    color: o.wall, roughness: 0.8, variation: 0.35, grime: 0.3, ...(o.wash ? { ambient: 0xffc890, ambientIntensity: o.wash } : {}), shift: o.shop ? 31 : 30, uber, cell: o.bay, fill: o.opening,
    color2: o.glass ?? 0x4a5658, reflect: o.reflect ?? 0.5, panes: o.panes?.[0] ?? 2, relief: o.blinds ?? 0.3, seed: o.seed ?? 3,
    glow: { ...EMIT, color: o.light ?? 0xffb464, color2: o.light2 ?? 0xffd090, intensity: o.intensity ?? 1, base: o.y, reach: o.rows, lit: o.lit ?? 0.4, speed: o.open ?? 1, cluster: o.group ?? 2, floor: o.panes?.[1] ?? 2 },
  });
}

/** Large stone cladding divided into horizontal courses, washed by uplights from height y. */
export const cladding = (color: number, o: { course?: number; offset?: number; y?: number; reach?: number; every?: number; intensity?: number; seed?: number; contrast?: number } = {}): Surface =>
  surface({ params: [o.contrast ?? 0.12], color, variation: 0.3, grime: 0.2, scan: 'cast-stone', scanStrength: 0.8, scanMacro: 0.5, shift: 23, uber, cell: [1.2, 0.6], fill: [o.course ?? 3.2, o.offset ?? 0.6], seed: o.seed ?? 7,
    glow: { ...EMIT, color: 0xffc890, intensity: o.intensity ?? 0.5, base: o.y ?? 0, reach: o.reach ?? 4, speed: o.every ?? 7, floor: 0.02 } });

export type RoomKind = 'plain' | 'timber' | 'floor' | 'ceiling' | 'wall' | 'shelf';
const KINDS: RoomKind[] = ['plain', 'timber', 'floor', 'ceiling', 'wall', 'shelf'];
/** Surface inside a modelled room, lit by its own fittings. Per-vertex glow scales the light. */
export const inside = (color: number, kind: RoomKind = 'plain', o: { light?: number; gain?: number; day?: number; every?: number; rough?: number; scan?: SurfaceSpec['scan']; role?: number } = {}): Surface =>
  surface({ color, roughness: o.rough ?? 0.65, variation: 0.1, grime: 0, wet: 0, shift: 25, uber, ...(o.scan ? { scan: o.scan, scanMacro: 0 } : {}),
    params: [KINDS.indexOf(kind), o.day ?? 0.7, o.every ?? 3, o.gain ?? 1, ...(o.role ? [o.role] : [])], glow: { ...EMIT, color: o.light ?? 0xffbc78, intensity: 1 } });

/** Lamp lens. */
export const lamp = (color = 0xffc080, intensity = 2.5, day = 0.1): Surface =>
  surface({ color: 0x6a645c, shift: 26, uber, wet: 0, params: [day], glow: { ...EMIT, color, intensity } });

/** Stone facing for modelled walls. With `every`, per-vertex glow scales a row of uplights; without it, glow is the light itself. */
export const masonry = (color: number, o: { y?: number; reach?: number; every?: number; intensity?: number; wear?: number; seed?: number; cell?: [number, number] } = {}): Surface =>
  surface({ color, roughness: 0.75, shift: 27, uber, cell: o.cell ?? [1.2, 0.6], seed: o.seed ?? 5, scan: 'cast-stone', scanStrength: 0.8, scanMacro: 0.5,
    params: [o.y ?? 0, o.reach ?? 3.5, o.every ?? 0, o.wear ?? 0.6], glow: { ...EMIT, color: 0xffc080, intensity: o.intensity ?? 0.4 } });
