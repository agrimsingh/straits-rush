// Small service clutter behind the barriers and soft contact shading under the fittings.
import * as THREE from 'three';
import { add, lift, mul, type Mesh3, type V } from './mesh';
import { edgeOf, held } from './plan';
import { MAT } from './shading';
import { walled, type Site } from './site';

const IRON = 0x34373a, RUBBER = 0x1e1f20;

/** Local frame on the ground: x along the road, z away from it. */
function frame(o: V, f: V, out: V) { return (x: number, y: number, z: number): V => add(lift(add(o, f, x), y), out, z); }
type F = ReturnType<typeof frame>;

function bin(g: Mesh3, o: V) {
  g.use(MAT.metal, 0x3f4a44, 0.3).lathe(o, [[0.24, 0], [0.27, 0.05], [0.29, 0.78], [0.3, 0.8], [0.3, 0.84]], 12);
  g.use(MAT.metal, IRON, 0.4).lathe(lift(o, 0.84), [[0.31, 0], [0.3, 0.06], [0.22, 0.16], [0.12, 0.2], [0.01, 0.21]], 12);
  g.use(MAT.wood, 0x7a6450);
  for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283, c: V = [o[0] + Math.cos(a) * 0.3, o[1], o[2] + Math.sin(a) * 0.3]; g.beam(lift(c, 0.12), lift(c, 0.72), 0.07, 0.07); }
}

function cabinet(g: Mesh3, L: F) {
  g.use(MAT.stone, 0x77746e).block(L(-0.5, -0.1, 0), L(0.5, -0.1, 0), 0.55, 0.25, 0);
  g.use(MAT.metal, 0x6d726c, 0.2).block(L(-0.42, 0.15, 0), L(0.42, 0.15, 0), 0.42, 1.0, 0.03);
  g.use(MAT.metal, 0x5d625d, 0.2).block(L(-0.47, 1.15, 0), L(0.47, 1.15, 0), 0.52, 0.06, 0.02);
  g.use(MAT.rubber, RUBBER).beam(L(0, 0.22, -0.212), L(0, 1.08, -0.212), 0.015, 0.015);
  for (let k = 0; k < 4; k++) g.beam(L(-0.32, 0.85 + k * 0.05, -0.212), L(-0.1, 0.85 + k * 0.05, -0.212), 0.012, 0.02);
  g.use(MAT.metal, 0x8a8a88, 0.6).beam(L(0.06, 0.6, -0.23), L(0.06, 0.75, -0.23), 0.03);
}

function sandbags(S: Site, g: Mesh3, L: F) {
  for (let row = 0; row < 3; row++) for (let k = 0; k < 3 - row; k++) {
    const x = (k - (2 - row) / 2) * 0.52 + (S.rnd() - 0.5) * 0.06, y = 0.09 + row * 0.15, z = (S.rnd() - 0.5) * 0.08;
    g.use(MAT.cloth, 0x8c8068, 0, S.rnd()).tube([L(x - 0.28, y, z), L(x - 0.2, y, z), L(x, y + 0.01, z), L(x + 0.2, y, z), L(x + 0.28, y, z)], (i) => [0.03, 0.11, 0.13, 0.11, 0.03][i], 6);
  }
}

function extinguisher(g: Mesh3, L: F) {
  g.use(MAT.metal, IRON, 0.4).beam(L(0, 0, 0.12), L(0, 1.5, 0.12), 0.06);
  g.use(MAT.metal, 0x8e3a32, 0.1).lathe(L(0, 0.55, 0), [[0.08, 0], [0.1, 0.03], [0.1, 0.45], [0.05, 0.53], [0.03, 0.6], [0.01, 0.62]], 8);
  g.use(MAT.rubber, RUBBER).tube([L(0, 1.12, 0), L(0.13, 1.08, 0), L(0.14, 0.7, 0)], 0.015, 4);
  g.use(MAT.metal, 0xb8b2a6, 0.1).beam(L(-0.13, 1.42, 0.08), L(0.13, 1.42, 0.08), 0.02, 0.25);
}

