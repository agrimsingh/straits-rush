/** Context geometry for the preview sandbox only: water, quays, bridge decks and massing. */
import * as THREE from 'three';
import { pointInRing } from '../../../core/geo';
import { Rng } from '../../../core/rng';
import type { WorldContext } from '../../../core/world-types';
import { addWaterBody, extendMaterial, inject } from '../../../render/lighting/shared';
import type { BoatRoute } from '../api';
import { lightLook } from './effects';
import { BRIDGES, MASSING, OBSTACLE_RINGS, SHORE } from './previewData';
import { decode, type P2 } from './routes';

export const GROUND = 4, WATER = 1;


class Geo {
  p: number[] = []; n: number[] = []; c: number[] = [];
  col = new THREE.Color();
  tri(a: number[], b: number[], d: number[]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let x = u[1] * v[2] - u[2] * v[1], y = u[2] * v[0] - u[0] * v[2], z = u[0] * v[1] - u[1] * v[0]; const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l;
    for (const q of [a, b, d]) { this.p.push(q[0], q[1], q[2]); this.n.push(x, y, z); this.c.push(this.col.r, this.col.g, this.col.b); }
  }
  flat(ring: readonly P2[], y: number, up = true, holes: P2[][] = [], rect?: [number, number, number, number]) {
    const outer = rect ? [new THREE.Vector2(rect[0], rect[1]), new THREE.Vector2(rect[2], rect[1]), new THREE.Vector2(rect[2], rect[3]), new THREE.Vector2(rect[0], rect[3])] : ring.map((q) => new THREE.Vector2(q[0], q[1]));
    const hs = holes.map((h) => h.map((q) => new THREE.Vector2(q[0], q[1])));
    const faces = THREE.ShapeUtils.triangulateShape(outer, hs), all = [...outer, ...hs.flat()];
    for (const [i, j, k] of faces) {
      const A = all[i], B = all[j], C = all[k];
      const cross = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x); // >0 faces down
      const [b, c] = (cross > 0) === up ? [C, B] : [B, C];
      this.tri([A.x, y, A.y], [b.x, y, b.y], [c.x, y, c.y]);
    }
  }
  walls(ring: readonly P2[], y0: number, y1: number, inward = false) {
    let area = 0;
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; area += a[0] * b[1] - b[0] * a[1]; }
    for (let i = 0; i < ring.length; i++) {
      let a = ring[i], b = ring[(i + 1) % ring.length];
      if ((area > 0) !== inward) [a, b] = [b, a];
      const A = [a[0], y0, a[1]], B = [b[0], y0, b[1]], C = [b[0], y1, b[1]], D = [a[0], y1, a[1]];
      this.tri(A, B, C); this.tri(A, C, D);
    }
  }
  mesh(m: THREE.Material, cast = true) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o;
  }
}

