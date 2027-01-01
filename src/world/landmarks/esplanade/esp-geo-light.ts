/** Material of the remodelled Esplanade shells: anodised aluminium, steel lattice and glass over a lit foyer. */
import * as THREE from 'three';
import { extendUber, surface, type Surface } from '../_kit/kit';
import { BAKE_PARS, bakeUniforms } from './esp-bake';
import { OY, type V3 } from './layout';
import { CONCERT, Shape, THEATRE, type ShellSpec } from './shape';
import { opening } from './zones';
import { geoZone } from './esp-geo-zones';
import { FIX_PARS } from './esplanade2-fix';

type C3 = [number, number, number];
interface Look {
  /** Interior glow, its floor between cores, and how high it climbs. */
  core: number; floor: number; climb: number;
  /** Eave uplights: gain, width, reach. */
  up: number; wide: number; reach: number;
  /** Light caught by outer plates, by undersides, and per-plate glints. */
  plate: number; under: number; glint: number;
  /** Lattice brightness, crown LEDs, ambient on unlit plates, overall gain. */
  steel: number; led: number; amb: number; gain: number;
  /** Strength of scattered hot spots and of the contrast between the two plates of a shade. */
  spots: number; split: number;
  /** Wash behind the glass and brightness of the fittings hung in the lattice. */
  glass: number; lamp: number;
  /** Share of the baked foyer behind the glass and the part of it that shows past the shades. */
  bake: number; bleed: number; contrast: number;
  warm: C3; pale: C3; cool: C3;
}

// The baked foyer behind the lattice. esplanade2-fix.ts gathers this light into the zones seen in photos.
const L: Look = { core: 1.0, floor: 0.5, climb: 1.3, up: 1.0, wide: 1.0, reach: 1.3, plate: 0.8, under: 1.0, glint: 1.3, steel: 1.0, led: 1.0, amb: 1.0, gain: 1.8, spots: 0.6, split: 0.9, glass: 0.7, lamp: 1.0, bake: 1.1, bleed: 0.2, contrast: 1.3, warm: [1.0, 0.74, 0.46], pale: [0.95, 0.93, 0.82], cool: [0.85, 0.95, 0.97] };
const U = { value: [
  new THREE.Vector4(L.core, L.floor, L.climb, L.gain),
  new THREE.Vector4(L.up, L.wide, L.reach, L.steel),
  new THREE.Vector4(L.plate, L.under, L.glint, L.led),
  new THREE.Vector4(...L.warm, L.amb),
  new THREE.Vector4(...L.pale, L.spots),
  new THREE.Vector4(...L.cool, L.split),
  new THREE.Vector4(L.glass, L.lamp, L.bake, L.bleed),
  new THREE.Vector4(L.contrast, 0, 0, 0),
] };

const f = (x: number) => x.toFixed(3);
const v4 = (a: number, b: number, c: number, d: number) => `vec4(${f(a)}, ${f(b)}, ${f(c)}, ${f(d)})`;
const shells = [new Shape(CONCERT), new Shape(THEATRE)];
const CORE: Record<string, [number, number, number, number]> = { concert: [-1, 29, 17, 33], theatre: [-2, 35, 21, 31] };

function domeConst(s: ShellSpec, sh: Shape) {
  const B = (s.B0 + s.B1) / 2, top = Math.max(...s.top), mid = (s.y0 + s.y1) / 2;
  return `D.c = vec2(${f(s.cx)}, ${f(s.cz)}); D.ax = vec2(${sh.fx.toFixed(5)}, ${sh.fz.toFixed(5)}); D.ext = ${v4(s.A, B, s.y0, (s.y1 - s.y0) / (2 * s.A))};
    D.shell = ${v4(s.A * 1.05, top - mid + 6, B * 1.05, mid - 4)}; D.core = ${v4(...CORE[s.name])};`;
}

