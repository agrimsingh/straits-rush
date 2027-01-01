import * as THREE from 'three';
import type { Vec3 } from '../../../sim/kart/types';
import type { GreyboxLayout, RoadSample } from '../layout/types';
import { Batch, up, v3 } from './geom';
import type { SurfaceUniforms } from './materials';
import { at, headingAt, isRampSeg, outer, type Track } from './track';

export type LaunchKind = 'gap' | 'ledge' | 'glide';

/** A place where the ribbon ends abruptly. */
export interface Launch {
  kind: LaunchKind;
  /** Start of the built-in lip and the lip itself. */
  s0: number;
  lip: number;
  /** Where ground resumes. */
  land: number;
  i0: number;
  iLip: number;
  iLand: number;
  drop: number;
  gap: number;
  launch: number;
}

export interface Canal { t: Track; i0: number; i1: number; s0: number; s1: number }
export interface Exit { side: Track; s: number; dir: number; to: number }

export function findLaunches(t: Track, layout: GreyboxLayout): Launch[] {
  const out: Launch[] = [];
  for (let i = 0; i < t.segCount; i++) {
    if (t.solid(i) || !t.isSolid(i - 1)) continue;
    let j = i;
    while (j < i + t.n && (t.ribbon.closed || j < t.segCount) && !t.isSolid(j)) j++;
    if (!t.isSolid(j)) continue;
    const iLand = t.wrap(j);
    let k = t.wrap(i - 1);
    const prev = t.sm[k];
    let n = 0;
    while (isRampSeg(t.sm[k]) && n < 60) { k = t.wrap(k - 1); n++; }
    const i0 = n ? t.wrap(k + 1) : i;
    const A = t.sm[i], B = t.sm[iLand];
    const drop = A.pos.y - B.pos.y;
    const gap = Math.hypot(B.pos.x - A.pos.x, B.pos.z - A.pos.z);
    if (gap < 1 && drop < 0.8) continue;
    const glide = prev.surface === 'glidePad' || gap > 25 || layout.pads.some((p) => {
      if (p.kind !== 'glidePad') return false;
      const q = t.project(p);
      const d = t.delta(q.s, A.s);
      return q.d < 30 && d > -5 && d < 40;
    });
    out.push({
      kind: glide ? 'glide' : gap >= 2 ? 'gap' : 'ledge',
      s0: n ? t.sm[i0].s : t.sWrap(A.s - 8), lip: A.s, land: B.s, i0: n ? i0 : t.find(t.sWrap(A.s - 8))[0], iLip: i, iLand,
      drop, gap, launch: prev.launch ?? 0,
    });
  }
  return out;
}

export function findCanals(t: Track): Canal[] {
  const out: Canal[] = [];
  const wet = (i: number) => t.isSolid(i) && t.sm[t.wrap(i)].surface === 'water';
  for (let i = 0; i < t.segCount; i++) {
    if (!wet(i)) continue;
    let j = i;
    while (j + 1 < t.segCount && wet(j + 1)) j++;
    out.push({ t, i0: i, i1: j, s0: t.sm[i].s, s1: t.segEndS(j) });
    i = j;
  }
  return out;
}

export function findExits(tracks: Track[]): Exit[] {
  const main = tracks[0];
  return tracks.slice(1).map((side) => {
    const a = main.project(side.sm[0].pos), b = main.project(side.sm[side.n - 1].pos);
    const mid = main.project(side.sm[side.n >> 1].pos);
    return { side, s: side.ribbon.fromS ?? a.s, to: side.ribbon.toS ?? b.s, dir: mid.off >= 0 ? 1 : -1 };
  });
}

export const fwd = (s: RoadSample): Vec3 => { const h = headingAt(s); return v3(-Math.sin(h), 0, -Math.cos(h)); };

// ---------------------------------------------------------------- overlay
export const D = {
  boost: 0, glide: 1, gapLip: 2, ledgeLip: 3, approach: 4, guide: 5, landing: 6, strip: 7, ride: 8, touch: 9,
} as const;

