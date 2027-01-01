// Route surfaces drawn in place of the kit's: circuit foam and the promenade paving.
import * as THREE from 'three';
import { extendMaterial, inject } from '../../render/lighting/shared';
import { applyRenderHooks } from '../../render/materials';
import { attachPbr } from '../../render/materials/pbr';
import type { Track } from '../../sim/track';
import { rng, UP, v, type Soup, type V } from './mesh';

type Mark = { at: string; plus: number };
/** A foam run in `meta.foamRuns`. The blocks enclose the kit's wall, which keeps its edge markers on top. */
interface FoamRun { from: Mark; to: Mark; side: 'left' | 'right' }

const GREY = 0x9a9c9e, RED = 0x8a423b;
/** Cross-section of a foam block: [metres outward, height, occlusion]. The red cap overhangs the grey body. */
const PROF: [number, number, number][] = [[-0.03, -0.25, 0.4], [-0.06, 0.12, 0.6], [-0.06, 0.74, 0.55], [-0.11, 0.78, 0.7], [-0.11, 0.98, 1], [-0.04, 1.08, 1], [0.1, 1.12, 1], [0.95, 1.12, 1], [1.08, 1.03, 1], [1.12, 0.86, 0.9], [1.12, -0.25, 0.5]];
const CAP = 2;

