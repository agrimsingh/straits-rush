// Night glazing of the Marina Bay Sands hotel, rebuilt from measured floor plans and occupancy.
// Each tower face has its own plan: rooms, suites, the two-part gallery over the core, the stepped lift spine
// and the plant band. Radiance is in the same scene-referred units as towers-phys.ts.
// About a third of the rooms are lit, as in night photographs from 2023 to 2026. Sources are listed in meta.ts.
import * as THREE from 'three';
import { rng } from '../_kit/kit';
import { HALF, ORIGIN, TOP } from './layout';
import { CELLS, FLOORS, LAYOUTS } from './mbs-fix-data';

type C3 = [number, number, number];

const LOOK = {
  /** Share of rooms lit on the bay and garden faces, and extra rooms lit on the lowest floors. */ west: 0.29, east: 0.22, low: -0.02, elow: 0.0,
  /** Share of garden-side suites lit, and of rooms left glowing dimly. */ suite: 0.4, ghost: 0.06,
  /** How widely rooms differ in brightness. */ spread: 1.2,
  /** Strength of the gallery, the spine and the lit band on the garden side. */ gallery: 1.1, spine: 1.0, band: 0.9,
  /** Floors of the lit band. */ bands: 3,
  /** Scale of the openings across and up, on each side. */ wide: 0.95, tall: 0.95, ewide: 1.0, etall: 1.0,
  /** Brightness of a typical lit room, up close, from afar and on the garden face. */ room: 0.8, ngain: 0.75, far: 1.05, egain: 1.4,
  /** Soft ceiling on brightness. */ cap: 2.0,
  /** Lamp colours in the shade and at the fittings, and how much of that colour is kept. */ warm: [1, 0.54, 0.2] as C3, cool: [1, 0.85, 0.6] as C3, sat: 1,
  /** Extra warmth on the garden face. */ ewarm: 0.18,
  /** Unlit glass, its tint, and its gain up close and on the garden face. */ body: 0.022, tint: [0.9, 0.93, 1.1] as C3, nbody: 0.8, ebody: 1.1,
  /** Contrast of drawn curtains, light on the framing, brightness of the core, sky in the glass. */ curtain: 1, grid: 1, core: 0.6, refl: 1,
  /** Balcony edges, their thickness and variation, and light spilling into the balconies. */ slab: 0.08, eslab: 0.1, vary: 0.7, spill: 0.7,
  /** Ceiling cove, interior contrast, mullion strength, share of photographed interiors. */ cove: 1.0, contrast: 1.3, mullion: 1, photo: 0.8,
  /** Shading inside rooms seen from afar. */ shade: 1,
  /** Light passing through the glass fins and transoms. */ fin: 0.9, tr: 0.4,
  /** Filter width. */ soft: 0.55,
  /** Extra light at oblique angles. */ obl: 0.5,
  /** Wash on the soffits of the upper garden floors, and gain of the interiors up close. */ wash: 0.6, igain: 1,
  /** Share of top suites lit, share and level of rooms lit dimly behind sheers. */ top: 0.7, dim: 0.03, dimk: 0.4,
  /** Extra warmth up close. */ nwarm: 0.08,
  /** Depth of window reveals and balcony recesses, in metres. */ reveal: 0.25, depth: 1.6,
  /** Light on the framing of the bay face, and room light caught by it. */ frame: 0.014, halo: 0.2,
  /** Glow on the soffits of lit balconies. */ soff: 0.7,
  /** Extra contrast of rooms seen from afar. */ punch: 0.35,
  /** Extra light on the garden face from afar, and warmth of its slab edges. */ efar: 1.1, etint: 0.5,
  /** Share of the room left to a drawn sheer, and scale of the openings on the floors seen from the street. */ sheer: 0.2, nwide: 1.12,
  /** Per-tower offsets of the lit share. */ tw: [0.02, -0.02, 0.0] as C3, te: [-0.02, 0.0, 0.03] as C3,
  /** How fast lamp colour whitens with brightness, strength of the narrower gallery half, height of the band's openings. */ whiten: 0.7, ghalf: 0.85, btall: 0.24,
  /** Extra contrast of garden rooms from afar. */ epunch: 0.3,
};

/** Values the shader reads, four to a uniform. */
const UNIFORMS = ['room', 'ngain', 'far', 'egain', 'cap', 'sat', 'ewarm', 'body', 'nbody', 'ebody', 'curtain', 'grid', 'core', 'refl',
  'slab', 'eslab', 'vary', 'spill', 'cove', 'contrast', 'mullion', 'photo', 'shade', 'fin', 'tr', 'soft', 'obl', 'wash', 'igain', 'nwarm', 'reveal', 'depth', 'frame', 'halo', 'soff', 'punch', 'efar', 'etint', 'sheer', 'whiten', 'epunch'] as const;
const COLOURS = ['warm', 'cool', 'tint'] as const;
const NU = COLOURS.length + Math.ceil(UNIFORMS.length / 4);

function pack() {
  const v: number[] = [];
  for (const k of COLOURS) v.push(...LOOK[k], 0);
  for (const k of UNIFORMS) v.push(LOOK[k]);
  while (v.length < NU * 4) v.push(0);
  return Array.from({ length: NU }, (_, i) => new THREE.Vector4(v[i * 4], v[i * 4 + 1], v[i * 4 + 2], v[i * 4 + 3]));
}
const DEFINES = [
  ...COLOURS.map((k, i) => `#define RB_${k.toUpperCase()} uRb[${i}].rgb`),
  ...UNIFORMS.map((k, i) => `#define RB_${k.toUpperCase()} uRb[${COLOURS.length + (i >> 2)}].${'xyzw'[i & 3]}`),
].join('\n');

const CORE = 0, ROOM = 1, SUITE = 2, GALLERY = 3, SPINE = 4, PLANT = 5, BAND = 6;
const NF = 58, TW = 128, TH = NF * 6;

function decode(s: string) {
  const b = atob(s), out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}

interface Cell { x0: number; x1: number; kind: number; v: number; o0: number; o1: number; y0: number; y1: number; tone: number; seed: number; panes: number; cur: number; style: number }