function sign(g: Mesh3, L: F) {
  g.use(MAT.metal, IRON, 0.4);
  for (const x of [-0.4, 0.4]) g.beam(L(x, -0.1, 0), L(x, 1.7, 0), 0.06);
  g.use(MAT.metal, 0x4a4038, 0.2).beam(L(-0.5, 1.45, -0.05), L(0.5, 1.45, -0.05), 0.04, 0.6);
  g.use(MAT.metal, 0xbdb6a6, 0);
  for (let k = 0; k < 3; k++) g.beam(L(-0.38, 1.6 - k * 0.14, -0.075), L(0.3 - k * 0.18, 1.6 - k * 0.14, -0.075), 0.01, k ? 0.04 : 0.07);
}

function uplight(g: Mesh3, o: V) {
  g.use(MAT.metal, IRON, 0.4).lathe(o, [[0.03, -0.05], [0.03, 0.12], [0.11, 0.14], [0.12, 0.3]], 8);
  g.use(MAT.glow, 0xffe2c0, 2.2).lathe(lift(o, 0.3), [[0.1, 0], [0.01, 0.02]], 8);
}

/** A visible ground fitting that lights the planting around it. */
export function groundLight(S: Site, o: V, real: boolean) {
  const g = S.g(o); g.base = o[1];
  uplight(g, o);
  S.uplights.push(o);
  S.glow(lift(o, 1.2), 0xffe0c0, 5, 9);
  if (real) S.lights.push({ position: { x: o[0], y: o[1] + 3, z: o[2] }, color: 0xffe0c0, intensity: 26, range: 13, preset: 'window' });
}

/** Occasional clutter in gaps of the planting behind the barriers. */
export function buildClutter(S: Site) {
  if (S.level === 0) return;
  const p = S.t.data.paths[0], r = S.rnd, gap = S.rich ? 26 : 45;
  let kind = 0;
  for (let s = 30; s < p.length; s += gap * (0.7 + r() * 0.6)) {
    if (S.skipped(0, s)) continue;
    const q = S.t.sampleAt(0, s), first = r() < 0.5 ? 1 : -1;
    for (const side of [first, -first]) {
      if ((edgeOf(q, side) !== 'bed' && edgeOf(q, side) !== 'kerb') || !walled(q, side) || S.crowded(0, s, side, 6)) continue;
      const e = S.beside(0, s, side, 2.0), y = held(s) ? S.ground(e[0], e[2]) : S.land(e[0], e[2]);
      if (e[1] - y > 1.8 || y - e[1] > 0.5 || !S.free(e[0], e[2], 1.5, e[1]) || S.isTaken(e[0], e[2], 2)) continue;
      const o: V = [e[0], y, e[2]], f = S.fwd(0, s), out = mul(S.left(0, s), side), L = frame(o, f, out), g = S.g(o);
      g.base = y;
      switch (kind++ % 5) {
        case 0: bin(g, o); S.shade(o, 0.6); break;
        case 1: {
          cabinet(g, L); S.shade(o, 0.6, 0.9, f);
          // Cable leaving the cabinet along the ground.
          const run: V[] = [];
          for (let k = 0; k <= 8; k++) { const c = L(0.45 + k * 0.9, 0, -0.1 - Math.sin(k * 0.9) * 0.15 - k * 0.04); run.push([c[0], (held(s) ? S.ground(c[0], c[2]) : S.land(c[0], c[2])) + 0.03, c[2]]); }
          g.use(MAT.rubber, RUBBER).tube([L(0.42, 0.3, -0.1), ...run], 0.03, 4);
          break;
        }
        case 2: sandbags(S, g, L); S.shade(o, 0.5, 1.2, f); break;
        case 3: extinguisher(g, L); S.shade(o, 0.35); break;
        default:
          // Elsewhere the Gardens' own wayfinding posts stand in for this sign.
          if (held(s)) { sign(g, L); S.shade(o, 0.3, 0.7, f); } else { extinguisher(g, L); S.shade(o, 0.35); }
      }
      S.take(o[0], o[2], 1.8);
      break;
    }
  }
}

/** One blended mesh of soft dark patches. */
export function contactShadows(S: Site) {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (const { p, f, a, b } of S.shades) {
    const x: V = [f[2], 0, -f[0]], i = pos.length / 3, c = lift(p, 0.04);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(...add(add(c, x, u * a), f, v * b)); uv.push(u, v); }
    idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vU; void main(){ float a = 1.0 - smoothstep(0.25, 1.0, length(vU)); gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * 0.6); }',
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'supertree-contact'; mesh.userData.bake = { exclude: true }; mesh.userData.noReflection = true;
  return { mesh, dispose() { g.dispose(); m.dispose(); } };
}