/** Grey foam blocks with red tops and one red block closing each run, as in commons-142001516. */
export function buildFoam(t: Track, soup: (s: number) => Soup, near: (s: number) => Soup, rich: boolean) {
  const A = t.data.paths[0].anchors, R = rng(77), c = new THREE.Color();
  const at = (s: number, side: number, o: number, h: number) => { const m = t.sampleAt(0, s); const p = t.pointAt(0, s, side * (m.halfWidth + (side > 0 ? m.shoulderL : m.shoulderR) + o), h); return v(p.x, p.y, p.z); };
  for (const run of (t.data.meta?.foamRuns as FoamRun[] | undefined) ?? []) {
    const side = run.side === 'left' ? 1 : -1, s0 = A[run.from.at] + run.from.plus, s1 = A[run.to.at] + run.to.plus, n = Math.round((s1 - s0) / 2.4), L = (s1 - s0) / n;
    const walled = (s: number) => { const m = t.sampleAt(0, s); return m.solid && (side > 0 ? m.wallL : m.wallR); };
    for (let i = 0; i < n; i++) {
      const a = s0 + i * L, b = a + L;
      if (!walled(a + 0.1) || !walled(b - 0.1)) continue;
      const g = soup(a).use('foam'), fine = near(a).use('foam');
      g.foot = fine.foot = at(a, side, 0, 0).y;
      const end = i === n - 1 || !walled(b + L - 0.1), tone = 0.9 + R() * 0.16, jog = R() * 0.03, drop = R() * 0.03;
      const out = at(a, side, 1, 0).sub(at(a, side, 0, 0)).setY(0).normalize(), fwd = at(b, side, 0, 0).sub(at(a, side, 0, 0)).setY(0).normalize();
      const face = out.clone().negate();
      // Rings along the block; the outer two are drawn in to open a joint between blocks.
      const rings: [number, number][] = [[a, 0.12], [a + 0.12, 0], [b - 0.12, 0], [b, 0.12]];
      const pt = (r: number, k: number): V => {
        const [s, e] = rings[r], [o, h] = PROF[k];
        return at(s, side, jog + 0.56 + (o - 0.56) * (1 - e), (h > 0 ? h - drop : h) - (h > 0.5 ? e * 0.6 : 0));
      };
      const mid = at(a + L / 2, side, 0.56, 0.4);
      for (let k = 0; k < PROF.length - 1; k++) {
        const top = k >= CAP && k <= 8;
        c.setHex(end || top ? RED : GREY).multiplyScalar(tone);
        g.use(top ? 'vinyl' : 'foam');
        for (let r = 0; r < rings.length - 1; r++) {
          const p = pt(r, k), q = pt(r + 1, k), u = pt(r + 1, k + 1), w = pt(r, k + 1);
          const hint = p.clone().add(u).multiplyScalar(0.5).sub(mid);
          if (k < CAP || k === 9) hint.copy(out).multiplyScalar(k < CAP ? -1 : 1);
          const bev = r === 1 ? 1 : 0.45;
          g.face(p, q, u, w, c, hint, PROF[k][2] * bev, PROF[k + 1][2] * bev);
        }
      }
      c.setHex(end ? RED : GREY).multiplyScalar(tone * 0.85);
      g.use('foam');
      for (const [r, sg] of [[0, -1], [rings.length - 1, 1]]) {
        if (sg < 0 ? i > 0 && walled(a - 0.1) : !end) continue;
        const nrm = fwd.clone().multiplyScalar(sg), hub = g.vert(at(rings[r][0], side, jog + 0.56, 0.45), nrm, c);
        const ids = PROF.map((_, k) => g.vert(pt(r, k), nrm, c));
        const ccw = pt(r, 0).sub(at(rings[r][0], side, jog + 0.56, 0.45)).cross(pt(r, 1).sub(at(rings[r][0], side, jog + 0.56, 0.45))).dot(nrm) > 0;
        for (let k = 0; k < ids.length - 1; k++) g.idx.push(hub, ids[ccw ? k : k + 1], ids[ccw ? k + 1 : k]);
      }
      // Moulded ribs on the body and raised holding straps.
      const P = (s: number, o: number, h: number) => at(s, side, jog + o - 0.04, h - drop);
      const bar = (s: number, hw: number, h0: number, h1: number, o0: number, o1: number, col: THREE.ColorRepresentation) => {
        const e = Math.min(0.05, hw * 0.5);
        fine.face(P(s - hw, o1, h0), P(s + hw, o1, h0), P(s + hw, o1, h1), P(s - hw, o1, h1), col, face, 0.65, 0.65);
        fine.face(P(s - hw - e, o0, h0), P(s - hw - e, o0, h1), P(s - hw, o1, h1), P(s - hw, o1, h0), col, fwd.clone().negate(), 0.5, 0.9);
        fine.face(P(s + hw + e, o0, h0), P(s + hw + e, o0, h1), P(s + hw, o1, h1), P(s + hw, o1, h0), col, fwd, 0.5, 0.9);
      };
      c.setHex(end ? RED : GREY).multiplyScalar(tone);
      for (const f of rich ? [0.15, 0.5, 0.85] : [0.5]) bar(a + L * f, 0.16, 0.16, 0.7, -0.02, -0.05, c);
      fine.use('rubber');
      for (const f of [0.28, 0.72]) {
        const s = a + L * f;
        bar(s, 0.03, 0.1, 0.76, -0.02, -0.045, 0x3a3a3a);
        bar(s, 0.03, 0.78, 0.98, -0.07, -0.09, 0x3a3a3a);
        fine.face(P(s - 0.03, 0.14, 1.135), P(s + 0.03, 0.14, 1.135), P(s + 0.03, 0.95, 1.135), P(s - 0.03, 0.95, 1.135), 0x3a3a3a, UP);
        fine.face(P(s - 0.03, -0.045, 0.74), P(s + 0.03, -0.045, 0.74), P(s + 0.03, -0.09, 0.79), P(s - 0.03, -0.09, 0.79), 0x3a3a3a, face, 0.6);
        fine.face(P(s - 0.03, -0.09, 0.98), P(s + 0.03, -0.09, 0.98), P(s + 0.03, 0.0, 1.095), P(s - 0.03, 0.0, 1.095), 0x3a3a3a, UP);
        fine.face(P(s - 0.03, 0.0, 1.095), P(s + 0.03, 0.0, 1.095), P(s + 0.03, 0.14, 1.135), P(s - 0.03, 0.14, 1.135), 0x3a3a3a, UP);
      }
    }
  }
}