const ZW = 256, ZH = 48;
function zoneTexture() {
  const data = new Uint8Array(ZW * ZH * 2 * 4);
  shells.forEach((sh, k) => {
    const rim = sh.rim(ZW);
    for (let j = 0; j < ZH; j++) for (let i = 0; i < ZW; i++) {
      const p: V3 = sh.meridian(rim[i], ((j + 0.5) / ZH) * 0.999);
      const n = sh.n(p), z = geoZone(sh, p, n), d = opening(z, n), o = ((k * ZH + j) * ZW + i) * 4;
      data[o] = Math.round(z.open * 255); data[o + 1] = z.led ? 255 : 0;
      data[o + 2] = Math.round((d[0] * 0.5 + 0.5) * 255); data[o + 3] = Math.round((d[2] * 0.5 + 0.5) * 255);
    }
  });
  const t = new THREE.DataTexture(data, ZW, ZH * 2, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}

const PARS = /* glsl */`
uniform vec4 uEg[8];
uniform sampler2D uEgZones;
vec3 egNight = vec3(0.0);
vec3 egFill = vec3(0.0);
#define EG_WARM uEg[3].rgb
#define EG_PALE uEg[4].rgb
#define EG_COOL uEg[5].rgb
const vec3 EG_LED = vec3(0.82, 0.7, 1.0);

float egEx() {
#ifdef SR_LIT
  return srBound ? 1.0 / max(srExposure, 0.5) : 0.6;
#else
  return 0.6;
#endif
}
// Display-linear colour to scene radiance.
vec3 egScene(vec3 c) {
  vec3 y = max(c, 0.0); y = mix(y, 0.7 + 0.25 * (1.0 - exp(-(y - 0.7) / 0.25)), step(0.7, y));
  return pow(0.3334 * y / (1.0 - 0.9927 * y), vec3(0.6897)) * 1.08 * egEx();
}

struct EgD { vec4 ext; vec4 shell; vec4 core; vec2 c; vec2 ax; float id; };
EgD egDome(float id) {
  EgD D; D.id = id;
  if (id < 0.5) { ${domeConst(CONCERT, shells[0])} } else { ${domeConst(THEATRE, shells[1])} }
  return D;
}
vec3 egDir(EgD D, vec3 d) { return vec3(dot(d.xz, D.ax), d.y, dot(d.xz, vec2(-D.ax.y, D.ax.x))); }
float egH(EgD D, vec3 p) { return p.y - (D.ext.z + D.ext.w * (p.x + D.ext.x)); }
float egAng(EgD D, vec3 p) { return atan(p.z / D.ext.y, p.x / D.ext.x + 1e-5); }
float egBell(float x, float c, float r) { float q = (x - c) / r; return exp(-q * q); }
float egPool(float deg, float c, float r) { float a = radians(deg - c); return egBell(degrees(atan(sin(a), cos(a))), 0.0, r); }

// Where the foyer behind the shell is lit. deg 0 = outer end, +90 = +w flank.
float egField(EgD D, float deg) {
  float k = D.id < 0.5
    ? 1.0 * egPool(deg, -35.0, 34.0) + 0.95 * egPool(deg, -125.0, 30.0) + 1.0 * egPool(deg, 70.0, 32.0) + 1.0 * egPool(deg, 175.0, 34.0)
    : 1.0 * egPool(deg, 5.0, 32.0) + 1.0 * egPool(deg, 125.0, 32.0) + 0.95 * egPool(deg, -110.0, 28.0) + 0.9 * egPool(deg, 65.0, 26.0);
  return uEg[0].y + (1.0 - uEg[0].y) * min(k, 1.0);
}
// Position along the eave in metres.
float egArc(EgD D, vec3 p) { return (egAng(D, p) / 6.28318 + 0.5) * 260.0; }
// Fittings hung behind the lattice in loose rows. Returns their light on shell point p; lamp = the fitting itself.
float egSpot(EgD D, vec3 p, float px, out float lamp) {
  float h = egH(D, p);
  vec2 cell = vec2(260.0 / 20.0, 9.0);
  vec2 q = vec2(egArc(D, p), h + 1.0) / cell;
  q.x += floor(q.y) * 0.5;
  vec2 id = floor(q); id.x = mod(id.x, 20.0);
  float r = lmH(id + D.id * 31.0 + 7.0);
  vec2 c = (vec2(0.25 + 0.5 * r, 0.3 + 0.4 * fract(r * 7.3)) - fract(q)) * cell;
  float on = step(0.3, fract(r * 13.1)) * (0.6 + 0.6 * fract(r * 3.7));
  float dd = length(c * vec2(0.8, 1.0));
  float W = max(0.22, px * 0.8);
  lamp = on * (1.0 - smoothstep(W * 0.4, W * 1.2, length(c))) * min(1.0, 0.3 / W) * uEg[6].y;
  return on * exp(-dd * dd / 14.0);
}
// Soft glow of the foyer volume just behind shell point p.
vec3 egGlow(EgD D, vec3 p) {
  float h = max(egH(D, p), 0.0), deg = degrees(egAng(D, p));
  float fld = egField(D, deg);
  float cl = uEg[0].z;
  float prof = (0.45 + 0.75 * egBell(h, 7.0 * cl, 9.0 * cl)) * (1.0 - 0.65 * smoothstep(13.0 * cl, 26.0 * cl, h));
  float lamp;
  float sp = mix(0.85, 0.55 + 1.1 * egSpot(D, p, 1.0, lamp), uEg[4].w);
  vec3 tint = mix(EG_WARM, EG_PALE, smoothstep(3.0, 14.0, h / cl));
  return tint * fld * prof * sp * uEg[0].x;
}
// Uplights standing along the eave. Returns strength; x = sideways offset to the nearest fitting in metres.
float egUp(EgD D, vec3 p, out float x) {
  float h = egH(D, p), hh = max(h, 0.0);
  const float sp = 11.0;
  float n = D.id < 0.5 ? 24.0 : 25.0;
  float s = (egAng(D, p) / 6.28318 + 0.5) * n;
  float id = mod(floor(s), n), r = lmH(vec2(id, D.id * 17.0 + 3.0));
  x = (fract(s) - 0.5) * sp;
  float w = (0.7 + 0.22 * hh) * uEg[1].y;
  float lobe = mix(exp(-x * x / (w * w)), 0.5, smoothstep(3.0, 6.5, w));
  float fld = (egField(D, degrees(egAng(D, p))) - uEg[0].y) / max(1.0 - uEg[0].y, 0.1);
  float grp = mix(1.0, 0.6, smoothstep(0.3, 0.9, fld));
  return lobe * grp * (0.7 + 0.6 * r) * exp(-hh / ((4.0 + 2.5 * fract(r * 5.3)) * uEg[1].z)) * smoothstep(-1.5, 0.4, h) * uEg[1].x;
}

vec2 egCyl(vec2 o, vec2 d, vec2 r) {
  o /= r; d /= r;
  float a = dot(d, d) + 1e-8, b = dot(o, d), c = dot(o, o) - 1.0, q = b * b - a * c;
  if (q < 0.0) return vec2(-1.0);
  q = sqrt(q);
  return vec2(-b - q, -b + q) / a;
}

// The baked foyer and shell light of esp-bake.ts.
#define EDome EgD
#define eCyl egCyl
float eBase(EgD D, float u) { return D.ext.z + D.ext.w * (u + D.ext.x); }
${BAKE_PARS}
vec3 egBaked(EgD D, vec3 p, vec3 d, float px) {
  if (uEbOn < 0.5) return vec3(0.0);
  float h = max(egH(D, p), 0.0);
  vec3 c = ebInside(D, p, d, px) * exp(-h / 30.0);
  // Hold saturation near the neutral light of the shells.
  float l = dot(c, vec3(0.3, 0.6, 0.1));
  return mix(vec3(l) * vec3(1.12, 0.98, 0.8), c, 0.65);
}

// Foyer seen through the glass. day = relative brightness in daylight.
vec3 egInside(EgD D, vec3 o, vec3 d, float px, out float day) {
  vec3 c = o - vec3(D.core.x, 0.0, 0.0);
  vec3 so = (o - vec3(0.0, D.shell.w, 0.0)) / D.shell.xyz, sd = d / D.shell.xyz;
  float a = dot(sd, sd), b = dot(so, sd), q = max(0.0, b * b - a * (dot(so, so) - 1.0));
  float T = max(3.0, (-b + sqrt(q)) / a);
  int kind = 0;
  if (d.y < -1e-3) { float t = (2.0 - o.y) / d.y; if (t < T) { T = t; kind = 1; } }
  vec2 hc = egCyl(c.xz, d.xz, D.core.yz);
  if (hc.y > 0.0) {
    float t0 = max(hc.x, 0.0), y0 = o.y + d.y * t0;
    if (y0 < D.core.w) { if (t0 < T) { T = t0; kind = 2; } }
    else if (d.y < 0.0) { float t = (D.core.w - o.y) / d.y; if (t < hc.y && t < T) { T = t; kind = 3; } }
  }
  // Two gallery slabs around the drum.
  float lvl = 0.0;
  for (int i = 0; i < 2; i++) {
    float y = (D.id < 0.5 ? 15.0 : 13.5) + 6.0 * float(i);
    vec2 g = egCyl(c.xz, d.xz, D.core.yz + vec2(6.5 - 2.0 * float(i), 4.5 - 1.5 * float(i)));
    if (g.y <= 0.0) continue;
    float ye = o.y + d.y * g.x;
    if (g.x > 0.0 && g.x < T && ye > y - 0.8 && ye < y + 1.0) { T = g.x; kind = ye < y ? 4 : 6; lvl = ye - y; }
    else if (abs(d.y) > 1e-3) {
      float yp = o.y > y ? y : y - 0.8, t = (yp - o.y) / d.y;
      if (t > 0.0 && t < T && t > g.x && t < g.y) { T = t; kind = o.y > y ? 5 : 7; lvl = float(i); }
    }
  }
  vec3 p = c + d * T;
  float deg = degrees(atan(p.z / D.core.z, p.x / D.core.y + 1e-5));
  float fld = max(egField(D, deg), 0.85 * egField(D, degrees(egAng(D, o))));
  float s = radians(deg) * 26.0;
  float soft = 1.0 - smoothstep(0.6, 2.2, px);
  vec3 col;
  if (kind == 2) {
    // Timber drum in bays, grazed from above each storey.
    float g = s / 3.4, id = floor(g), x = fract(g) - 0.5;
    float st = floor((p.y - 3.0) / 6.0), fy = fract((p.y - 3.0) / 6.0);
    float r = lmH(vec2(id, st + D.id * 9.0));
    float grp = lmN(vec2(s * 0.06, st * 2.3 + D.id * 5.0));
    float dn = (1.0 - fy) * 6.0, wd = 0.12 + 0.05 * dn;
    float wash = exp(-x * x / (wd * wd)) * exp(-dn / 3.5);
    float k = mix(0.4, (0.12 + 1.5 * wash) * (0.3 + 1.4 * r) * smoothstep(0.0, 0.1, fy), 0.3 + 0.6 * soft);
    k *= 0.25 + 1.5 * smoothstep(0.25, 0.8, grp);
    vec2 cn = normalize(p.xz / (D.core.yz * D.core.yz));
    float face = 0.45 + 0.55 * smoothstep(0.0, 0.6, dot(cn, -normalize(d.xz + 1e-5)));
    col = mix(EG_WARM, EG_PALE, 0.35 * fract(r * 7.0)) * k * 0.9 * face * (1.0 - 0.6 * smoothstep(D.core.w - 5.0, D.core.w, p.y));
    day = 0.8 + 0.4 * r;
  } else if (kind == 3) { col = EG_PALE * 0.12; day = 0.8; }
  else if (kind == 4) { col = EG_PALE * (0.12 + 0.5 * egBell(lvl, -0.1, 0.12 + px * 0.5) / (1.0 + px)); day = 1.3; }
  else if (kind == 6) {
    // Glass balustrade: keep looking through to a dimmer wall.
    col = EG_WARM * 0.3 * (0.7 + 0.6 * lmN(vec2(s * 0.4, 3.0))); day = 0.9;
  } else if (kind == 5) { col = EG_WARM * 0.28; day = 1.1; }
  else if (kind == 7) {
    float lamp = egBell(fract(s / 2.6) - 0.5, 0.0, 0.12 + px * 0.15) * soft;
    col = EG_WARM * (0.3 + 0.9 * lamp); day = 0.6;
  } else if (kind == 1) { col = EG_WARM * 0.2; day = 1.0; }
  else {
    // Far side of the space frame, washed from within.
    vec3 w = o + d * T;
    float hb = max(egH(D, w), 0.0);
    vec2 gq = vec2(w.x + w.z + w.y, w.x + w.z - w.y) / 3.0;
    vec2 gf = abs(fract(gq) - 0.5);
    float truss = mix(0.85, 0.6 + 0.4 * (1.0 - smoothstep(0.4, 0.5, max(gf.x, gf.y))), soft);
    float var_ = 0.4 + 1.1 * lmN(vec2((w.x + w.z) * 0.08, w.y * 0.12));
    col = mix(EG_WARM, EG_PALE, 0.8) * (0.03 + 0.12 * exp(-hb / (12.0 * uEg[0].z))) * truss * var_ * var_;
    day = 0.75 * truss;
  }
  return col * fld * uEg[0].x;
}

// Coverage of triangulated lattice lines in cell units.
float egLines(vec2 g, float w, float fw) {
  vec2 q = fract(g);
  float e = min(min(min(q.x, 1.0 - q.x), min(q.y, 1.0 - q.y)), abs(q.x + q.y - 1.0) * 0.7071);
  float W = max(w, fw * 0.5);
  float l = (1.0 - smoothstep(W - fw * 0.5, W + fw * 0.5, e)) * min(1.0, w / W * 1.3);
  return mix(l, min(w * 6.8, 0.6), smoothstep(0.3, 0.8, fw));
}

${FIX_PARS}
vec3 egGlint(vec3 n, vec3 V, float sharp) {
#if NUM_DIR_LIGHTS > 0
  vec3 L = directionalLights[0].direction;
  vec3 c = min(directionalLights[0].color, vec3(4.0));
#elif defined(SR_LIT)
  if (!srBound) return vec3(0.0);
  vec3 L = normalize(mat3(viewMatrix) * srLightDir);
  vec3 c = min(srLightColor * srLightIntensity, vec3(4.0)) * (1.0 - 0.8 * srOvercast);
#else
  vec3 L = vec3(0.0, 1.0, 0.0), c = vec3(0.0);
#endif
  return c * pow(max(dot(n, normalize(L + V)), 0.0), sharp) * smoothstep(-0.1, 0.3, dot(n, L));
}
`;

const CODE = /* glsl */`
// lmU0 = part, dome, pitch, near. vLmColor.rgb = shell normal.
int part = int(lmU0.x + 0.5);
EgD D = egDome(lmU0.y);
float pitch = lmU0.z, near = lmU0.w;
vec3 V = normalize(vViewPosition);
vec3 ray = inverseTransformDirection(-V, viewMatrix);
float ndv = clamp(dot(lmN0, V), 0.0, 1.0);
vec3 dWp = fwidth(vLmWorld);
float px = max(max(dWp.x, dWp.y), max(dWp.z, 1e-3));
vec3 p = egDir(D, vLmWorld - vec3(D.c.x, ${f(OY)}, D.c.y)), d = egDir(D, ray);
vec3 S = normalize(vLmColor.rgb * 2.0 - 1.0), N = lmWorldN;
float ao = vLmColor.a, seed = vLmInfo.z, r2 = fract(seed * 7.77), r3 = fract(seed * 31.7);
float res = 1.0 - smoothstep(0.25, 0.7, px / pitch);
// Per-shade variation in daylight fades sooner, so distant fields stay calm.
float calm = near > 0.5 ? res : 0.0;
float h = max(egH(D, p), 0.0);
bool night = uLmNight > 0.001;
vec2 slide;
{
  vec3 a = dFdx(vLmWorld), b = dFdy(vLmWorld);
  vec3 n = cross(a, b); float nn = max(dot(n, n), 1e-12);
  vec3 r1 = cross(b, n) / nn, r2_ = cross(n, a) / nn;
  slide = vec2(dot(r1 * lmDu1.x + r2_ * lmDu2.x, ray), dot(r1 * lmDu1.y + r2_ * lmDu2.y, ray));
}
vec2 fw2 = fwidth(vLmUv);
float fw = max(max(fw2.x, fw2.y), 1e-4);

vec3 alu = vec3(0.56, 0.53, 0.45);
vec3 alb = alu, glint = vec3(0.0), C = vec3(0.0);
float rough = 0.42, metal = 0.35, occ = 1.0, fxCrown = 0.0, fxTruss = 0.0;
vec2 bump = vec2(0.0);
// Faint city light on everything.
vec3 amb = vec3(0.75, 0.85, 1.0) * 0.005 * uEg[3].w * (0.6 + 0.4 * N.y);

if (part == 0 || part == 6) {
  // Glass, or the far skin that mixes glass and plates.
  vec2 g = vLmUv;
  float cover = 0.0, crown = 0.0, under = 0.0, aa = 0.0, open = 1.0;
  vec2 q = vec2(0.0);
  if (part == 6) {
    vec4 Z = textureLod(uEgZones, vec2(vLmUv.x, (clamp(vLmUv.y, 0.5 / ${f(ZH)}, 1.0 - 0.5 / ${f(ZH)}) + D.id) * 0.5), 0.0);
    open = smoothstep(0.2, 0.8, Z.r); crown = smoothstep(0.3, 0.7, Z.g);
    vec3 n = egDir(D, N);
    vec2 rad2 = vec2(p.x - clamp(p.x, -D.ext.x * 0.45, D.ext.x * 0.45), p.z);
    float drop = max(D.shell.y + D.shell.w - 2.0 - p.y, 0.0);
    g = (p.xz + rad2 / (length(rad2) + 6.0) * drop * 0.6) / 1.8;
    if (D.id > 0.5) g = mat2(0.7071, 0.7071, -0.7071, 0.7071) * g;
    fw = px / 1.8; aa = 1.0 - smoothstep(0.2, 0.55, fw);
    q = fract(g) - 0.5;
    vec3 nH = normalize(vec3(n.x, 0.0, n.z) + 1e-4);
    vec2 lat = vec2(-nH.z, nH.x);
    float side = clamp(dot(Z.ba * 2.0 - 1.0, lat) * 1.5, -1.0, 1.0);
    float facing = -dot(d.xz, lat) * side;
    cover = clamp(mix(1.0, 0.5, open) - 0.25 * facing * open, 0.15, 1.0);
    float th = mix(0.75, 0.0, open);
    cover = mix(cover, 1.0 - smoothstep(th - fw, th + fw, q.y * 0.8 + abs(q.x) * 0.6 + q.x * side * 0.3), aa * 0.8);
    under = clamp(0.5 + 0.5 * (d.y * 2.0 + facing), 0.0, 1.0) * open;
  }
  vec2 id = floor(g);
  float pr = lmH(id + 20.0);
  float lw = 0.07 / pitch;
  // Outer lattice, painted where it is not modelled, and the inner chord of the space frame behind the glass.
  float fr = egLines(g, lw, fw) * (near > 0.5 ? 0.55 : 1.0);
  float tr = egLines(g + slide * (0.9 / max(ndv, 0.3)) + 0.5, lw * 1.8, fw * 1.4);
  float fres = pow(1.0 - ndv, 4.0);
  float day;
  vec3 inner = vec3(0.0);
  day = 0.9;
  if (!night || uEbOn < 0.5) inner = egInside(D, p, d, px, day);
  vec3 tint = D.id > 0.5 ? vec3(0.05, 0.11, 0.085) : vec3(0.045, 0.085, 0.07);
  alb = mix(tint * (0.6 + 0.6 * day) * mix(1.0, 1.6, tr), vec3(0.09, 0.1, 0.095), fr);
  rough = mix(mix(0.4, 0.22 + (pr - 0.5) * 0.12, calm), 0.55, fr);
  metal = mix(0.15 + 0.4 * fres, 0.2, fr);
  occ = 0.6;
  bump = (vec2(pr, lmH(id + 71.0)) - 0.5) * 0.08 * calm * (1.0 - fr);
  lmGlass = 1.0 - fr;
  if (night) {
    fxCrown = crown; fxTruss = max(tr, fr);
    float x; float up = egUp(D, p, x);
    vec3 glow = egGlow(D, p);
    // Storeys of the foyer read through the glazing even where the ray misses the drum.
    vec3 q3 = p + d * 9.0;
    float sy = (q3.y - 3.0) / 5.5, sx = egArc(D, q3) / 6.5 + floor(sy) * 0.5;
    float br = lmH(vec2(mod(floor(sx), 40.0), floor(sy) + D.id * 13.0)), fy = fract(sy), fx = fract(sx) - 0.5;
    float slab = smoothstep(0.0, 0.06, fy) * (1.0 - smoothstep(0.9, 0.97, fy));
    float bay = (0.35 + 0.9 * fy * fy) * slab * (0.6 + 0.4 * exp(-fx * fx * 5.0)) * (0.6 + 0.8 * br);
    bay = mix(bay, 0.6, smoothstep(1.0, 3.0, px));
    float lamp; egSpot(D, p, px, lamp);
    vec3 thru = (inner * 0.6 + glow * 0.5 * bay * uEg[6].x + egBaked(D, p, d, px) * uEg[6].z / uEg[0].w) * vLmInfo.y * (1.0 - 0.4 * fres) * mix(1.0, 0.85 + 0.3 * pr, res);
    thru += EG_COOL * up * 0.1 + mix(EG_PALE, vec3(1.0), 0.5) * lamp * 1.6;
    vec3 lit = (EG_COOL * up * 0.35 + glow * 0.12) * uEg[1].w;
    thru = mix(thru, thru * 0.35 + lit * 0.8, tr * 0.8);
    C = mix(thru, thru * 0.08 + lit * 0.35, fr) + vec3(0.002, 0.0025, 0.003);
    if (part == 6) {
      vec3 pl = (glow * mix(0.02, 0.12 + 0.2 * under, open) + EG_COOL * up * 0.2) * uEg[2].x + amb;
      C = mix(C, pl, cover);
      float dm = mix(0.1, (1.0 - smoothstep(0.08, 0.18 + fw * 0.6, length(q))) * 1.2 / (1.0 + fw * 5.0), aa);
      C = mix(C, amb + EG_LED * dm * uEg[2].w, crown);
    }
  }
  if (part == 6) {
    float m = max(cover, crown);
    alb = mix(alb, alu * mix(0.85, mix(0.75, 0.4, under), open), m);
    rough = mix(rough, 0.5, m); metal = mix(metal, 0.3, m); occ = mix(occ, 1.0, m); lmGlass *= 1.0 - m;
    bump = vec2(sign(q.x), -0.3) * 0.3 * m * aa * open;
  }
} else if (part == 5) {
  // Steel lattice.
  alb = vec3(0.13, 0.14, 0.135); rough = 0.5; metal = 0.3;
  if (night) {
    float x; float up = egUp(D, p, x);
    vec3 glow = egGlow(D, p);
    float face = 0.5 + 0.5 * clamp(-N.y * 1.5 + 0.3, 0.0, 1.0);
    C = amb * 0.5 + (EG_COOL * up * 0.3 + glow * 0.05) * face * uEg[1].w;
  }
} else if (part == 4) {
  // Crown plating with one LED per cell.
  vec2 id = floor(vLmUv), q = fract(vLmUv) - 0.5;
  float r = lmH(id + 3.0);
  float e = 0.5 - max(abs(q.x), abs(q.y));
  float joint = (1.0 - smoothstep(0.0, 0.04 + fw, e)) * res;
  alb = alu * 0.82 * (1.0 + (r - 0.5) * 0.1 * calm) * (1.0 - 0.35 * joint);
  rough = mix(0.55, 0.4 + 0.15 * fract(r * 5.3), calm); metal = mix(0.25, 0.4, calm);
  bump = (vec2(r, fract(r * 3.1)) - 0.5) * 0.14 * calm;
  glint = egGlint(normalize(lmN0 + mat3(viewMatrix) * (vec3(r, fract(r * 7.1), fract(r * 19.3)) - 0.5) * 0.8), V, 120.0) * 0.25 * calm * step(0.8, fract(r * 3.3));
  if (night) {
    // LEDs stand proud of the plating, so they stay round at grazing angles.
    float lp = length(vViewPosition) * 0.0016;
    vec2 e2 = q * pitch / max(fw2 * pitch / lp, vec2(1.0));
    float dist = length(e2), rad = 0.1, W = max(rad, lp * 0.7);
    float core = (1.0 - smoothstep(W - lp * 0.5, W + lp * 0.5, dist)) * pow(rad / W, 0.6);
    float farK = smoothstep(0.5, 1.1, lp / pitch);
    float I = mix(core * 2.5, 0.15, farK);
    C = amb * 0.7 + EG_LED * (I * (0.8 + 0.4 * r) + 0.015 * exp(-dist * 5.0)) * uEg[2].w / max(uEg[0].w, 0.5);
  }
} else {
  // Aluminium: 1 outer plate, 2 underside, 3 lip, 7 closed plating.
  bool inner = part == 2, lip = part == 3, closed = part == 7;
  float sheen = lmN(vLmWorld.xz * 0.08 + vLmWorld.y * 0.1);
  // Distance to the mouth edge in plate units.
  float mouth = lip ? 1.0 : clamp(vLmUv.x + vLmUv.y, 0.0, 1.0);
  float edge = lip ? 1.0 : (1.0 - smoothstep(0.0, 0.06 + fw, 1.0 - mouth)) * res;
  if (inner) {
    alb = vec3(0.24, 0.24, 0.22); rough = 0.6; metal = 0.1; occ = 0.75;
    egFill = alb * 0.16 * ao;
  } else {
    alb = alu * (0.95 + 0.1 * sheen) * (1.0 + (seed - 0.5) * 0.1 * calm);
    rough = mix(0.5, 0.32 + 0.18 * r2 + 0.06 * sheen, calm);
    metal = mix(0.25, 0.35, calm);
    occ = mix(0.55, 1.0, smoothstep(0.6, 1.0, ao));
    vec3 gn = normalize(lmN0 + mat3(viewMatrix) * (vec3(seed, r2, r3) - 0.5) * 1.2);
    glint = egGlint(gn, V, 90.0) * 0.3 * calm * step(0.7, fract(seed * 3.3));
    float sky = 0.55 + 0.45 * N.y;
    egFill = alu * vec3(1.0, 0.97, 0.9) * (0.03 + 0.05 * (1.0 - sky)) * ao;
    bump = (vec2(seed, r2) - 0.5) * 0.1 * calm;
  }
  if (night) {
    float x; float up = egUp(D, p, x);
    float litSide = step(1.5, vLmInfo.y), openK = vLmInfo.y - 2.0 * litSide;
    vec3 glow = egGlow(D, p) * (closed ? 0.6 : openK);
    vec3 Vw = -ray;
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), S) + 1e-4);
    // Light from the foyer arrives from inside and below; uplights rake up the outside.
    vec3 Li = normalize(-S * 0.75 + vec3(0.0, -0.65, 0.0));
    vec3 Lu = normalize(vec3(0.0, -1.0, 0.0) + S * 0.45 + T * 0.8);
    vec3 Nj = normalize(N + (vec3(seed, r2, r3) - 0.5) * 0.3 * res);
    float vary = mix(1.0, 0.8 + 0.4 * r2, res);
    vec3 bleed = closed ? vec3(0.0) : egBaked(D, p, ray, max(px, 0.6)) * uEg[6].w / uEg[0].w;
    if (inner) {
      float k = (0.25 + 0.75 * clamp(dot(N, Li) * 1.0 + 0.2, 0.0, 1.0)) * mix(1.0, 0.55, litSide);
      float grad = mix(0.8, 1.4 - 1.0 * mouth, res);
      C = (glow * 0.5 * k * grad + EG_COOL * up * 0.35 * (0.4 + 0.6 * clamp(dot(N, Lu) + 0.3, 0.0, 1.0))) * uEg[2].y * vary + amb * 0.5 + bleed * 1.4 * k;
    } else {
      // One plate of each pair faces the fittings; the other stays in shade.
      float ku = clamp(dot(Nj, Lu) * 1.2 + 0.2, 0.0, 1.0);
      float side = closed ? 0.04 + 0.12 * ku : mix(0.5, mix(0.05, 1.0, litSide), uEg[5].w) * (0.6 + 0.6 * ku);
      float grad = mix(0.85, 1.25 - 0.6 * mouth, res);
      vec3 dif = (glow * 0.32 + EG_COOL * up * 0.4) * side * grad;
      vec3 Lk = normalize(vec3(S.x, 0.0, S.z) + T * 0.9 + vec3(0.0, -0.35, 0.0));
      float spec = pow(max(dot(Nj, normalize(Lk + Vw)), 0.0), 20.0) + 0.8 * pow(max(dot(Nj, normalize(Lu + Vw)), 0.0), 14.0);
      vec3 key = glow * 0.6 + EG_COOL * (up * 0.5 + 0.015 * uEg[3].w);
      C = (dif * uEg[2].x * vary + key * spec * 0.7 * uEg[2].z * (0.3 + 1.4 * r3)) * mix(0.6, 1.0, ao);
      if (closed) {
        // Light leaks through the joints between closed panels.
        float jd = min(min(vLmUv.x, vLmUv.y), 1.0 - mouth);
        float jw = max(0.025, fw);
        C += glow * 0.5 * (1.0 - smoothstep(jw * 0.5, jw * 1.5, jd)) * min(1.0, 0.04 / jw);
      } else C += (glow * 0.35 + EG_COOL * up * 0.3) * edge * uEg[2].x;
      C += amb * (0.4 + ao) * (0.4 + 1.2 * clamp(dot(Nj, Lk), 0.0, 1.0)) + bleed * (0.3 + 0.9 * side);
    }
  }
}
#if !defined(USE_ENVMAP) && !defined(SR_LIT)
metal *= 0.35; rough = max(rough, 0.3);
#endif
diffuseColor.rgb = alb;
roughnessFactor = clamp(rough, 0.04, 1.0);
metalnessFactor = clamp(metal, 0.0, 1.0);
normal = normalize(lmN0 + lmTg * bump.x + lmBt * bump.y);
lmOcc = occ; lmAO = clamp(ao * occ, 0.0, 1.0);
#ifdef SR_LIT
srPorosity = (1.0 - metal) * smoothstep(0.2, 0.9, rough);
#endif
totalEmissiveRadiance = glint * (1.0 - uLmNight);
egNight = max(C * uEg[0].w, 0.0);
egNight *= clamp(pow(max(dot(egNight, vec3(0.3, 0.6, 0.1)), 1e-4) / 0.15, uEg[7].x - 1.0), 0.5, 1.8);
if (night) egNight = fxNight(egNight, D, p, part, px, r2, ao, step(1.5, vLmInfo.y), length(vViewPosition), fxCrown, fxTruss, clamp(vLmUv.x + vLmUv.y, 0.0, 1.0));
`;

const LIT = /* glsl */`
float egSun = dot(reflectedLight.directDiffuse, vec3(0.3, 0.6, 0.1));
reflectedLight.indirectDiffuse += egFill * (1.0 - uLmNight) / (1.0 + 6.0 * egSun);
if (uLmNight > 0.001) {
  float keep = 1.0 - 0.97 * uLmNight;
  reflectedLight.directDiffuse *= keep; reflectedLight.indirectDiffuse *= keep;
  reflectedLight.directSpecular *= keep; reflectedLight.indirectSpecular *= keep;
  totalEmissiveRadiance += egScene(egNight) * uLmNight * uLmGlow;
}
`;

let uber: THREE.Material | undefined;
const cache = new Map<string, Record<'glass' | 'alu' | 'under' | 'lip' | 'crown' | 'steel' | 'far' | 'plate', Surface>>();

export function geoSkin(name: string, pitch: number, near: boolean) {
  const key = `${name}${pitch}${near}`;
  let s = cache.get(key);
  if (!s) {
    uber ??= extendUber({ id: 'esp-geo', bounce: 0.4, wear: false, pars: PARS, code: CODE, lit: LIT, uniforms: { uEg: U, uEgZones: { value: zoneTexture() }, ...bakeUniforms } });
    const mk = (part: number) => surface({ color: 0xffffff, grime: 0, variation: 0, wet: part === 2 ? 0 : 1, roughness: 0.45, metalness: 0.3, cell: [pitch, pitch], params: [part, name === 'theatre' ? 1 : 0, pitch, near ? 1 : 0], uber });
    s = { glass: mk(0), alu: mk(1), under: mk(2), lip: mk(3), crown: mk(4), steel: mk(5), far: mk(6), plate: mk(7) };
    cache.set(key, s);
  }
  return s;
}