function rippleMap() {
  const N = 256, d = new Uint8Array(N * N * 4), r = new Rng(5);
  const W = Array.from({ length: 22 }, (_, i) => [r.int(1, 6 + i), r.int(-6 - i, 6 + i), r.range(0, 6.28), 1 / (1 + i * 0.35)] as const);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let dx = 0, dy = 0;
    for (const [a, b, ph, k] of W) { const s = Math.cos(((a * x + b * y) / N) * 6.2832 + ph) * k, l = Math.hypot(a, b); dx += (s * a) / l; dy += (s * b) / l; }
    const o = (y * N + x) * 4; d[o] = 128 + dx * 14; d[o + 1] = 128 + dy * 14; d[o + 2] = 250; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export function buildPreview(ctx: WorldContext, routes: BoatRoute[]) {
  const shore = decode(SHORE);
  const group = new THREE.Group(), look = lightLook(ctx), r = new Rng(11);
  const night = { value: 0 };

  // Water
  const rp = rippleMap();
  const wm = new THREE.MeshStandardMaterial({ color: 0x2f3a28, roughness: look.real ? 0.22 : 0.35, metalness: 0, normalMap: rp, normalScale: new THREE.Vector2(0.7, 0.7) });
  wm.defines = { SR_NO_SURFACE: '' };
  const uT = { value: 0 };
  extendMaterial(wm, { id: 'marine-preview-water', uniforms: { uT }, apply(s) {
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `
      vec2 wp = vNormalMapUv * 40.0;
      vec2 nA = texture2D(normalMap, wp / 23.0 + vec2(uT * 0.012, uT * 0.006)).xy * 2.0 - 1.0;
      vec2 nB = texture2D(normalMap, wp / 7.3 - vec2(uT * 0.02, -uT * 0.015)).xy * 2.0 - 1.0;
      vec2 nC = texture2D(normalMap, wp.yx / 90.0 + vec2(uT * 0.004)).xy * 2.0 - 1.0;
      float dist = length(vViewPosition);
      vec2 nn = (nA * 0.45 + nB * 0.4 / (1.0 + dist / 60.0) + nC * 0.4) * 0.4 / (1.0 + dist / 400.0);
      vec3 wn = normalize(vec3(nn.x, 1.0, nn.y));
      normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);`).replace('void main() {', 'uniform float uT;\nvoid main() {');
  } });
  const wg = new THREE.PlaneGeometry(24000, 24000).rotateX(-Math.PI / 2);
  const uv = wg.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, wg.attributes.position.getX(i) / 40, wg.attributes.position.getZ(i) / 40);
  const water = new THREE.Mesh(wg, wm); water.position.y = WATER; water.receiveShadow = true; water.name = 'preview-water';
  group.add(water);
  if (look.water) addWaterBody({ kind: 'river', mesh: water, level: WATER, flow: [1, 0] });

  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  extendMaterial(solid, { id: 'marine-preview-solid', uniforms: { uN: night }, apply(s) {
    s.vertexShader = inject(inject(s.vertexShader, 'common', 'varying vec3 vW; varying vec3 vNw;'), 'begin_vertex', 'vW = position; vNw = normal;');
    let f = inject(s.fragmentShader, 'common', 'varying vec3 vW; varying vec3 vNw; uniform float uN;');
    f = inject(f, 'color_fragment', `
      float side = step(abs(vNw.y), 0.5); float along = dot(vW.xz, vec2(-vNw.z, vNw.x));
      float grit = fract(sin(dot(floor(vec2(along * 3.0, vW.y * 6.0) + vW.xz * (1.0 - side) * 4.0), vec2(12.9898, 78.233))) * 43758.5);
      diffuseColor.rgb *= 0.88 + 0.12 * grit;
      diffuseColor.rgb *= mix(0.55, 1.0, smoothstep(1.0, 1.8, vW.y));`);
    s.fragmentShader = f;
  } });

  // Land
  const g = new Geo();
  const rect: [number, number, number, number] = [-7000, -9000, 3200, 900];
  g.col.set(0x77706a); g.flat([], GROUND - 0.02, true, [shore], rect);
  g.col.set(0x9a9284); g.walls(shore, WATER - 0.5, GROUND, true);
  // Coastline so the sea lies off Marina South.
  const coast: P2[] = [[-7000, 890], [1500, 890], [900, 1900], [-300, 2300], [-7000, 3000]];
  for (const c of [coast]) { g.col.set(0x6f7260); g.flat(c, GROUND - 0.02); g.walls(c, WATER - 0.5, GROUND); }
  for (const s of OBSTACLE_RINGS) { const o = decode(s); g.col.set(0x6b5a48); g.walls(o, WATER - 0.3, 1.7); g.flat(o, 1.7); }
  for (const s of new Map(routes.flatMap((rt) => rt.stops).map((q) => [q.id, q])).values()) {
    if (pointInRing(s.landing.x, s.landing.z, shore)) continue;
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), lx = fz, lz = -fx;
    // Pontoon bridging hull and bank.
    let reach = 3; while (reach < 20 && pointInRing(s.pos.x + lx * reach, s.pos.z + lz * reach, shore)) reach += 0.5;
    const P = (a: number, b: number): P2 => [s.pos.x + fx * a + lx * b, s.pos.z + fz * a + lz * b];
    const o = [P(-9, 2.5), P(9, 2.5), P(9, reach + 1), P(-9, reach + 1)];
    g.col.set(0x7a6650); g.walls(o, WATER, 1.6); g.flat(o, 1.6);
  }
  for (const [y, s] of BRIDGES) {
    const o = decode(s), top = Math.max(y, 4.9), under = WATER + 3.0;
    g.col.set(0xb5ada0); g.walls(o, under, top); g.flat(o, top); g.col.set(0x6d675e); g.flat(o, under, false);
  }
  group.add(g.mesh(solid));

  // Massing with simple windows.
  const bm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  extendMaterial(bm, { id: 'marine-preview-city', uniforms: { uN: night }, apply(s) {
    s.vertexShader = inject(inject(s.vertexShader, 'common', 'varying vec3 vW; varying vec3 vNw;'), 'begin_vertex', 'vW = position; vNw = normal;');
    let f = inject(s.fragmentShader, 'common', 'varying vec3 vW; varying vec3 vNw; uniform float uN;');
    f = inject(f, 'color_fragment', `
      vec2 q = vec2(dot(vW.xz, vec2(-vNw.z, vNw.x)), vW.y) / vec2(3.2, 3.8); vec2 cell = floor(q); vec2 fr = fract(q);
      float aa = clamp(length(fwidth(q)) * 1.5, 0.0, 1.0);
      float win = step(abs(vNw.y), 0.5) * mix(step(0.18, fr.x) * step(fr.x, 0.85) * step(0.25, fr.y) * step(fr.y, 0.8), 0.37, aa);
      float hh = fract(sin(dot(cell + floor(vW.xz / 200.0), vec2(12.9898, 78.233))) * 43758.5453);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.1, 0.12), win);`);
    f = inject(f, 'roughnessmap_fragment', 'roughnessFactor = mix(0.7, 0.2, win);');
    f = inject(f, 'emissivemap_fragment', `totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * win * mix(step(0.72, hh), 0.2, aa) * uN * ${(look.real ? 0.35 : 0.8).toFixed(2)};`);
    s.fragmentShader = f;
  } });
  const cg = new Geo(), pal = [0xb8b2a6, 0x9c9a96, 0xc9b79a, 0x8e9498, 0xd2cbbd, 0xa58f7c];
  for (const [h, s] of MASSING) {
    const o = decode(s); cg.col.set(pal[r.int(0, pal.length)]).multiplyScalar(r.range(0.75, 1.05));
    cg.walls(o, GROUND - (pointInRing(o[0][0], o[0][1], shore) ? 3.5 : 0.2), GROUND + h); cg.flat(o, GROUND + h);
  }
  group.add(cg.mesh(bm));

  return { group, update(t: number, n: number) { night.value = n; uT.value = t; } };
}