// One row per face and floor. Texels 0..63 hold one metre each: first cell, light leaving it, its tone, blurred light.
// Texels from 64 hold four per cell: edges in mm; light, opening, tone; kind, seed, sill and head; panes, curtain, style.
function fill(d: Uint8Array) {
  const l = LOOK;
  const src = decode(CELLS);
  let at = 0;
  const r = rng(4127);
  const q = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let face = 0; face < 6; face++) {
    const east = face >= 3, share = east ? l.east + l.te[face - 3] : l.west + l.tw[face];
    const light = new Float32Array(NF * 64), tone = new Float32Array(NF * 64);
    const first = new Uint8Array(NF * 64);
    // Suites are ranked among themselves.
    const suites: number[] = [];
    let k = at;
    for (const li of FLOORS[face]) for (let i = 2; i < LAYOUTS[li].length; i += 3) {
      const kind = LAYOUTS[li][i];
      if (kind === SUITE) suites.push(src[k] / 255);
      if (kind >= ROOM && kind <= SPINE) k += 4;
    }
    suites.sort((a, b) => a - b);
    for (let f = 0; f < NF; f++) {
      const L = f < FLOORS[face].length ? LAYOUTS[FLOORS[face][f]] : [0, 61, CORE];
      const cells: Cell[] = [];
      const extra = east ? (f < 23 ? l.elow : 0) : l.low * Math.max(0, 1 - Math.max(0, f - 12) / 8);
      for (let i = 0; i < L.length; i += 3) {
        const x0 = i === 0 ? 0 : L[i], x1 = i + 3 >= L.length ? 61 : L[i + 1], kind = L[i + 2];
        const seed = r(), style = r(), c0 = r(), c1 = r();
        const c: Cell = { x0, x1, kind, v: 0, o0: 0.1, o1: 0.9, y0: 0.13, y1: 0.9, tone: 0.5, seed, panes: 1, cur: 0, style };
        if (kind >= ROOM && kind <= SPINE) {
          const rank = src[at] / 255, br = (src[at + 3] & 15) / 15;
          c.o0 = src[at + 1] / 255; c.o1 = src[at + 2] / 255; c.tone = (src[at + 3] >> 4) / 15;
          at += 4;
          if (kind === GALLERY) {
            // The narrower half of the gallery is a little dimmer.
            c.v = l.gallery * (0.75 + 0.45 * br) * (0.9 + 0.2 * seed) * (x1 - x0 < 7 ? l.ghalf : 1); c.y0 = 0.16; c.y1 = 0.9; c.tone = 0.55;
          } else if (kind === SPINE) { c.v = l.spine * (0.75 + 0.4 * br) * (0.9 + 0.2 * seed); c.y0 = 0.14; c.y1 = 0.9; c.tone = 0.4 + 0.2 * br; }
          else {
            const lim = kind === SUITE ? (east ? l.suite : l.top) : share + extra;
            const rk = kind === SUITE ? suites.indexOf(rank) / suites.length : rank;
            if (rk < lim) {
              // A few rooms glow only from a bedside lamp.
              const dim = c1 < 0.1 ? 0.55 : 1;
              c.v = Math.max(0.25, 1 + l.spread * ((0.65 + 0.65 * br) * dim - 1));
              if (!east && f < 15) c.v = Math.max(c.v, 0.6);
            } else if (rk < lim + l.dim) {
              c.v = l.dimk * (0.7 + 0.6 * seed);
              if (kind === ROOM) { const w = (c.o1 - c.o0) * (0.25 * c0); if (style < 0.5) c.o0 += w; else c.o1 -= w; }
            } else if (rk < lim + l.dim + l.ghost && c1 < 0.6) c.v = 0.1 + 0.1 * seed;
          }
          if (east) {
            c.y0 = 0.2; c.y1 = 0.68;
            if (kind === SUITE) { const w = 0.4 + 0.25 * c0; c.o0 = 0.08 + (0.84 - w) * style; c.o1 = c.o0 + w; c.y0 = 0.22; c.y1 = 0.68; }
          }
          if (kind <= SUITE) {
            const cx = (c.o0 + c.o1) / 2, hw = Math.min(0.47, ((c.o1 - c.o0) / 2) * (east ? l.ewide : f < 15 ? l.nwide : l.wide));
            c.o0 = Math.max(0.03, cx - hw); c.o1 = Math.min(0.97, cx + hw);
            const cy = (c.y0 + c.y1) / 2, hh = Math.min(0.46, ((c.y1 - c.y0) / 2) * (east ? l.etall : l.tall));
            c.y0 = Math.max(0.03, cy - hh); c.y1 = Math.min(0.97, cy + hh);
          }
        } else if (kind === PLANT && east && l.band > 0 && f >= 23 && f < 23 + l.bands) {
          // Floors at the plant level are lit across the garden face.
          c.kind = BAND; c.v = l.band * (0.85 + 0.3 * seed) * (c1 < 0.06 ? 0.35 : 1); c.o0 = 0.06; c.o1 = 0.94; c.y0 = 0.5 - l.btall / 2; c.y1 = 0.5 + l.btall / 2; c.tone = 1;
        }
        if (kind === ROOM || kind === SUITE) c.cur = c0 < 0.7 ? 0.6 + c0 * 0.55 : 0.15 + (c0 - 0.7) * 1.2;
        c.panes = Math.max(1, Math.round(((c.o1 - c.o0) * (x1 - x0)) / (east ? 1.7 : 1.3)));
        cells.push(c);
      }
      const row = (face * NF + f) * TW * 4;
      cells.forEach((c, i) => {
        const o = row + (64 + i * 4) * 4, a = Math.round(c.x0 * 1000), b = Math.round(c.x1 * 1000);
        d.set([a >> 8, a & 255, b >> 8, b & 255, q(c.v / 2), q(c.o0), q(c.o1), q(c.tone),
          c.kind * 40, q(c.seed), q(c.y0), q(c.y1), Math.min(15, c.panes) * 16, q(c.cur), q(c.style), 0], o);
      });
      let i = 0;
      for (let m = 0; m < 64; m++) {
        while (i < cells.length - 1 && cells[i].x1 <= m) i++;
        first[f * 64 + m] = i;
        let sum = 0, tn = 0;
        for (const c of cells) {
          if (!c.v) continue;
          const w = c.x1 - c.x0, a = c.x0 + w * c.o0, b = c.x0 + w * c.o1;
          const kk = Math.max(0, Math.min(b, m + 1) - Math.max(a, m)) * c.v;
          sum += kk; tn += kk * c.tone;
        }
        light[f * 64 + m] = sum; tone[f * 64 + m] = sum > 0 ? tn / sum : 0.5;
      }
    }
    for (let f = 0; f < NF; f++) for (let m = 0; m < 64; m++) {
      let s = 0, ws = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -3; dx <= 3; dx++) {
        const ff = f + dy, mm = m + dx;
        if (ff < 0 || ff >= NF || mm < 0 || mm > 60) continue;
        const w = (dy ? 0.5 : 1) * (4 - Math.abs(dx));
        s += w * light[ff * 64 + mm]; ws += w;
      }
      d.set([first[f * 64 + m] * 16, q(light[f * 64 + m] / 2), q(tone[f * 64 + m]), q(s / ws / 2)], ((face * NF + f) * TW + m) * 4);
    }
  }
}

const data = new Uint8Array(TW * TH * 4);
fill(data);
const tex = new THREE.DataTexture(data, TW, TH, THREE.RGBAFormat, THREE.UnsignedByteType);
tex.magFilter = tex.minFilter = THREE.NearestFilter;
tex.generateMipmaps = false;
tex.needsUpdate = true;
export const rbUniforms = { uRb: { value: pack() }, uRbCells: { value: tex } };

const f3 = (n: number) => n.toFixed(3);