/** Accent colours shared by overlays and painted props (linear). */
export const ACC = {
  boost: [1.0, 0.42, 0.04], glide: [0.04, 0.62, 1.0], gap: [0.85, 0.06, 0.05], ledge: [0.95, 0.36, 0.02],
  exit: [0.03, 0.6, 0.12], rail: [0.55, 0.15, 1.0], ride: [0.02, 0.65, 0.5],
} satisfies Record<string, [number, number, number]>;
export const ACC_HEX = { glide: '#1d8fd0', gap: '#c22a20', ledge: '#e0701a', exit: '#1c9a52', rail: '#8a48c8', ride: '#12967e' };

export const overlayBatch = () => new Batch(['aA', 'aB']);

/**
 * Quad strip of overlay. Vertex attributes: aA = (u across metres, left positive; v along metres; half width; kind),
 * aB = (length, colour rgb).
 */
export function overlayQuad(b: Batch, kind: number, hw: number, len: number, col: readonly number[], q: [Vec3, number, number][], n: Vec3): void {
  const i = b.count;
  b.cur.aB = [len, col[0], col[1], col[2]];
  for (const [p, u, v] of q) {
    b.cur.aA = [u, v, hw, kind];
    b.vert(p, n, [1, 1, 1]);
  }
  const [a, c, d] = [q[0][0], q[1][0], q[2][0]];
  const e1 = v3(c.x - a.x, c.y - a.y, c.z - a.z), e2 = v3(d.x - a.x, d.y - a.y, d.z - a.z);
  const cr = v3(e1.y * e2.z - e1.z * e2.y, e1.z * e2.x - e1.x * e2.z, e1.x * e2.y - e1.y * e2.x);
  if (cr.x * n.x + cr.y * n.y + cr.z * n.z >= 0) b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  else b.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
}

/** Paints an overlay flush on a ribbon between s0 and s0+len. `span` returns centre and half width. */
export function drape(b: Batch, t: Track, s0: number, len: number, kind: number, col: readonly number[], span: (s: RoadSample, v: number) => [number, number], hwFixed?: number): void {
  const base = t.sWrap(s0);
  let [i, f0] = t.find(base);
  let v = 0;
  const P = (a: RoadSample, c: RoadSample, f: number, o: number) => {
    const p = at(a, o), q = at(c, o);
    return up(v3(p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, p.z + (q.z - p.z) * f), 0.015);
  };
  for (let g = 0; v < len - 1e-3 && g < 400; g++) {
    if (!t.ribbon.closed && i >= t.segCount) break;
    i = t.wrap(i);
    const A = t.sm[i], B = t.sm[(i + 1) % t.n];
    const seg = t.segEndS(i) - A.s;
    if (seg > 1e-4 && t.solid(i)) {
      const f1 = Math.min(1, f0 + (len - v) / seg);
      const v1 = v + (f1 - f0) * seg;
      const sA = t.sample(A.s + seg * f0), sB = t.sample(A.s + seg * f1);
      const [ca, ha] = span(sA, v), [cb, hb] = span(sB, v1);
      if (ha > 0.05 && hb > 0.05) {
        // Emit in the segment's own bilinear frame so the overlay never dips under the road.
        const n = A.normal;
        const hw = hwFixed ?? ha;
        const cols = 4;
        for (let c = 0; c < cols; c++) {
          const k0 = 1 - (2 * c) / cols, k1 = 1 - (2 * (c + 1)) / cols;
          overlayQuad(b, kind, hw, len, col, [
            [P(A, B, f0, ca + ha * k0), ha * k0, v], [P(A, B, f0, ca + ha * k1), ha * k1, v],
            [P(A, B, f1, cb + hb * k1), hb * k1, v1], [P(A, B, f1, cb + hb * k0), hb * k0, v1],
          ], n);
        }
      }
      v = v1;
    } else if (!t.solid(i)) break;
    f0 = 0;
    i++;
  }
}

export const fullSpan = (margin = 0) => (s: RoadSample): [number, number] => {
  const l = outer(s, 1) - margin, r = outer(s, -1) - margin;
  return [(l - r) / 2, (l + r) / 2];
};
export const roadSpan = (margin = 0) => (s: RoadSample): [number, number] => [0, s.halfWidth - margin];