const PAVE = /* glsl */ `
vec2 paveTilt = vec2(0.0); float paveRough = 0.78;
{
  vec2 q = vPave.xy, fw = max(fwidth(q), vec2(1e-4));
  // Long slabs laid along the walk in staggered rows.
  const vec2 SZ = vec2(0.6, 1.2);
  float col = floor(q.x / SZ.x);
  vec2 c = vec2(q.x / SZ.x, q.y / SZ.y + fract(sin(col * 91.7) * 437.5) * 0.8);
  vec2 id = floor(c), e = (0.5 - abs(fract(c) - 0.5)) * SZ;
  float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453);
  vec2 j = 1.0 - smoothstep(vec2(0.004), vec2(0.004) + fw * 1.2, e);
  float joint = max(j.x * min(1.0, 0.012 / fw.x), j.y * min(1.0, 0.012 / fw.y));
  // Darker bands across the walk, one narrow and one wide in turn.
  float bay = floor(q.y / 9.0), y = mod(q.y, 9.0) - 4.5, bw = mod(bay, 2.0) < 0.5 ? 0.6 : 0.22;
  float band = 1.0 - smoothstep(bw - fw.y, bw + fw.y, abs(y));
  float edge = vPave.z - abs(q.x);
  float kerb = 1.0 - smoothstep(0.45 - fw.x, 0.45 + fw.x, edge);
  float mott = 0.5 + 0.25 * sin(q.x * 0.7 + sin(q.y * 0.45) * 2.0) + 0.25 * sin(q.y * 0.9 + q.x * 1.3);
  float h2 = fract(h * 57.31 + 0.37), near = 1.0 - smoothstep(0.01, 0.06, max(fw.x, fw.y));
  // Each slab sits a little off level and has a softened arris.
  vec2 sg = sign(fract(c) - 0.5), arris = (1.0 - smoothstep(vec2(0.0), vec2(0.025), e)) * sg;
  paveTilt = ((vec2(h, h2) - 0.5) * 0.07 + arris * 0.6) * near;
  paveRough = mix(0.62 + 0.3 * h2, 0.55, band) + 0.15 * joint;
  vec3 pale = vec3(0.47, 0.455, 0.425) * (0.9 + 0.2 * h) * mix(vec3(1.02, 1.0, 0.97), vec3(0.98, 1.0, 1.02), h2) * (0.93 + 0.12 * mott), dark = vec3(0.27, 0.25, 0.24) * (0.92 + 0.16 * h);
  vec3 col3 = mix(mix(pale, dark, band), pale * 0.86, kerb);
  col3 *= 1.0 - 0.3 * joint;
  col3 *= mix(0.78, 1.0, smoothstep(0.0, 1.4, edge));
  diffuseColor.rgb = col3;
}`;

/** Separate border stones along both edges of the paving and low setts across it in the wide bands. */
export function buildPavingRelief(t: Track, near: (s: number) => Soup, rich: boolean) {
  const A = t.data.paths[0].anchors;
  if (A['shore-out'] === undefined) return;
  const s0 = A['shore-out'], s1 = A.plaza - 36, R = rng(31), c = new THREE.Color();
  const at = (s: number, o: number, h: number) => { const p = t.pointAt(0, s, o, 0.03 + h); return v(p.x, p.y, p.z); };
  /** Stone with chamfered long edges; `across` says whether those edges run along the walk. */
  const stone = (g: Soup, a: number, b: number, l: number, r: number, h: number, col: number, across: boolean) => {
    const e = 0.025;
    c.setHex(col).multiplyScalar(0.9 + R() * 0.2);
    const [ia, ib, il, ir] = across ? [a, b, l - e, r + e] : [a + e, b - e, l, r];
    g.face(at(ia, il, h), at(ib, il, h), at(ib, ir, h), at(ia, ir, h), c, UP);
    if (across) {
      g.face(at(a, l, -0.005), at(b, l, -0.005), at(b, il, h), at(a, il, h), c, UP, 0.5, 1);
      g.face(at(a, r, -0.005), at(b, r, -0.005), at(b, ir, h), at(a, ir, h), c, UP, 0.5, 1);
    } else {
      g.face(at(a, l, -0.005), at(a, r, -0.005), at(ia, r, h), at(ia, l, h), c, UP, 0.5, 1);
      g.face(at(b, l, -0.005), at(b, r, -0.005), at(ib, r, h), at(ib, l, h), c, UP, 0.5, 1);
    }
  };
  const clear = (s: number) => !t.data.ramps.some((r) => !r.path && s > r.s - r.length - 3 && s < r.s + 1) && !t.data.pads.some((p) => !p.path && Math.abs(p.s - s) < p.length / 2 + 1);
  const step = rich ? 1.2 : 2.4;
  for (let s = s0 + 2; s + step < s1; s += step) {
    if (!clear(s)) continue;
    const g = near(s).use('honed'); g.foot = -1e4;
    const hw = Math.min(t.sampleAt(0, s).halfWidth, t.sampleAt(0, s + step).halfWidth);
    stone(g, s, s + step - 0.02, hw, hw - 0.45, 0.012, 0xa9a6a0, true);
    stone(g, s, s + step - 0.02, -hw + 0.45, -hw, 0.012, 0xa9a6a0, true);
  }
  if (rich) for (let s = s0 + 4.5; s < s1; s += 18) {
    if (!clear(s)) continue;
    const g = near(s).use('honed'); g.foot = -1e4;
    const hw = t.sampleAt(0, s).halfWidth - 0.5;
    for (let o = hw; o - 1.2 > -hw; o -= 1.2) stone(g, s - 0.6, s + 0.6, o, o - 1.18, 0.008, 0x8f8a86, false);
  }
}