export const RB_CODE = /* glsl */`
  rbDx = dFdx(vLmWorld); rbDy = dFdy(vLmWorld);
`;

export const RB_PARS = /* glsl */`
uniform vec4 uRb[${NU}];
uniform sampler2D uRbCells;
${DEFINES}
vec3 rbDx = vec3(0.0), rbDy = vec3(0.0);
float rbFar = 1.0;
float rbEastSide = 0.0;
vec3 rbSky = vec3(0.0);

struct RbC { float x0; float x1; float v; vec4 o; float tone; int kind; float seed; float panes; float cur; float style; };

vec4 rbT(int x, int row) { return texelFetch(uRbCells, ivec2(x, row), 0); }
int rbRow(int face, int f) { return face * ${NF} + clamp(f, 0, ${NF - 1}); }
vec2 rbEdges(int row, int i) { vec4 e = floor(rbT(64 + i * 4, row) * 255.0 + 0.5); return vec2(e.x * 256.0 + e.y, e.z * 256.0 + e.w) * 0.001; }
RbC rbCell(int row, int i) {
  RbC c;
  vec2 e = rbEdges(row, i);
  vec4 a = rbT(65 + i * 4, row), b = rbT(66 + i * 4, row), s = rbT(67 + i * 4, row);
  c.x0 = e.x; c.x1 = e.y; c.v = a.x * 2.0; c.o = vec4(a.y, b.z, a.z, b.w); c.tone = a.w;
  c.kind = int(b.x * 6.375 + 0.5); c.seed = b.y; c.panes = floor(s.x * 15.9375 + 0.5); c.cur = s.y; c.style = s.z;
  return c;
}
int rbFind(int row, float x) {
  int i = int(rbT(int(clamp(x, 0.0, 60.0)), row).x * 15.9375 + 0.5);
  if (x >= rbEdges(row, i).y && rbEdges(row, i).y < 60.99) i++;
  return i;
}
// Light leaving the facade at x on floor f, blended between metres.
vec2 rbMetre(int face, float x, int f) {
  if (x < 0.0 || x > 61.0 || f < 0 || f >= ${NF}) return vec2(0.0, 0.5);
  float g = clamp(x - 0.5, 0.0, 60.0); int i = int(g), r = rbRow(face, f);
  vec4 a = rbT(i, r), b = rbT(i + 1, r);
  return vec2(2.0 * mix(a.y, b.y, g - float(i)), a.y > b.y ? a.z : b.z);
}
float rbBlur(int face, vec2 p) {
  vec2 g = vec2(clamp(p.x - 0.5, 0.0, 60.0), clamp(p.y / 3.0 - 0.5, 0.0, ${NF - 2}.0));
  ivec2 i = ivec2(g); vec2 k = fract(g);
  int r = rbRow(face, i.y);
  return 2.0 * mix(mix(rbT(i.x, r).w, rbT(i.x + 1, r).w, k.x), mix(rbT(i.x, r + 1).w, rbT(i.x + 1, r + 1).w, k.x), k.y);
}

// Lamp light: warmer in the shade, near white at the fittings. Peaks are held down before filtering.
vec3 rbLamp(float k, float tone) {
  float knee = RB_CAP * 0.55, r = RB_CAP - knee;
  if (k > knee) k = knee + r * (1.0 - exp(-(k - knee) / r));
  float t = clamp(tone * (0.4 - 0.15 * RB_WHITEN) + 0.05 + (0.65 + 0.3 * RB_WHITEN) * smoothstep(0.2 + 0.25 * RB_WHITEN, 1.2 + 0.1 * RB_WHITEN, k) - RB_EWARM * rbEastSide - RB_NWARM * (1.0 - rbEastSide) * (1.0 - rbFar), 0.0, 1.0);
  vec3 c = mix(RB_WARM, RB_COOL, t);
  c /= bayL(c);
  return mix(vec3(1.0), c, RB_SAT) * k;
}

float rbPick(float h) {
  float id = floor(h * 24.0);
  // Leave out the bare wall and the close-ups of the atlas.
  return id == 6.0 ? 24.0 : id == 20.0 ? 26.0 : id == 21.0 ? 27.0 : id;
}

// Low silhouette of furniture along the sill, one piece every seg metres: 1 where it covers.
float rbFurn(float x, float y, float seg, float seed, float hgt, vec2 w) {
  float g = x / seg, id = floor(g), fx = (fract(g) - 0.5) * seg;
  float h1 = lmH(vec2(id, seed * 97.0)), h2 = lmH(vec2(id + 31.0, seed * 53.0));
  if (h1 < 0.25) return 0.0;
  float cx = (h2 - 0.5) * seg * 0.3, hw = seg * (0.22 + 0.14 * fract(h1 * 7.0));
  float top = hgt * (h1 < 0.7 ? 0.5 + 0.4 * h2 : h1 < 0.92 ? 0.9 + 0.3 * h2 : 1.7);
  if (h1 >= 0.92) hw *= 0.5;
  // Rounded top.
  float u = clamp((fx - cx) / hw, -1.0, 1.0);
  top -= 0.08 * u * u * u * u;
  return tpBox(fx, cx - hw, cx + hw, w.x) * tpBox(y, -1.0, top, w.y);
}

// Interior of one room, relative to its mean. p in 0..1 over the opening, size and w in metres, r = ray.
float rbInside(RbC c, vec2 p, vec2 size, vec3 r, vec2 w) {
  vec2 m = p * size;
  float s1 = fract(c.seed * 7.31), s2 = fract(c.seed * 13.7), s3 = fract(c.seed * 29.3), s4 = fract(c.seed * 41.9);
  vec2 ww = max(w, vec2(0.012));
  vec2 sl = r.xy / r.z;
  sl /= 1.0 + abs(sl) * vec2(1.4, 1.6);
  float l;
  if (c.kind == 6) return 0.8 + 0.5 * smoothstep(0.1, 0.8, p.y);
  // The bright cove runs just under the head of the opening.
  float coveY = size.y - 0.2;
  float cove = tpBox(m.y, coveY - 0.16, coveY + 0.14, ww.y) * tpBox(m.x, 0.06, size.x - 0.06, ww.x);
  if (c.kind == 3 || c.kind == 4) {
    // Gallery and lift lobby: an evenly washed wall under the cove, seating and people along the sill.
    float bx = m.x + sl.x * 1.2;
    l = 0.7 + 0.45 * exp(-max(coveY - m.y, 0.0) / 1.0);
    float n = max(1.0, floor(size.x / 1.6 + 0.5)), g = bx / size.x * n, fx = (fract(g) - 0.5) * 2.0;
    float sp = 0.4 + 0.6 * (1.0 - p.y);
    l += 0.3 * exp(-fx * fx / (sp * sp)) * (0.6 + 0.8 * lmH(vec2(floor(g), c.seed * 91.0)));
    l *= 1.0 - 0.2 * tpBox(m.y, -1.0, 0.9, ww.y);
    l += 0.3 * tpBox(m.y, 0.88, 0.95, ww.y);
    float fu = rbFurn(m.x + sl.x * 0.6 + 20.0, m.y, 0.8, c.seed, 0.5, ww);
    l = mix(l, l * 0.3, fu * (c.kind == 4 ? 0.6 : 1.0));
    return l + 1.3 * RB_COVE * cove;
  }
  float mode = c.style;
  if (rbEastSide > 0.5) {
    // Seen over the balustrade: the lit wall under the ceiling, a darker side wall and chair backs.
    float side = s2 > 0.5 ? p.x : 1.0 - p.x;
    l = 0.85 + 0.4 * smoothstep(0.0, 1.0, p.y);
    l *= mix(1.1, 0.8, side * (0.4 + 0.8 * s1));
    float wallE = 0.15 + 0.2 * s3;
    l *= 1.0 - 0.35 * tpBox(side, wallE + 0.5, 2.0, ww.x / size.x) * step(0.45, mode);
    if (RB_PHOTO > 0.0 && phOn() > 0.0) {
      vec2 pp = vec2(0.3 + 0.1 * s1 + (s2 > 0.5 ? 1.0 - p.x : p.x) * 0.55, 0.25 + 0.7 * p.y);
      float ph = bayL(phRoom(rbPick(fract(c.seed * 17.31)), pp, vec2(ww.x / size.x * 0.55, 0.0), vec2(0.0, ww.y / size.y * 0.7))) / 0.47;
      l *= mix(1.0, clamp(ph, 0.4, 1.6), RB_PHOTO * 0.7);
    }
    l += 0.9 * RB_COVE * tpBox(p.y, 0.7, 0.95, ww.y / size.y) * (mode < 0.75 ? 1.0 : 0.3);
    l = mix(l, l * 0.45, rbFurn(m.x + 10.0 * s1, m.y, 1.3, c.seed, 0.22, ww) * step(0.4, s2));
    float dl = 0.08 + 0.4 * s4 * step(0.6, s3);
    return mix(0.4 + 0.3 * p.y, l, tpBox(side * size.x, dl, 99.0, ww.x));
  }
  // A guest room after the night photographs: an evenly washed back wall under a bright cove, one side wall
  // turned to the street, drapes at the edges and low furniture against the sill.
  float flip = abs(sl.x) > 0.12 ? step(0.0, sl.x) : step(0.5, s2);
  float u = mix(p.x, 1.0 - p.x, flip), um = u * size.x;
  float ex = ww.x / size.x, ey = ww.y / size.y;
  float look = clamp(mix(-sl.x, sl.x, flip), -0.6, 0.6);
  float sw = clamp(0.12 + 0.12 * s3 + 0.35 * look, 0.06, 0.45);
  float ch = clamp(0.16 + 0.08 * s4 + 0.2 * sl.y, 0.12, 0.34);
  float dep = clamp(u / sw, 0.0, 1.0);
  float cl = 1.0 - ch * (0.45 + 0.55 * dep);
  float isC = tpBox(p.y, cl, 2.0, ey);
  float isS = tpBox(u, -1.0, sw, ex);
  float dy = max(cl - p.y, 0.0);
  float bu = clamp((u - sw) / (1.0 - sw), 0.0, 1.0);
  float hx = 0.3 + 0.4 * s1;
  // Back wall, brightest under the cove.
  float lb = 0.45 + 0.8 * exp(-dy / 0.35);
  lb *= 1.0 + (s3 - 0.5) * 0.7 * (bu - 0.5);
  if (mode < 0.25) {
    // Downlights scalloping the wall.
    float n = max(2.0, floor(size.x / 1.3)), fx = (fract(bu * n) - 0.5) * 2.0, sp = 0.35 + 1.1 * dy;
    lb = 0.5 + 1.0 * exp(-fx * fx / (sp * sp)) * exp(-dy / 0.7);
  } else if (mode > 0.82) {
    // Lit mainly by a lamp.
    vec2 q2 = vec2((bu - hx) * 1.2, p.y - 0.4);
    lb = 0.4 + 1.6 / (1.0 + dot(q2, q2) * 9.0);
  }
  // Headboard, a picture or doorway, and a bedside lamp.
  float hb = tpBox(bu, hx - 0.3, hx + 0.3, ex) * tpBox(p.y, -1.0, 0.3 + 0.12 * s3, ey);
  lb *= 1.0 - 0.45 * hb;
  if (mode > 0.25 && mode < 0.45) lb *= 1.0 - 0.55 * tpBox(bu, 0.68, 0.95, ex) * tpBox(p.y, -1.0, cl - 0.06, ey);
  else if (mode > 0.6 && mode < 0.82) lb *= 1.0 - 0.3 * tpBox(bu, hx - 0.16, hx + 0.16, ex) * tpBox(p.y, 0.48, 0.66, ey);
  vec2 lq = vec2((bu - (hx > 0.5 ? hx - 0.4 : hx + 0.4)) * 1.5, p.y - 0.4);
  float ld = dot(lq, lq);
  lb += step(0.3, s4) * (1.4 * (1.0 - smoothstep(0.002, 0.004 + ey * 0.1, ld)) + 0.5 / (1.0 + ld * 25.0));
  if (RB_PHOTO > 0.0 && phOn() > 0.0) {
    vec2 h = phBox(p, phEase(r), vec3(size, 2.4), 0.7);
    float span = clamp(size.x / 6.0, 0.45, 0.75);
    if (flip > 0.5) h.x = 1.0 - h.x;
    vec2 pp = vec2(0.22 + (0.76 - span) * s1 + h.x * span, h.y);
    float ph = bayL(phRoom(rbPick(fract(c.seed * 17.31)), pp, vec2(ww.x / size.x * span, 0.0), vec2(0.0, ww.y / size.y))) / 0.47;
    lb = mix(lb, pow(max(ph, 0.05), 1.7) * (0.55 + 0.75 * p.y), RB_PHOTO);
  }
  float ls = (0.3 + 0.5 * exp(-dy / 0.45)) * (0.7 + 0.6 * dep) * (s1 > 0.65 ? 1.9 : 1.0);
  float lc = (1.1 + 0.6 * exp(-max(p.y - cl, 0.0) / 0.1)) * (mode > 0.82 ? 0.45 : 1.0);
  l = mix(mix(lb, ls, isS), lc, isC);
  // Cove along the head of the glazing.
  l += (mode > 0.82 ? 0.2 : 2.0) * RB_COVE * cove;
  // Low furniture against the glass.
  float fu = rbFurn(um - look * 0.3 + 20.0 * s1, m.y, 1.1 + 0.5 * s3, c.seed, 0.42, ww) * step(0.2, fract(s4 * 9.1));
  l = mix(l, l * 0.25, fu);
  // Drapes gathered at the edges, now and then drawn across one side; or a sheer.
  float fold = 1.0 + 0.15 * sin(m.x * 18.0 + c.seed * 20.0) * (1.0 - smoothstep(0.04, 0.12, ww.x));
  float dl = 0.1 + 0.25 * s1, dr = 0.08 + 0.2 * s3;
  float dm = fract(s4 * 3.3 + s1);
  if (dm < 0.18) dl = size.x * (0.25 + 0.15 * s2);
  float open = tpBox(um, dl, size.x - dr, ww.x + 0.04);
  if (dm > 1.0 - RB_SHEER) l = mix(l, (0.6 + 0.6 * p.y) * fold + 0.3 * l, 0.8 * (fract(dm * 17.0) > 0.6 ? 1.0 : tpBox(u, 0.45, 2.0, ex)));
  return mix((0.22 + 0.25 * p.y) * fold, l * 1.1, open);
}

// Unlit glazing of one cell, relative to the body level. o in the cell, wc its footprint.
float rbDark(RbC c, vec2 o, vec2 wc, float res, vec2 p, vec2 w, int f) {
  float cw = c.x1 - c.x0;
  if (c.kind == 0) {
    // Core: flat dark glass in a faint grid.
    float g = TP_BAY / 3.0;
    float pane = mbCov(p.x / g, 0.5, 0.44, w.x / g) * mbCov(o.y, 0.5, 0.4, wc.y);
    float v = mix(0.5, lmH(vec2(floor(p.x / g), float(f))), res);
    return RB_CORE * mix(0.55, 1.0 + 0.5 * v, pane);
  }
  if (c.kind == 5) return 0.55 + 0.35 * mbCov(o.y * 8.0, 0.5, 0.25, wc.y * 8.0);
  // Drawn curtains behind each pane, framed by dark slab bands and mullions.
  float n = max(2.0, floor(cw / 1.4 + 0.5));
  float pane = tpBox(o.x, 0.07, 0.93, wc.x) * tpBox(o.y, 0.13, 0.9, wc.y) * (1.0 - 0.8 * mbCov(o.x * n, 0.0, 0.05, wc.x * n));
  float cur = mix(0.65, c.cur, RB_CURTAIN * mix(0.7, 1.0, res));
  float pv = mix(0.5, lmH(vec2(floor(o.x * n) + c.seed * 50.0, float(f))), res);
  float fold = 1.0 + 0.1 * sin(p.x * 14.0 + c.seed * 9.0) * (1.0 - smoothstep(0.05, 0.2, w.x));
  float half_ = c.style < 0.3 ? mix(0.45, 1.0, tpBox(o.x, 0.0, 0.4 + c.style, wc.x)) : 1.0;
  return mix(0.4, (0.45 + 1.5 * cur * half_) * (0.85 + 0.3 * pv) * fold * (0.85 + 0.3 * o.y), pane);
}

// Filtered glazing at p (metres). Returns light in rgb and unlit level in a.
vec4 rbGlaze(int face, vec2 p, vec2 fw, vec3 r, float gain, float lift) {
  vec2 w = clamp(fw * RB_SOFT, vec2(0.004), vec2(2.6, 3.0));
  float res = 1.0 - smoothstep(0.5, 1.6, max(w.x, w.y));
  float det = 1.0 - smoothstep(0.22, 0.7, max(w.y, w.x * 0.6));
  int f0 = int(floor(p.y / 3.0 - 0.5));
  vec4 acc = vec4(0.0);
  for (int j = 0; j < 2; j++) {
    int f = f0 + j;
    float fy = (p.y - float(f) * 3.0) / 3.0, wy = w.y / 3.0;
    float cy = tpBox(fy, 0.0, 1.0, wy);
    if (cy <= 0.0) continue;
    if (f < 0 || f > 56) { acc.a += 0.5 * cy; continue; }
    int row = rbRow(face, f);
    int i0 = rbFind(row, p.x);
    vec2 e = rbEdges(row, i0);
    int i1 = p.x < 0.5 * (e.x + e.y) ? i0 - 1 : i0 + 1;
    for (int k = 0; k < 2; k++) {
      int i = k == 0 ? i0 : i1;
      if (i < 0 || (k == 1 && i1 > i0 && e.y > 60.99)) continue;
      RbC c = rbCell(row, i);
      float cw = c.x1 - c.x0;
      vec2 o = vec2((p.x - c.x0) / cw, fy), wc = vec2(w.x / cw, wy);
      float cx = tpBox(p.x, c.x0 < 0.01 ? -9.0 : c.x0, c.x1 > 60.99 ? 99.0 : c.x1, w.x);
      if (cx <= 0.0) continue;
      acc.a += rbDark(c, o, wc, res, p, w, f) * cx * cy;
      if (c.v <= 0.0) continue;
      vec4 op = c.o;
      op.yw = max(op.yw - lift, vec2(0.05));
      float cov = tpBox(o.x, op.x, op.z, wc.x) * tpBox(o.y, op.y, op.w, wc.y);
      vec2 size = (op.zw - op.xy) * vec2(cw, 3.0);
      if (face < 3 && RB_HALO > 0.0 && cov < 1.0) {
        // Room light caught by the slab edge below and the piers beside the opening.
        vec2 mm = (o - op.xy) * vec2(cw, 3.0);
        vec2 dd = max(max(-mm, mm - size), 0.0);
        float hl = exp(-dd.x / 0.22) * exp(-dd.y / (mm.y < 0.0 ? 0.3 : 0.14));
        acc.rgb += rbLamp(c.v * RB_ROOM * gain * 0.16 * RB_HALO, c.tone * 0.5) * hl * (1.0 - cov) * cx * cy;
      }
      if (cov <= 0.0) continue;
      vec2 q = clamp((o - op.xy) / (op.zw - op.xy), 0.0, 1.0);
      // From afar: bright under the ceiling, shaded at the sill, one side a little brighter.
      float s1 = fract(c.seed * 7.31);
      float fl = 0.6 + 0.65 * q.y + 0.35 * RB_COVE * smoothstep(0.6, 1.0, q.y) + (s1 - 0.5) * 0.7 * (q.x - 0.5);
      if (c.kind == 6) fl = 1.1;
      if (c.kind == 3 || c.kind == 2) {
        float n = max(2.0, floor(size.x / 1.8 + 0.5));
        fl *= 0.7 + 0.6 * lmH(vec2(floor(q.x * n), c.seed * 91.0));
      }
      float l = mix(1.0, fl, res * RB_SHADE);
      if (det > 0.0) {
        float li = max(1.0 + (rbInside(c, q, size, r, w) - 1.0) * RB_CONTRAST, 0.05) * RB_IGAIN;
        if (face < 3 && RB_REVEAL > 0.0) {
          // Recessed opening: the jamb and head the view turns toward catch the room's light, the near edges fall in shade.
          vec2 mm = q * size, sh = clamp(r.xy / r.z, vec2(-2.0), vec2(2.0)) * RB_REVEAL;
          vec2 sw = min(abs(sh), size * vec2(0.25, 0.1)) + 0.05;
          float ex = sh.x > 0.0 ? size.x - mm.x : mm.x, ey = sh.y > 0.0 ? size.y - mm.y : mm.y;
          float jx = tpBox(ex, -1.0, sw.x, w.x), jy = tpBox(ey, -1.0, sw.y, w.y);
          float nx = size.x - ex;
          li *= 1.0 - 0.4 * exp(-nx / 0.2);
          li = mix(li, (0.25 + 0.4 * ex / sw.x) * (0.6 + 0.6 * q.y), jx);
          li = mix(li, 0.7 + 0.6 * ey / sw.y, jy * 0.6);
        }
        l = mix(l, li, det);
      }
      float mun = c.panes > 1.0 ? mbCov(q.x * c.panes, 0.0, 0.06 * c.panes / size.x, w.x * c.panes / size.x) : 0.0;
      if (face < 3) mun = max(mun, tpBox(fy, 0.752, 0.782, wy));
      l *= 1.0 - 0.9 * RB_MULLION * mun * mix(0.5, 1.0, det) * (c.kind == 6 ? 0.3 : 1.0);
      if (c.kind == 6) { vec3 bc = vec3(1.0, 0.86, 0.68); acc.rgb += bc / bayL(bc) * min(c.v * RB_ROOM * gain * l, RB_CAP * 0.8) * cov; continue; }
      acc.rgb += rbLamp(c.v * RB_ROOM * gain * l, c.tone) * cov;
    }
  }
  return acc;
}

// Body of the unlit glass at height h.
vec3 rbBody(float h, float x, float face) {
  float low = exp(-max(h - 10.0, 0.0) / 45.0);
  float sheen = 0.85 + 0.3 * lmN(vec2(x * 0.04 + face * 7.0, h * 0.025));
  vec3 t = mix(RB_TINT, vec3(1.1, 0.98, 0.85), 0.4 * low);
  return t / bayL(t) * RB_BODY * sheen * (1.0 + 0.4 * low) * mix(RB_NBODY, 1.0, rbFar);
}

vec3 rbWest(int t, vec2 p, vec2 fw, vec3 r, float far) {
  float cover = clamp(abs(r.x) / r.z * 0.8 / TP_BAY, 0.0, 1.0);
  vec4 g = rbGlaze(t, p, fw, r, mix(RB_NGAIN, RB_FAR, far) * (1.0 + RB_OBL * cover), 0.0);
  float bx = p.x / TP_BAY, bw = fw.x / TP_BAY;
  // Fin lines and slab transoms catch a little of the city's light.
  float fin = mbCov(bx, 0.0, 0.025, bw), tr = mbCov(p.y / 3.0, 0.0, 0.04, fw.y / 3.0);
  vec3 body = rbBody(p.y, p.x, float(t));
  vec3 c = body * g.a + rbSky * (0.6 + 0.4 * min(g.a, 1.5)) + body * (fin + 0.5 * tr) * RB_GRID;
  if (RB_FRAME > 0.0) {
    // Fin edges, the brackets that hold them at each floor and the slab edges.
    float fl = p.y / 3.0, wy = fw.y / 3.0;
    float edgeL = mbCov(bx, 0.0, 0.015, bw), slabL = mbCov(fl, 0.0, 0.04, wy);
    float brk = mbCov(bx, 0.0, 0.07, bw) * mbCov(fl, 0.0, 0.1, wy);
    float low = 0.7 + 0.8 * exp(-max(p.y - 10.0, 0.0) / 60.0);
    float vary = 0.75 + 0.5 * lmN(vec2(p.x * 0.08 + float(t) * 3.0, p.y * 0.05));
    vec3 fc = vec3(0.95, 0.97, 1.08) * RB_FRAME * low * vary;
    c += fc * (edgeL + 0.4 * slabL + 1.2 * brk);
  }
  vec3 gl = g.rgb * (1.0 - 0.6 * fin * (1.0 - 0.6 * far));
  if (RB_PUNCH > 0.0) {
    // From afar, hold the cores of lit rooms apart from the dark glass between them.
    float gl0 = max(bayL(gl), 1e-4);
    gl *= mix(1.0, clamp(pow(gl0 / 0.35, RB_PUNCH), 0.35, 1.4), far);
  }
  return c + gl;
}

// Light of the room behind x on floor f of the garden face: strength, tone, and how near the opening.
vec3 rbBay(int face, float x, int f) {
  if (f < 0 || f > 56) return vec3(0.0, 0.5, 0.0);
  int row = rbRow(face, f);
  float xx = clamp(x, 0.0, 60.9);
  int i = rbFind(row, xx);
  RbC c = rbCell(row, i);
  float cw = c.x1 - c.x0, a = c.x0 + cw * c.o.x, b = c.x0 + cw * c.o.z;
  float d = max(max(a - xx, xx - b), 0.0);
  vec3 o = vec3(c.v, c.tone, exp(-d / 1.1));
  // The neighbour in the same double bay spills across too.
  int j = xx < 0.5 * (c.x0 + c.x1) ? i - 1 : i + 1;
  float mid = xx < 0.5 * (c.x0 + c.x1) ? c.x0 : c.x1;
  if (j >= 0 && mid > 0.1 && mid < 60.9 && mod(floor(mid / TP_BAY + 0.5), 2.0) < 0.5) {
    RbC n = rbCell(row, j);
    float nw = n.x1 - n.x0, na = n.x0 + nw * n.o.x, nb = n.x0 + nw * n.o.z;
    float nk = exp(-max(max(na - xx, xx - nb), 0.0) / 1.1);
    if (n.v * nk > o.x * o.z) o = vec3(n.v, n.tone, nk);
  }
  return o;
}

// Garden face seen whole: slab edges, party walls and the recessed balconies behind them. p on the plane of the slab edges.
vec3 rbEast(int t, vec2 p, vec2 fw, vec3 r, float far) {
  int face = t + 3;
  float ef = smoothstep(250.0, 500.0, distance(vLmWorld, cameraPosition));
  float gain = mix(1.0, RB_EFAR, ef) * RB_EGAIN;
  vec2 s = clamp(r.xy / r.z, vec2(-3.0), vec2(3.0));
  vec2 w = clamp(fw * RB_SOFT, vec2(0.004), vec2(3.0));
  float fl = p.y / 3.0, wy = w.y / 3.0;
  float bb = (p.x / TP_BAY + 1.0) * 0.5, bw = w.x / (TP_BAY * 2.0);
  float e = RB_ESLAB;
  float slab = mbCov(fl, 0.0, e, wy);
  float wall = max(mbCov(bb, 0.0, 0.025, bw), max(tpBox(p.x, -9.0, 0.5, w.x), tpBox(p.x, 60.5, 99.0, w.x)));
  float solid = max(slab, wall);
  int f = int(floor(fl));
  float fy = fract(fl);
  float res = 1.0 - smoothstep(0.2, 0.6, wy);
  float blur = rbBlur(face, p);
  vec3 body = rbBody(p.y, p.x, float(face)) * RB_EBODY;
  float up = RB_WASH * smoothstep(46.0, 53.0, float(f));
  float vary = max(0.3, 1.0 + RB_VARY * (0.7 * (lmN(vec2(p.x * 0.12 + float(t) * 5.0, p.y * 0.25)) - 0.5) + 0.3 * (lmH(vec2(floor(bb), floor(fl + 0.5))) - 0.5)));
  vec3 et = mix(RB_TINT, vec3(1.1, 0.97, 0.82), RB_ETINT);
  vec3 edge = et / bayL(et) * RB_SLAB * vary * (1.0 + 0.4 * exp(-max(p.y - 10.0, 0.0) / 50.0));
  float k = RB_ROOM * gain;

  // How far the view travels across the recess before it reaches the glazing, in metres.
  float open = 3.0 * (1.0 - 2.0 * e);
  vec2 sh = s * RB_DEPTH;
  float soffH = clamp(abs(sh.y), 0.45, 0.62);
  sh.x = clamp(sh.x, -1.2, 1.2);
  // Keep the lit part of the room inside what the soffit leaves in view.
  vec2 gp = vec2(p.x + sh.x * 0.3, p.y);
  vec4 g = rbGlaze(face, gp, fw, r, gain, sh.y > 0.0 ? (soffH - 0.45) / 3.0 : -0.1);
  if (RB_EPUNCH > 0.0) {
    float gl0 = max(bayL(g.rgb), 1e-4);
    g.rgb *= mix(1.0, clamp(pow(gl0 / 0.35, RB_EPUNCH), 0.35, 1.4), ef);
  }
  // Soffit (or floor) and the cheek of the party wall the view turns toward.
  float ym = (fy - e) * 3.0;
  float fromY = sh.y > 0.0 ? open - ym : ym;
  float soff = tpBox(fromY, -3.0, soffH, w.y);
  float bxm = fract(bb) * TP_BAY * 2.0;
  float fromX = sh.x > 0.0 ? TP_BAY * 2.0 - bxm : bxm;
  float cheekW = max(abs(sh.x), 0.3) * 0.8;
  float cheek = tpBox(fromX, -3.0, cheekW, w.x) * (1.0 - soff);

  vec3 bay = rbBay(face, gp.x, f);
  float glow = bay.x * bay.z;
  float wide = bay.x * (0.2 + 0.8 * bay.z);
  float dep = clamp(fromY / soffH, 0.0, 1.0);
  float depx = clamp(fromX / cheekW, 0.0, 1.0);
  // The lit band at the plant level is a row of thin, cool strips with little spill.
  float inBand = (f >= 23 && f <= 25) ? 0.2 : 1.0;
  float sk = RB_SOFF * (1.0 + 0.4 * up) * mix(1.0, 0.6, ef) * inBand;
  float amb = blur * (0.015 + 0.06 * up) * RB_SPILL * inBand;
  // Shade under the slab on unlit bays.
  float occ = 1.0 - 0.45 * exp(-max(fromY - soffH, 0.0) / 0.6);
  vec3 back = body * g.a * 0.8 * occ + g.rgb + rbLamp((glow * 0.05 * sk + amb) * k, bay.y * 0.5);
  vec3 soffC = edge * (0.2 + 0.15 * dep) + rbLamp((mix(glow, wide, 0.3 + 0.7 * up) * sk * (0.3 + 0.7 * dep) + amb * 1.5) * k, bay.y * 0.5);
  vec3 cheekC = edge * (0.3 + 0.15 * depx) + rbLamp((wide * sk * (0.1 + 0.45 * depx) + amb) * k, bay.y * 0.5);
  vec3 inner = mix(mix(back, cheekC, cheek), soffC, soff);
  vec3 avg = body * g.a * 0.7 + g.rgb * 0.8 + rbLamp((glow * sk * 0.1 + amb) * k, bay.y * 0.5);
  inner = mix(avg, inner, res);
  // Slab edges: a lit lip over a darker underside.
  float lip = mix(1.0, 0.65 + 0.7 * smoothstep(-e, e, fract(fl + 0.5) - 0.5), res);
  edge = edge * mix(0.8, lip, slab) + rbLamp((blur * 0.06 + glow * 0.02) * RB_ROOM * RB_SPILL * (fl > 22.5 && fl < 26.5 ? 0.3 : 1.0), 0.3);
  return mix(inner, edge, solid);
}

vec3 rbCap(vec3 c) { return bayCap(c, RB_CAP * 0.7, RB_CAP * 1.2); }

// Footprint of a pixel on a facade plane, in metres along the arc and up.
vec2 rbFoot(vec2 no, vec2 ea, vec3 V) {
  vec3 a = vec3(dot(rbDx.xz, no), rbDx.y, dot(rbDx.xz, ea)), b = vec3(dot(rbDy.xz, no), rbDy.y, dot(rbDy.xz, ea));
  vec2 s = V.xy / (abs(V.z) < 0.15 ? 0.15 * (V.z < 0.0 ? -1.0 : 1.0) : V.z);
  vec2 A = a.xy - s * a.z, B = b.xy - s * b.z;
  return clamp(vec2(length(vec2(A.x, B.x)), length(vec2(A.y, B.y))), vec2(0.002), vec2(8.0));
}

vec3 rbShade(int kind, vec2 uv, vec4 t0, vec3 Nw) {
  vec3 Pl = vLmWorld - vec3(${ORIGIN.map(f3).join(', ')});
  float h = max(Pl.y, 0.0);
  vec2 q = Pl.xz - vec2(-330.3, -208.9);
  vec2 ea = normalize(q), no = vec2(ea.y, -ea.x);
  vec3 P = vec3((0.729548 - atan(q.y, q.x)) * 538.0, Pl.y, length(q) - 538.0);
  float dist = distance(vLmWorld, cameraPosition);
  vec3 Vw = (cameraPosition - vLmWorld) / dist;
  vec3 N = vec3(dot(Nw.xz, no), Nw.y, dot(Nw.xz, ea));
  vec3 V = vec3(dot(Vw.xz, no), Vw.y, dot(Vw.xz, ea));
  float far = smoothstep(150.0, 600.0, dist);
  rbFar = far;
  float nv = clamp(abs(V.z), 0.0, 1.0);
  float F = 0.08 + 0.92 * pow(1.0 - nv, 5.0);
  rbSky = tpEnv(reflect(-Vw, vec3(-ea.x, 0.0, -ea.y)), h, 0.15) * F * 1.5 * RB_REFL;
  if (kind == 0) {
    int t = int(floor(uv.x / 183.0 + 0.2));
    vec2 p = vec2(61.0 - (uv.x - float(t) * 183.0), uv.y);
    vec3 r = vec3(V.x, -V.y, max(abs(V.z), 0.1));
    return rbCap(rbWest(t, p, tpFw, r, far));
  }
  int t = tpTower(P.x);
  float ts = tpPick(TP_TS, t), sh = tpPick(TP_SH, t);
  vec4 sc = tpSec(t, h);
  vec2 s = V.xy / max(abs(V.z), 0.15);

  bool westSide = kind == 26 || (kind == 22 && t0.y > 0.35) || (kind == 23 && P.z < 0.0);
  if (westSide) {
    // Glass fins and transoms in front of the bay face.
    float out_ = max(sc.x - P.z, 0.0);
    vec2 hit = P.xy - s * out_;
    vec2 p = vec2(61.0 - (hit.x - ts + ${f3(HALF)}), hit.y);
    vec3 r = vec3(V.x, -V.y, max(abs(V.z), 0.1));
    vec2 fw = rbFoot(no, ea, V);
    vec3 body = rbBody(h, p.x, float(t));
    if (kind == 26) {
      vec3 through = rbWest(t, p, fw, r, far);
      float joint = mbCov(h / 3.0, 0.0, 0.03, max(tpFw.y, 0.01) / 3.0);
      vec3 finC = body * (0.15 + 0.4 * uv.x) * RB_GRID + vec3(0.95, 0.97, 1.08) * RB_FRAME * 0.35 * uv.x;
      if (RB_HALO > 0.0) {
        float lx = 61.0 - (floor((P.x - ts + ${f3(HALF)}) / TP_BAY + 0.5) * TP_BAY);
        vec2 here = rbMetre(t, lx - sign(N.x) * 1.2, int(floor(h / 3.0)));
        finC += rbLamp(here.x * RB_ROOM * 0.12 * RB_HALO * (1.0 - uv.x) * tpBox(fract(h / 3.0), 0.15, 0.9, 0.1), here.y * 0.5);
      }
      return rbCap(through * RB_FIN * (1.0 - 0.6 * joint) + finC);
    }
    float blur = rbBlur(t, vec2(61.0 - (P.x - ts + ${f3(HALF)}), h));
    vec3 c = body * (N.y < -0.5 ? 0.45 : 0.8) * RB_GRID + rbLamp(blur * RB_ROOM * 0.04 * RB_SPILL, 0.4);
    c += vec3(0.95, 0.97, 1.08) * RB_FRAME * (N.y < -0.5 ? 0.5 : 1.0) * (0.7 + 0.8 * exp(-max(h - 10.0, 0.0) / 60.0));
    if (RB_HALO > 0.0) {
      // Ledges and fin edges pick up light from the room beside them.
      vec2 here = rbMetre(t, p.x, int(floor((h + (N.y < -0.5 ? -1.0 : 1.0)) / 3.0)));
      c += rbLamp(here.x * RB_ROOM * 0.1 * RB_HALO, here.y * 0.5);
    }
    // Thin transoms pass part of the light behind them.
    return rbCap(mix(c, rbWest(t, p, fw, r, far), RB_TR));
  }

  // Garden face.
  rbEastSide = 1.0;
  int face = t + 3;
  float x = P.x - ts - sh + ${f3(HALF)};
  vec3 r = vec3(-V.x, -V.y, max(abs(V.z), 0.1));
  if (kind == 2 && tpU.x < 0.5) return rbCap(rbEast(t, vec2(uv.x - floor(uv.x / 183.0 + 0.2) * 183.0, uv.y), tpFw, r, far));
  float depth = clamp(sc.w - P.z, 0.0, 2.4);
  // From afar the whole balcony is drawn on the plane of the slab edges, so thin slabs stay steady.
  float flat_ = kind == 2 ? 1.0 : smoothstep(120.0, 260.0, dist);
  vec3 whole = vec3(0.0);
  if (flat_ > 0.0) {
    vec2 hit = vec2(x, P.y) + s * depth;
    whole = rbEast(t, hit, rbFoot(no, ea, V), r, far);
    if (flat_ >= 1.0) return rbCap(whole);
  }
  vec3 body = rbBody(h, x, float(face)) * RB_EBODY;
  vec3 et = mix(RB_TINT, vec3(1.1, 0.97, 0.82), RB_ETINT);
  vec3 edge = et / bayL(et) * RB_SLAB * (1.0 + 0.4 * exp(-max(h - 10.0, 0.0) / 50.0));
  vec3 c;
  if (kind == 1) {
    vec2 p = vec2(uv.x - floor(uv.x / 183.0 + 0.2) * 183.0, uv.y);
    vec4 g = rbGlaze(face, p, tpFw, r, mix(1.0, RB_EFAR, far) * RB_EGAIN, clamp(r.y / r.z * 0.3, 0.0, 0.15));
    vec2 here = rbMetre(face, p.x, int(floor(p.y / 3.0)));
    c = body * g.a * 0.8 + g.rgb + rbLamp(here.x * RB_ROOM * 0.1 * RB_SPILL, here.y);
  } else {
    float grain = 0.9 + 0.2 * lmN(vec2(P.x * 0.8, h * 0.8 + P.z));
    float blur = rbBlur(face, vec2(x, h));
    float near_ = depth / 2.0;
    float k = RB_ROOM * RB_SPILL * (0.5 + RB_SOFF);
    if (N.y < -0.5) {
      vec2 b = rbMetre(face, x, int(floor((h - 1.0) / 3.0)));
      c = edge * 0.5 + rbLamp((b.x * (0.15 + 0.35 * near_) + blur * 0.08) * k, b.y);
    } else if (N.y > 0.5) {
      vec2 b = rbMetre(face, x, int(floor((h + 1.0) / 3.0)));
      c = edge * 0.6 + rbLamp((b.x * (0.1 + 0.3 * near_) + blur * 0.06) * k, b.y);
    } else if (abs(N.x) > 0.5) {
      vec2 b = rbMetre(face, x + sign(N.x) * 1.5, int(floor(h / 3.0)));
      c = edge * 0.55 + rbLamp((b.x * (0.08 + 0.25 * near_) + blur * 0.06) * k, b.y);
    } else {
      c = edge * (kind == 23 ? 0.6 : 1.0) + rbLamp(blur * 0.06 * k, 0.4);
    }
    c *= grain;
  }
  return rbCap(mix(c, whole, flat_));
}
`;

/** Fragments of the hotel glazing, its fins and balconies. Needs tpMine. */
export const RB_LIT = /* glsl */`
  bool rbMine = false;
  if (tpMine) {
    float wh = vLmWorld.y - ${f3(ORIGIN[1])};
    if (bayKind <= 2 || bayKind == 26) rbMine = true;
    else if (wh < ${(TOP + 1).toFixed(1)} && (bayKind == 22 || bayKind == 23)) {
      rbMine = bayKind == 22 ? (t0.y > 0.35 || t0.y < 0.25) : !(wh > 57.5 && wh < 60.6 && bayAlong() < 13.0);
    }
  }
  if (rbMine) {
    totalEmissiveRadiance = mix(baySum(), rbShade(bayKind, vLmUv, t0, lmWorldN) / bayExp(), bayOn());
    reflectedLight.directDiffuse = vec3(0.0); reflectedLight.indirectDiffuse = vec3(0.0);
    reflectedLight.directSpecular = vec3(0.0); reflectedLight.indirectSpecular = vec3(0.0);
  } else
`;