export function overlayMaterial(u: SurfaceUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.customProgramCacheKey = () => 'gb-overlay';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = u.uTime;
    sh.uniforms.uNoise = u.uNoise;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aA; attribute vec4 aB; varying vec4 vA; varying vec4 vB;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vB = aB;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uTime; uniform sampler2D uNoise; varying vec4 vA; varying vec4 vB;
float sq(float x, float duty){ float w = clamp(fwidth(x), 1e-4, 1.0); vec2 e = x + vec2(-0.5, 0.5) * w; vec2 b = floor(e) * duty + min(fract(e), duty); return (b.y - b.x) / w; }
float bx(float d){ float w = max(fwidth(d), 1e-3); return 1.0 - smoothstep(-w, w, d); }`)
      .replace('#include <color_fragment>', `
  float x = vA.x, y = vA.y, hw = vA.z, k = floor(vA.w + 0.5), len = vB.x;
  vec3 acc = vB.yzw;
  float ax = abs(x);
  vec3 col = vec3(0.03), em = vec3(0.0);
  float a = 1.0, rough = 0.85;
  float nz = texture2D(uNoise, vec2(x, y) * 0.4).b - 0.5;
  vec3 pale = vec3(0.6, 0.59, 0.56);
  if (k < 0.5) {
    // Boost: discrete slats set in a shallow chevron, lit by a pulse running forward.
    float pitch = 1.0;
    float yy = y + ax * 0.35;
    float id = floor(yy / pitch);
    float slat = sq(yy / pitch, 0.62);
    float lane = sq(x / 1.5 + 0.45, 0.92);
    float inner = bx(max(ax - (hw - 0.3), max(0.25 - y, y - (len - 0.25))));
    float cyc = max(len, 4.0);
    float d = mod(uTime * 14.0 - id * pitch, cyc);
    float wave = exp(-d / (cyc * 0.35));
    float glow = slat * lane * inner;
    float rim = bx(abs(ax - (hw - 0.13)) - 0.11);
    col = mix(vec3(0.035, 0.036, 0.04), acc * 0.45, glow + rim);
    em = mix(acc, vec3(1.0, 0.7, 0.25), wave * 0.35) * (glow * (0.45 + 1.7 * wave) + rim * 1.0);
    rough = 0.6;
  } else if (k < 1.5) {
    // Glide launch: broad swept wings on deep blue with rising light.
    float wing = y + ax * 0.55;
    float per = 4.5;
    float w1 = sq(wing / per, 0.42) * bx(ax - hw * 0.85);
    float span = sq(-wing / per + 0.55, 0.08) * bx(ax - hw * 0.6);
    float rim = bx(abs(ax - (hw - 0.6)) - 0.35);
    float pulse = 0.6 + 0.6 * sin(uTime * 5.0 - y * 0.6);
    col = mix(vec3(0.01, 0.08, 0.25), vec3(0.06, 0.4, 0.62), rim);
    col = mix(col, vec3(0.1, 0.55, 0.8), w1);
    rough = 0.9;
    col = mix(col, acc * 0.6, span);
    em = acc * (0.2 + rim * 1.3 + span * 1.8 * pulse + w1 * 0.6 * pulse);
  } else if (k < 2.5) {
    // Gap jump lip: red deck, one huge forward arrow, white flanks.
    float u = y / len;
    float sc = min(hw * 0.7, 6.0);
    float shaft = bx(max(ax - sc * 0.28, max(0.1 - u, u - 0.55) * len));
    float headW = sc * (0.92 - u) / 0.45;
    float hd = bx(max(ax - headW, (0.47 - u) * len));
    float arrow = max(shaft, hd);
    float flank = bx(hw - 0.8 - ax);
    col = mix(acc * 0.55, pale, max(arrow, flank));
    em = acc * 0.12 + pale * arrow * 0.15;
  } else if (k < 3.5) {
    // Ledge lip: heavy transverse bars that tighten towards the edge.
    float u = y / len;
    float bar = sq(u * u * 3.0 + u * 2.0, 0.5);
    col = mix(vec3(0.03), acc * 0.75, bar);
    float edge = bx(len - 0.8 - y);
    col = mix(col, acc * 0.8, edge);
    em = acc * (bar * 0.12 + edge * 1.2);
  } else if (k < 4.5) {
    // Warning approach: side rails of light and paired dashes.
    float rail = bx(abs(ax - (hw - 1.2)) - 0.45);
    float dash = sq(y / 6.0, 0.5) * bx(abs(ax - (hw - 1.2)) - 0.45);
    float grow = smoothstep(0.0, len * 0.4, y);
    float tick = bx(abs(fract(y / 12.0) - 0.9) * 12.0 - 0.35);
    col = acc * 0.6;
    a = max(dash, tick * 0.85) * (0.35 + 0.65 * grow);
    em = acc * rail * 0.5 * grow;
  } else if (k < 5.5) {
    // Guide chevrons.
    float per = clamp(hw * 2.0, 3.0, 6.0);
    float c = sq((y + ax * 0.9) / per, 0.4);
    float pulse = 0.5 + 0.5 * sin(uTime * 6.0 - y * 0.35);
    col = acc * 0.4;
    a = c * 0.92;
    em = acc * (0.15 + 0.35 * pulse);
  } else if (k < 6.5) {
    // Landing zone: threshold bars, edge lines, centre dashes and touchdown blocks.
    float thr = bx(max(1.5 - y, y - 9.0)) * sq(x / 3.0 + 0.3, 0.6);
    float edge = bx(abs(ax - (hw - 0.8)) - 0.4);
    float centre = bx(ax - 0.35) * sq(y / 14.0, 0.55) * step(12.0, y);
    float block = bx(max(abs(ax - hw * 0.5) - 1.3, abs(mod(y, 40.0) - 22.0) - 4.0));
    float zone = 1.0 - smoothstep(len - 25.0, len, y);
    float m = max(max(thr, edge), max(centre, block));
    col = mix(acc * 0.4, mix(pale, acc * 0.6, max(edge, block) ), m);
    a = max(m * 0.95, 0.22) * zone;
    em = acc * (edge * 0.9 + block * 0.45 + 0.04);
  } else if (k < 7.5) {
    // Glowing guide strip.
    col = acc * 0.5;
    a = 0.85;
    em = acc * (0.5 + 0.6 * sq((y - uTime * 12.0) / 10.0, 0.3));
  } else if (k < 8.5) {
    // Ride surface: x = height above base, y = along. Flow lines sweep forward.
    float h = x; // 0 at ground
    float lane = bx(max(0.8 - h, h - (hw - 0.6)));
    float arrows = sq((y + abs(h - hw * 0.5)) / 8.0, 0.18) * bx(abs(h - hw * 0.5) - hw * 0.28);
    float panel = max(sq(y / 4.0, 0.015), sq(h / 2.0, 0.02));
    float line = max(bx(abs(h - 0.9) - 0.12), bx(abs(h - (hw - 0.7)) - 0.12));
    vec3 base = mix(acc * 0.16, acc * 0.3, smoothstep(0.5, hw, h));
    col = mix(vec3(0.08, 0.085, 0.09), base, lane);
    col = mix(col, vec3(0.02), panel * 0.6);
    col = mix(col, pale * 0.9, arrows * 0.9);
    float flow = 0.6 + 0.4 * sin(y * 0.25 - uTime * 6.0);
    em = acc * (line * 1.6 * flow + arrows * 0.25 * flow + lane * 0.06);
    // end caps: hazard uprights on the first and last 1.5 m
    float capd = min(y, len - y);
    float cap = bx(capd - 1.6);
    col = mix(col, mix(vec3(0.03), vec3(0.75, 0.5, 0.04), sq((h + capd) / 1.2, 0.5)), cap);
    em *= 1.0 - cap;
    rough = 0.55;
  } else {
    // Touchdown rings under a jump landing.
    float per = 8.0;
    col = acc * 0.6;
    a = bx(abs(ax - (hw - 0.6)) - 0.5) * sq(y / per, 0.6) + bx(abs(y - 1.0) - 1.0);
    a = min(a, 1.0) * (1.0 - smoothstep(len * 0.6, len, y));
    em = acc * 0.3;
  }
  diffuseColor = vec4(col * (1.0 + nz * 0.25), a);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += em;');
  };
  return m;
}