/** Pale, fine-jointed granite with darker cross bands, after mapillary-2821590231491648. */
export function buildPaving(t: Track): THREE.Mesh | null {
  const A = t.data.paths[0].anchors;
  if (A['shore-out'] === undefined) return null;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const s0 = A['shore-out'], s1 = A.plaza - 35;
  // Leave openings for boost pads, which the kit draws just above this surface.
  const holes = t.data.pads.filter((p) => !p.path && p.s + p.length / 2 > s0 && p.s - p.length / 2 < s1)
    .map((p) => ({ a: p.s - p.length / 2 - 0.1, b: p.s + p.length / 2 + 0.1, l: p.offset + p.width / 2 + 0.1, r: p.offset - p.width / 2 - 0.1 }));
  const rows = t.data.paths[0].samples.filter((m) => m.solid && m.s >= s0 - 0.01 && m.s <= s1).map((m) => m.s);
  if (rows.length < 2) return null;
  const end = rows[rows.length - 1];
  for (const h of holes) for (const s of [h.a, h.b]) if (s > rows[0] && s < end) rows.push(s);
  rows.sort((x, y) => x - y);
  const inner = holes.flatMap((h) => [h.l, h.r]).sort((x, y) => y - x);
  const cols = (holes.length ? inner : [0]);
  const W = cols.length + 2;
  rows.forEach((s, i) => {
    const m = t.sampleAt(0, s), hw = m.halfWidth;
    for (const o of [hw, ...cols, -hw]) {
      const p = t.pointAt(0, s, o, 0.03);
      pos.push(p.x, p.y, p.z); nor.push(m.normal.x, m.normal.y, m.normal.z); uv.push(o, s - s0, hw);
    }
    if (!i) return;
    const mid = (s + rows[i - 1]) / 2;
    for (let k = 0; k < W - 1; k++) {
      const o = ((k ? cols[k - 1] : hw) + (k < cols.length ? cols[k] : -hw)) / 2;
      if (holes.some((h) => mid > h.a && mid < h.b && o < h.l && o > h.r)) continue;
      const a = (i - 1) * W + k; idx.push(a, a + 1, a + W + 1, a, a + W + 1, a + W);
    }
  });
  if (!idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPave', new THREE.Float32BufferAttribute(uv, 3));
  g.setIndex(idx); g.computeBoundingSphere();
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  extendMaterial(m, {
    id: 'skyline-pave', order: 10,
    apply(sh) {
      sh.vertexShader = inject(inject(sh.vertexShader, 'common', 'attribute vec3 aPave; varying vec3 vPave;'), 'begin_vertex', 'vPave = aPave;');
      sh.fragmentShader = inject(inject(sh.fragmentShader, 'common', 'varying vec3 vPave;'), 'color_fragment', PAVE);
      sh.fragmentShader = inject(inject(sh.fragmentShader, 'roughnessmap_fragment', 'roughnessFactor = paveRough;'), 'normal_fragment_maps', `{
  vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition); vec2 d1 = dFdx(vPave.xy), d2 = dFdy(vPave.xy);
  vec3 r2 = cross(dp2, normal), r1 = cross(normal, dp1);
  vec3 T = r2 * d1.x + r1 * d2.x, B = r2 * d1.y + r1 * d2.y;
  float det = max(dot(T, T), dot(B, B));
  if (det > 0.0) normal = normalize(normal + (T * paveTilt.x + B * paveTilt.y) * inversesqrt(det));
}`);
    },
  });
  attachPbr(m, { scan: 'granite-grain', strength: 0.8, key: 'skyline-pave', uv: 'vPave.xy + floor(vPave.x / 0.6) * 0.37' });
  applyRenderHooks(m, { wetness: 0.8, macro: 0.25 });
  const mesh = new THREE.Mesh(g, m);
  mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
  return mesh;
}
