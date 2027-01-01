import * as THREE from 'three';
import { extendMaterial } from '../../../../render/lighting/shared';
import { pbrUniforms } from '../../../../render/materials/pbr/store';
import { headingAlong, type PlantSpec } from '../../../vegetation/core/api';
import type { EdgeSpec, Run } from './layout';
import { COMMON, lightFor } from './road';

// Material ids carried per vertex.
const BW = 0, PLAIN = 1, PAVE = 2, GRASS = 3, BRICK = 4, ASPHALT = 5, GREEN = 6, SILVER = 7, SOIL = 8, TACTILE = 9, IRON = 10, GRID = 11;
const KH = 0.16, KW = 0.2;

/** What stands beside the corridor. */
export interface Surround {
  /** A building, landmark or water. */
  blocked(x: number, y: number, z: number): boolean;
  /** A trunk, kit prop or spectator where a plant or post would go. */
  taken(x: number, y: number, z: number, r: number): boolean;
  /** Spectators stand here, so leave out hedges. */
  crowded?(s: number, side: number): boolean;
  /** A bleacher stands behind, so keep hedges low. */
  seated?(s: number, side: number): boolean;
}

interface At { x: number; y: number; z: number; ox: number; oz: number; fx: number; fz: number; s: number; w: number }


class Soup {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; kind: number[] = []; idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, k: number) {
    this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.uv.push(u, w); this.kind.push(k);
    return this.kind.length - 1;
  }
  /** Quad a-b-c-d, wound to face along its first normal. */
  quad(a: number, b: number, c: number, d: number) {
    const P = this.pos, N = this.nrm, i = a * 3, j = b * 3, k = c * 3;
    const ux = P[j]! - P[i]!, uy = P[j + 1]! - P[i + 1]!, uz = P[j + 2]! - P[i + 2]!, vx = P[k]! - P[i]!, vy = P[k + 1]! - P[i + 1]!, vz = P[k + 2]! - P[i + 2]!;
    const f = (uy * vz - uz * vy) * N[i]! + (uz * vx - ux * vz) * N[i + 1]! + (ux * vy - uy * vx) * N[i + 2]!;
    if (f < 0) this.idx.push(a, c, b, a, d, c); else this.idx.push(a, b, c, a, c, d);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

export interface Edges { parts: { g: THREE.BufferGeometry; detail: boolean }[]; plants: PlantSpec[] }

/** Kerbs, verges and railings along both sides of the corridor, split into chunks along the route. */
export function buildEdges(run: Run, env: Surround, o: { step: number; chunk: number; detail: boolean }): Edges {
  const chunks = new Map<number, { base: Soup; fine: Soup }>(), plants: PlantSpec[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  const station = (s: number, side: number): At => {
    const q = run.at(s), e = side > 0 ? q.l : q.r, ox = q.fz * side, oz = -q.fx * side;
    return { x: q.x + ox * e, y: q.y + q.g * e * side, z: q.z + oz * e, ox, oz, fx: q.fx, fz: q.fz, s, w: 0 };
  };
  const X = (a: At, d: number) => a.x + a.ox * d, Z = (a: At, d: number) => a.z + a.oz * d;

  for (const e of run.survey.edges) {
    const extra = e.path ? 1.8 : 0, want = e.width + extra;
    const n = Math.max(1, Math.ceil((e.s[1] - e.s[0]) / o.step));
    const A = Array.from({ length: n + 1 }, (_, i) => station(e.s[0] + ((e.s[1] - e.s[0]) * i) / n, e.side));
    // Stop short of walls and water.
    const free = A.map((a) => { for (let d = 0.3; d <= want + 0.3; d += 0.3) if (env.blocked(X(a, d), a.y + 0.6, Z(a, d))) return Math.max(0.25, d - 0.3); return want; });
    A.forEach((a, i) => {
      a.w = Math.min(free[Math.max(0, i - 1)]!, free[i]!, free[Math.min(n, i + 1)]!);
    });

    for (let i0 = 0; i0 < n;) {
      const key = Math.floor((A[i0]!.s - run.s0 + 0.01) / o.chunk);
      let i1 = i0 + 1;
      while (i1 < n && Math.floor((A[i1]!.s - run.s0 + 0.01) / o.chunk) === key) i1++;
      let c = chunks.get(key);
      if (!c) chunks.set(key, (c = { base: new Soup(), fine: new Soup() }));
      piece(e, A.slice(i0, i1 + 1), c.base, c.fine, i0 === 0, i1 === n);
      i0 = i1;
    }
  }

  function piece(e: EdgeSpec, A: At[], g: Soup, fine: Soup, first: boolean, last: boolean) {
    type Prof = (a: At) => [number, number];
    const sweep = (m: Soup, prof: Prof[], k: number, flat = false) => {
      const P = A.map((a) => prof.map((f) => f(a)));
      let v = 0;
      for (let j = 0; j + 1 < prof.length; j++) {
        const [o0, h0] = P[0]![j]!, [o1, h1] = P[0]![j + 1]!;
        const L = Math.hypot(o1 - o0, h1 - h0) || 1, no = -(h1 - h0) / L, ny = (o1 - o0) / L;
        let prev = -1;
        A.forEach((a, i) => {
          const [p, q] = [P[i]![j]!, P[i]![j + 1]!];
          const b = m.v(X(a, p[0]), a.y + p[1], Z(a, p[0]), a.ox * no, ny, a.oz * no, a.s, flat ? p[0] : v, k);
          m.v(X(a, q[0]), a.y + q[1], Z(a, q[0]), a.ox * no, ny, a.oz * no, a.s, flat ? q[0] : v + L, k);
          if (prev >= 0) m.quad(prev, prev + 1, b + 1, b);
          prev = b;
        });
        v += L;
      }
    };
    const fix = (pts: [number, number][]): Prof[] => pts.map((p) => () => p);
    const cap = (a: At, dir: number, o0: number, o1: number, top: number, k: number) => {
      const c = [[o0, -0.4], [o1, -0.4], [o1, top], [o0, top]].map(([d, h]) => g.v(X(a, d!), a.y + h!, Z(a, d!), a.fx * dir, 0, a.fz * dir, d!, h!, k));
      g.quad(c[0]!, c[1]!, c[2]!, c[3]!);
    };
    const post = (m: Soup, a: At, d: number, h0: number, h1: number, r: number, k: number) => {
      const c = [[-r, -r], [r, -r], [r, r], [-r, r]] as const;
      for (let j = 0; j < 4; j++) {
        const p = c[j]!, q = c[(j + 1) % 4]!, mo = (p[0] + q[0]) / 2 / r, mf = (p[1] + q[1]) / 2 / r;
        const b = ([[p, h0], [q, h0], [q, h1], [p, h1]] as const).map(([w, h]) => m.v(X(a, d + w[0]) + a.fx * w[1], a.y + h, Z(a, d + w[0]) + a.fz * w[1], a.ox * mo + a.fx * mf, 0, a.oz * mo + a.fz * mf, a.s, h, k));
        m.quad(b[0]!, b[1]!, b[2]!, b[3]!);
      }
    };
    const s0 = A[0]!.s, s1 = A[A.length - 1]!.s;
    const near = (s: number) => A[Math.min(A.length - 1, Math.max(0, Math.round(((s - s0) / (s1 - s0)) * (A.length - 1))))]!;

    const kerbed = e.kerb !== 'none', kk = e.kerb === 'bw' ? BW : PLAIN;
    // Square precast kerb with a small arris.
    if (kerbed) sweep(g, fix([[-0.03, -0.1], [-0.02, KH - 0.012], [-0.008, KH], [KW, KH], [KW + 0.01, -0.3]]), kk);
    const h = kerbed ? KH - 0.01 : 0.01, o0 = kerbed ? KW - 0.02 : -0.05;
    const k = e.ground === 'grass' ? GRASS : e.ground === 'asphalt' ? ASPHALT : e.ground === 'brick' ? BRICK : e.island ? GRID : PAVE;
    const inner = (a: At) => Math.max(o0 + 0.05, Math.min(e.width, a.w));
    const outer = (a: At) => Math.max(inner(a), a.w);
    sweep(g, [() => [o0, h], (a) => [inner(a), h + 0.03]], k, true);
    if (e.path) sweep(g, [(a) => [inner(a), h + 0.03], (a) => [outer(a), h + 0.05]], BRICK, true);
    sweep(g, [(a) => [outer(a), h + 0.03], (a) => [outer(a) + 0.3, -0.5]], k === GRASS || k === ASPHALT ? k : PLAIN);
    if (first) cap(A[0]!, -1, -0.03, outer(A[0]!), h, kerbed ? PLAIN : ASPHALT);
    if (last) cap(A[A.length - 1]!, 1, -0.03, outer(A[A.length - 1]!), h, kerbed ? PLAIN : ASPHALT);
    if (e.tactile) {
      // Yellow tactile paving where the crossing lands, and a bollard beside it.
      const T = A.filter((a) => a.s > 670 && a.s < 678);
      if (T.length > 1) {
        let prev = -1;
        for (const a of T) {
          const b = g.v(X(a, 0.35), a.y + h + 0.015, Z(a, 0.35), 0, 1, 0, a.s, 0.35, TACTILE);
          g.v(X(a, 0.95), a.y + h + 0.02, Z(a, 0.95), 0, 1, 0, a.s, 0.95, TACTILE);
          if (prev >= 0) g.quad(prev, prev + 1, b + 1, b);
          prev = b;
        }
      }
      if (s0 <= 679 && s1 > 679) post(g, station(679, e.side), 0.7, 0, 1.0, 0.08, IRON);
    }
    if (e.island) {
      // Kerbed grass island in the forecourt paving.
      const I = A.filter((a) => a.s > 845 && a.s < 858);
      const strip = (d0: number, d1: number, y0: number, y1: number, kk: number) => {
        let prev = -1;
        for (const a of I) {
          const b = g.v(X(a, d0), a.y + h + y0, Z(a, d0), 0, 1, 0, a.s, d0 + y0, kk);
          g.v(X(a, d1), a.y + h + y1, Z(a, d1), 0, 1, 0, a.s, d1 + y1, kk);
          if (prev >= 0) g.quad(prev, prev + 1, b + 1, b);
          prev = b;
        }
      };
      strip(0.5, 0.5, 0, 0.12, PLAIN); strip(0.5, 2.1, 0.12, 0.12, PLAIN); strip(2.1, 2.1, 0.12, 0, PLAIN); strip(0.65, 1.95, 0.13, 0.13, GRASS);
      for (const [a, dir] of [[I[0], -1], [I[I.length - 1], 1]] as const) if (a) cap(a, dir, 0.5, 2.1, h + 0.12, PLAIN);
    }
    let set = e.ground === 'pave' && e.width > 3 ? 2.6 : 1.0;
    if (e.fence) {
      const fk = e.fence === 'green' ? GREEN : SILVER, d = e.fence === 'green' ? 0.6 : 1.2, top = 1.15;
      const rail = (y: number) => sweep(g, fix([[d - 0.025, y - 0.03], [d - 0.025, y + 0.03], [d + 0.025, y + 0.03], [d + 0.025, y - 0.03]]), fk);
      rail(top); rail(0.32);
      for (let s = s0 + 0.2; s < s1; s += 2.4) post(g, station(s, e.side), d, 0, top + 0.05, 0.035, fk);
      const gap = o.detail ? 0.15 : 0.3, bw = o.detail ? 0.012 : 0.02;
      for (let s = s0 + 0.35; s < s1; s += gap) {
        const a = station(s, e.side);
        const b = ([[-bw, 0.32], [bw, 0.32], [bw, top], [-bw, top]] as const).map(([f, y]) => fine.v(X(a, d) + a.fx * f, a.y + y, Z(a, d) + a.fz * f, -a.ox * 0.9, 0.43, -a.oz * 0.9, s, y, fk));
        fine.quad(b[0]!, b[1]!, b[2]!, b[3]!);
      }
      set = d + (e.plant === 'tall' ? 1.0 : 0.75);
    }
    if (e.plant) {
      sweep(g, [(a) => [Math.min(set - 0.5, inner(a)), h + 0.035], (a) => [Math.min(set + 0.6, inner(a)), h + 0.04]], SOIL, true);
      // Clipped three-metre hedge segments.
      const tall = e.plant === 'tall', n = Math.max(1, Math.round((s1 - s0) / (tall ? 5.4 : 3.3))), len = (s1 - s0) / n;
      for (let i = 0; i < n; i++) {
        const s = s0 + (i + 0.5) * len;
        if (set + 0.3 > Math.min(e.width, near(s).w) || env.crowded?.(s, e.side)) continue;
        const a = station(s, e.side), x = X(a, set), z = Z(a, set), y = a.y + h - 0.03;
        if (env.taken(x, y, z, 0.4)) continue;
        const species = o.detail ? 'hero-hedge' : 'hedge-low', variant = Math.floor(rnd() * 2);
        if (tall && env.seated?.(s, e.side)) {
          // Keep the view from the bleacher open.
          for (const off of [-0.25, 0.25]) { const b = station(s + off * len, e.side); plants.push({ species, position: [X(b, set), y, Z(b, set)], scale: len / 6, crown: 1.2, heading: headingAlong(a.fx, a.fz), variant }); }
        } else plants.push({ species, position: [x, y, z], scale: len / 3, crown: tall ? 1.5 : 1.1, heading: headingAlong(a.fx, a.fz), variant });
      }
    }
  }

  const parts: Edges['parts'] = [];
  for (const c of chunks.values()) {
    if (c.base.idx.length) parts.push({ g: c.base.geometry(), detail: false });
    if (c.fine.idx.length) parts.push({ g: c.fine.geometry(), detail: true });
  }
  return { parts, plants };
}

const BODY = /* glsl */ `
{
  int k = int(vKind + 0.5);
  vec2 p = vE, gx = dFdx(p), gy = dFdy(p);
  float aa = max(length(gx), length(gy)) * 0.6 + 0.003;
  vec3 alb; float rgh = 0.88; vec2 bmp = vec2(0.0);
  if (k <= 1) {
    PbrSample c = pbrSample(PBR_KERB, p, gx, gy);
    if (k == 0) {
      // One-metre black and white blocks.
      float x = fract(p.x / 2.0) * 2.0 - 1.0;
      float wht = mix(stBand(x - 0.5, 0.5, aa), 0.5, smoothstep(0.3, 0.8, aa));
      alb = mix(vec3(0.025), vec3(0.55, 0.55, 0.53), wht) * mix(vec3(1.0), c.rel, 0.5);
      alb = mix(alb, vec3(0.2, 0.19, 0.17), smoothstep(0.65, 0.95, pbrNoise(p * vec2(6.0, 9.0))) * 0.4);
      rgh = 0.92; bmp = c.normal * 0.3;
    } else { alb = vec3(0.3, 0.295, 0.28) * c.rel; bmp = c.normal * 0.6; }
    alb *= 1.0 - 0.3 * stBand(0.5 - abs(fract(p.x) - 0.5), 0.006, aa);
  } else if (k == 2) {
    vec2 q = p / vec2(0.6, 0.4); q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 e = (0.5 - abs(fract(q) - 0.5)) * vec2(0.6, 0.4);
    PbrSample c = pbrSample(PBR_CONCRETE_FLOOR, p, gx, gy);
    alb = vec3(0.24, 0.235, 0.23) * (0.85 + 0.3 * pbrHash(floor(q))) * c.rel * (1.0 - 0.4 * stBand(min(e.x, e.y), 0.006, aa));
    bmp = c.normal * 0.5;
  } else if (k == 3) {
    PbrSample c = pbrSample(PBR_GRASS, p, gx, gy);
    alb = mix(vec3(0.07, 0.12, 0.03), vec3(0.11, 0.16, 0.045), pbrNoise(p / 3.0)) * c.rel;
    bmp = c.normal * 0.6;
  } else if (k == 12) {
    // Deep, matte lawn with mown drifts and worn soil at the kerb.
    PbrSample c = pbrSample(PBR_GRASS, p, gx, gy);
    float n = pbrNoise(p / 4.0) * 0.6 + pbrNoise(p * 1.3 + 5.0) * 0.4;
    float fine = (pbrNoise(p * 9.0) - 0.5) * (1.0 - smoothstep(0.03, 0.15, sqrt(length(gx) * length(gy))));
    alb = mix(vec3(0.04, 0.075, 0.02), vec3(0.075, 0.12, 0.032), smoothstep(0.25, 0.75, n)) * c.rel * (1.0 + fine * 0.5);
    alb = mix(alb, vec3(0.08, 0.06, 0.035) * c.rel, (1.0 - smoothstep(0.2, 0.45 + 0.3 * n, p.y)) * 0.6);
    rgh = 1.0; bmp = c.normal * 0.6;
  } else if (k == 4) {
    PbrSample c = pbrSample(PBR_PAVING, p, gx, gy);
    alb = vec3(0.22, 0.11, 0.085) * c.rel; bmp = c.normal * 0.6;
  } else if (k == 5) {
    alb = vec3(0.13) * mix(vec3(1.0), pbrSample(PBR_ASPHALT_RACE, p * 1.4, gx * 1.4, gy * 1.4).rel, 0.35);
  } else if (k == 6) { alb = vec3(0.02, 0.07, 0.035); rgh = 0.5; }
  else if (k == 7) { alb = vec3(0.5, 0.51, 0.52); rgh = 0.45; }
  else if (k == 9) {
    vec2 q = fract(p / 0.06) - 0.5; float f = 1.0 - smoothstep(0.01, 0.04, aa);
    alb = vec3(0.6, 0.4, 0.06) * (1.0 - 0.3 * f * smoothstep(0.2, 0.3, length(q)));
  } else if (k == 10) { alb = vec3(0.05); rgh = 0.6; }
  else if (k == 11) {
    vec2 q = p / 0.2, e = (0.5 - abs(fract(q) - 0.5)) * 0.2;
    float f = 1.0 - smoothstep(0.03, 0.12, aa);
    PbrSample c = pbrSample(PBR_CONCRETE_FLOOR, p, gx, gy);
    alb = vec3(0.2, 0.2, 0.2) * (1.0 + (pbrHash(floor(q)) - 0.5) * 0.3 * f) * c.rel * (1.0 - 0.4 * stBand(min(e.x, e.y), 0.008, aa));
    bmp = c.normal * 0.4;
  }
  else {
    PbrSample c = pbrSample(PBR_SOIL, p, gx, gy);
    alb = mix(vec3(0.06, 0.045, 0.03), vec3(0.05, 0.08, 0.025), smoothstep(0.4, 0.7, pbrNoise(p * 0.8))) * c.rel;
    bmp = c.normal * 0.5;
  }
  diffuseColor.rgb = alb; roughnessFactor = rgh; stEBmp = bmp;
}
`;

export function edgeMaterial(rich: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  m.name = 'merchant-edges';
  m.userData.pbr = 'own';
  extendMaterial(m, {
    id: `merchant-edges-${rich ? 1 : 0}`, uniforms: { ...pbrUniforms },
    apply(s) {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aKind; varying vec2 vE; varying float vKind;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvE = uv; vKind = aKind;');
      s.fragmentShader = lightFor(s.fragmentShader
        .replace('#include <common>', `#include <common>\n${COMMON}\nvarying vec2 vE; varying float vKind; vec2 stEBmp = vec2(0.0);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${BODY}`)
        .replace('#include <aomap_fragment>', 'if (int(vKind + 0.5) == 12) { reflectedLight.directSpecular *= 0.1; reflectedLight.indirectSpecular *= 0.15; reflectedLight.directDiffuse *= 0.75; }\n#include <aomap_fragment>')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = pbrPerturb(normal, dFdx(-vViewPosition), dFdy(-vViewPosition), dFdx(vE), dFdy(vE), stEBmp);'), rich);
    },
  });
  return m;
}
