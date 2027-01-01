// Painted foliage atlas and the shader that lights every interior plant.
import * as THREE from 'three';
import { extendUber, rng, surface, type MeshBuilder, type Surface, type Vec3 } from '../_kit/kit';
import { CM_LEAF_CODE, CM_LEAF_PARS, CM_LEAF_U, CM_LEAF_VERT, CM_LEAF_VPARS, CM_LIT } from './conservatories-mat';
import { add, cross, norm, sub, type V3 } from './mesh';

/** Tiles of the 4 × 4 atlas. */
export const TILE = { broad: 0, fern: 1, palm: 2, clump: 3, clump2: 4, olive: 5, bloom: 6, bloom2: 7, vine: 8, rosette: 9, grass: 10, orchid: 11, fan: 12, dense: 13, cypress: 14, solid: 15 } as const;
export type Tile = keyof typeof TILE;

const N = 2048, T = N / 4;
type G = CanvasRenderingContext2D;

function paint(g: G) {
  const R = rng('fdcf-leaves');
  const r = (a: number, b: number) => a + (b - a) * R();
  // Neutral-bright paint; the surface colour multiplies it.
  const col = (k: number, warm = 0) => `rgb(${Math.round(255 * Math.min(1, k * (0.92 + warm)))},${Math.round(255 * Math.min(1, k))},${Math.round(255 * Math.min(1, k * (0.86 - warm * 0.5)))})`;

  /** Pointed leaf from (x,y) along angle a. */
  const leaf = (x: number, y: number, a: number, L: number, w: number, k: number, veins = false, bend = 0) => {
    g.save(); g.translate(x, y); g.rotate(a);
    const W = L * w, b = bend * L;
    const path = () => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * 0.2, -W, L * 0.65, -W * 0.8 + b * 0.5, L, b); g.bezierCurveTo(L * 0.65, W * 0.8 + b * 0.5, L * 0.2, W, 0, 0); };
    const gr = g.createLinearGradient(0, -W, L * 0.3, W);
    gr.addColorStop(0, col(k * 1.12)); gr.addColorStop(0.5, col(k)); gr.addColorStop(1, col(k * 0.72));
    path(); g.fillStyle = gr; g.fill();
    if (veins) {
      g.save(); path(); g.clip();
      g.strokeStyle = col(k * 1.25, 0.08); g.lineWidth = Math.max(1, L * 0.012);
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(L * 0.5, 0, L, b); g.stroke();
      g.lineWidth = Math.max(0.8, L * 0.006); g.globalAlpha = 0.6;
      for (let i = 1; i < 9; i++) for (const s of [-1, 1]) { const u = (i / 10) * L; g.beginPath(); g.moveTo(u, b * (i / 10) ** 2); g.quadraticCurveTo(u + L * 0.05, s * W * 0.4, u + L * 0.16, s * W); g.stroke(); }
      g.restore();
    }
    g.restore();
  };
  const stem = (pts: number[][], w: number, k = 0.5) => { g.strokeStyle = col(k, 0.1); g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); for (const p of pts.slice(1)) g.lineTo(p[0], p[1]); g.stroke(); };
  const tile = (i: number, fn: () => void) => {
    g.save(); g.translate((i % 4) * T, Math.floor(i / 4) * T); g.beginPath(); g.rect(6, 6, T - 12, T - 12); g.clip(); fn(); g.restore();
  };
  const C = T / 2;

  // Single broad leaf, base at the bottom.
  tile(TILE.broad, () => { stem([[C, T - 8], [C, T - 90]], 12, 0.6); leaf(C, T - 80, -Math.PI / 2, T - 100, 0.62, 0.82, true); });
  // Pinnate fronds.
  const frond = (n: number, w: number, spread: number, k: number) => {
    const x = (t: number) => C + Math.sin(t * 2.4) * 14, y = (t: number) => T - 10 - t * (T - 30);
    for (let i = 0; i < n; i++) {
      const t = 0.08 + (0.9 * i) / n, L = (T * spread) * Math.sin(Math.PI * Math.min(0.97, 0.12 + t * 0.9)) * r(0.85, 1.05);
      for (const s of [-1, 1]) leaf(x(t), y(t), -Math.PI / 2 + s * (1.25 - t * 0.6) + r(-0.06, 0.06), L, w, k * r(0.8, 1.1), false, s * 0.08);
    }
    stem(Array.from({ length: 11 }, (_, i) => [x(i / 10), y(i / 10)]), 7, 0.75);
  };
  tile(TILE.fern, () => frond(26, 0.16, 0.42, 0.85));
  tile(TILE.palm, () => frond(30, 0.07, 0.5, 0.85));
  // Leafy clumps on branching twigs.
  const clump = (n: number, L: number, w: number, twigs: number, after?: (x: number, y: number) => void) => {
    const tips: number[][] = [];
    for (let i = 0; i < twigs; i++) {
      const a = (i / twigs) * 6.283 + r(-0.3, 0.3), d = r(0.45, 0.78) * C;
      const tx = C + Math.cos(a) * d, ty = C + Math.sin(a) * d;
      tips.push([tx, ty]); stem([[C, C + 40], [tx, ty]], 5, 0.4);
    }
    for (let i = 0; i < n; i++) {
      const f = i / n, t = tips[i % twigs], u = r(0.15, 1);
      const x = C + (t[0] - C) * u + r(-30, 30), y = C + (t[1] - C) * u + r(-30, 30);
      leaf(x, y, Math.atan2(y - C, x - C) + r(-1.1, 1.1), L * r(0.7, 1.25), w, 0.5 + 0.45 * f * r(0.8, 1.1), L > 60);
    }
    if (after) for (const t of tips) after(t[0], t[1]);
  };
  tile(TILE.clump, () => clump(320, 52, 0.4, 11));
  tile(TILE.clump2, () => clump(800, 28, 0.4, 13));
  tile(TILE.olive, () => clump(800, 36, 0.2, 12));
  const flower = (x: number, y: number, s: number, petals = 5) => {
    const a0 = r(0, 6);
    for (let i = 0; i < petals; i++) {
      const a = a0 + (i / petals) * 6.283;
      g.fillStyle = '#ff2a2a'; g.beginPath(); g.ellipse(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.6, s * 0.42, a, 0, 7); g.fill();
    }
    g.fillStyle = '#fff0a0'; g.beginPath(); g.arc(x, y, s * 0.25, 0, 7); g.fill();
  };
  // Flowers are keyed in pure red and recoloured by the shader.
  tile(TILE.bloom, () => clump(500, 34, 0.4, 12, (x, y) => { for (let i = 0; i < 26; i++) flower(C + (x - C) * r(0.2, 1.05) + r(-35, 35), C + (y - C) * r(0.2, 1.05) + r(-35, 35), r(5, 9)); }));
  tile(TILE.bloom2, () => clump(500, 36, 0.3, 11, (x, y) => { for (let i = 0; i < 16; i++) flower(C + (x - C) * r(0.3, 1) + r(-25, 25), C + (y - C) * r(0.3, 1) + r(-25, 25), r(7, 11), 8); }));
  // Hanging vines.
  tile(TILE.vine, () => {
    for (let i = 0; i < 9; i++) {
      const x = r(70, T - 70); const L = r(0.5, 0.97) * T, ph = r(0, 6), pts: number[][] = [];
      for (let y = 8; y < L; y += 16) { pts.push([x + Math.sin(y * 0.02 + ph) * 10, y]); }
      stem(pts, 3, 0.45);
      pts.forEach((p, k) => leaf(p[0], p[1], Math.PI / 2 + (k % 2 ? 0.9 : -0.9) + r(-0.3, 0.3), r(22, 36) * (1 - (0.4 * k) / pts.length), 0.5, r(0.6, 0.95)));
    }
  });
  // Rosette seen from above (bromeliad, agave).
  tile(TILE.rosette, () => { for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 11; i++) leaf(C, C, (i / 11) * 6.283 + ring * 0.3, (C - 16) * (1 - ring * 0.28) * r(0.85, 1), 0.2, 0.6 + ring * 0.15, true); });
  // Tuft of blades from the bottom centre.
  tile(TILE.grass, () => { for (let i = 0; i < 70; i++) { const a = r(-0.75, 0.75); leaf(C + r(-50, 50), T - 8, -Math.PI / 2 + a, r(220, 470) * (1 - Math.abs(a) * 0.4), 0.05, r(0.55, 1), false, a * 0.3); } });
  // Flowering spray on arching stems.
  tile(TILE.orchid, () => {
    for (let i = 0; i < 6; i++) leaf(C, T - 12, -Math.PI / 2 + (i - 2.5) * 0.45, 200, 0.3, 0.7, true);
    for (let i = 0; i < 4; i++) {
      const s = (i - 1.5) * 0.5, pts = Array.from({ length: 12 }, (_, k) => { const t = k / 11; return [C + s * 260 * t * t, T - 20 - 420 * t + 60 * t * t * t]; });
      stem(pts, 4, 0.5); pts.slice(5).forEach((p) => flower(p[0] + r(-8, 8), p[1], r(18, 26)));
    }
  });
  tile(TILE.fan, () => { stem([[C, T - 8], [C, C + 80]], 10, 0.6); for (let i = 0; i < 25; i++) leaf(C, C + 80, -Math.PI / 2 + (i / 24 - 0.5) * 4.2, r(250, 310), 0.09, r(0.65, 0.95)); });
  // Opaque mass of leaves.
  g.save(); g.translate((TILE.dense % 4) * T, Math.floor(TILE.dense / 4) * T); g.beginPath(); g.rect(0, 0, T, T); g.clip();
  g.fillStyle = col(0.28); g.fillRect(0, 0, T, T);
  for (let i = 0; i < 2200; i++) {
    const x = r(0, T), y = r(0, T), a = r(0, 6.28), L = r(26, 44), k = 0.35 + (0.6 * i) / 2200;
    for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) if (x + ox > -70 && x + ox < T + 70 && y + oy > -70 && y + oy < T + 70) leaf(x + ox, y + oy, a, L, 0.42, k);
  }
  g.restore();
  tile(TILE.cypress, () => {
    for (let i = 0; i < 1400; i++) { const t = R(), hw = 150 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)), 0.8) * (1 - t * 0.5); const o = r(-1, 1); leaf(C + o * hw, T - 20 - t * (T - 60), -Math.PI / 2 + o * 0.6, r(24, 44), 0.35, 0.45 + 0.5 * (i / 1400)); }
  });
  g.fillStyle = '#fff'; g.fillRect(3 * T, 3 * T, T, T);
}

let atlas: THREE.Texture | undefined;
function leafAtlas(): THREE.Texture {
  if (atlas) return atlas;
  let data = new Uint8Array(4).fill(255), n = 1;
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas'); c.width = c.height = N;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (g) {
      paint(g); n = N;
      const src = g.getImageData(0, 0, N, N).data;
      data = new Uint8Array(src.buffer.slice(0));
      // Bleed an average leaf tone into empty texels so mips keep clean edges.
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 128) { data[i] = 170; data[i + 1] = 185; data[i + 2] = 160; }
      }
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return (atlas = t);
}

/** Atlas uv of a point in a tile; (0,0) is the bottom left. */
export const tileUv = (t: number, u: number, v: number): [number, number] => [((t % 4) + 0.02 + u * 0.96) / 4, (Math.floor(t / 4) + 0.98 - v * 0.96) / 4];

// vLmInfo.y = night light reaching the vertex, vLmInfo.z = its warmth 0 (white) .. 1 (amber).
// lmU0.rgb = flower colour. lmU0.w = mode: 0 card, 1 bark, 2 tiled mass of leaves, 3 lamp lens, 4 stone, 5 soil.
// lmU1.x = gain, lmU1.y = metres per repeat.
const leafUber = extendUber({
  id: 'fdcf-leaf', pass: 'double', probes: false,
  uniforms: { uFdLeaf: { value: leafAtlas() }, ...CM_LEAF_U },
  pars: 'uniform sampler2D uFdLeaf;\n' + CM_LEAF_PARS,
  vertexPars: CM_LEAF_VPARS, vertex: CM_LEAF_VERT,
  code: CM_LEAF_CODE + /* glsl */` else {
  int mode = int(lmU0.w + 0.5);
  vec3 alb; float under = 1.0, desat = 0.36;
  vec2 dx = dFdx(vLmUv), dy = dFdy(vLmUv);
  if (mode == 0) {
    normal = gl_FrontFacing ? lmN0 : -lmN0;
    vec4 tx = textureGrad(uFdLeaf, vLmUv, dx, dy);
    // Hold coverage as mips shrink.
    float lod = max(0.0, log2(max(length(dx), length(dy)) * 2048.0));
    if (tx.a * (1.0 + lod * 0.2) < 0.4) discard;
    float key = smoothstep(0.12, 0.4, tx.r - tx.g);
    alb = mix(tx.rgb * vLmColor.rgb * 1.8, lmU0.rgb * (0.55 + 0.45 * tx.r), key);
    roughnessFactor = 0.62 + 0.2 * (1.0 - tx.g);
  } else if (mode == 2) {
    vec2 q = vLmUv / lmU1.y;
    vec2 o = vec2(${(13 % 4) / 4}, ${Math.floor(13 / 4) / 4});
    vec3 tx = textureGrad(uFdLeaf, o + (0.01 + 0.98 * fract(q)) * 0.25, dx / lmU1.y * 0.25, dy / lmU1.y * 0.25).rgb;
    float drift = lmN(vLmUv * 0.25);
    // A second, turned sample hides the repeat.
    vec2 q2 = mat2(0.6, 0.8, -0.8, 0.6) * q * 0.73 + 0.37;
    vec3 t2 = textureGrad(uFdLeaf, o + (0.01 + 0.98 * fract(q2)) * 0.25, dx / lmU1.y * 0.18, dy / lmU1.y * 0.18).rgb;
    tx = mix(tx, t2, smoothstep(0.4, 0.6, lmN(vLmUv * 0.6 + 3.0)));
    tx *= 0.7 + 0.6 * lmN(vLmUv * 0.9 + 11.0);
    alb = tx * vLmColor.rgb * 1.8 * mix(vec3(0.8, 0.9, 0.85), vec3(1.2, 1.15, 0.9), drift);
    roughnessFactor = 0.85;
  } else if (mode == 3) {
    alb = vLmColor.rgb; roughnessFactor = 0.4; desat = 0.0;
  } else {
    vec2 q = mode == 1 ? vLmUv * vec2(7.0, 1.6) : vLmUv * 1.5;
    float n = lmN(q) * 0.55 + lmN(vLmUv * 11.0) * 0.3 + lmN(vLmUv * 0.7) * 0.15;
    alb = vLmColor.rgb * (mode == 1 ? 0.45 + 1.1 * n : 0.65 + 0.7 * n);
    roughnessFactor = 0.85 + 0.12 * n; desat = 0.1;
    if (mode == 4) {
      // Coursed dry stone.
      vec2 s = vLmUv / vec2(0.7, 0.24); s.x += floor(s.y) * 0.43 + lmH(vec2(floor(s.y), 3.0));
      vec2 e = min(fract(s), 1.0 - fract(s)) * vec2(0.7, 0.24);
      float aa = 1.0 - smoothstep(0.03, 0.12, max(length(dx), length(dy)));
      alb *= mix(1.0, (0.8 + 0.35 * lmH(floor(s))) * mix(0.55, 1.0, smoothstep(0.005, 0.03, min(e.x, e.y))), aa);
    }
  }
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  // Daylight through the coated glass mutes the greens a little.
  diffuseColor.rgb = mode == 0 || mode == 2 ? mix(alb, vec3(dot(alb, vec3(0.3, 0.6, 0.1)) * vec3(1.12, 1.0, 0.86)), 0.2) * 1.08 : alb; metalnessFactor = 0.0;
  // Uplights catch undersides; lit leaves keep their green.
  if (mode == 0 || mode == 2) under = (0.22 + 1.5 * clamp(0.55 - wn.y * 0.8, 0.0, 1.0)) * (0.3 + 1.4 * smoothstep(0.25, 0.8, lmN(vLmWorld.xy * 1.4 + vLmWorld.z * 1.1))) * (0.6 + 0.9 * smoothstep(0.03, 0.14, alb.g));
#if LM_TIER >= 2
  if (mode == 0) under *= 0.6 + 0.8 * smoothstep(0.25, 0.75, lmN(vLmWorld.xz * 3.1 + vLmWorld.y * 2.3));
#endif
  // Trunks are lit on the side facing the fitting.
  if (mode == 1) under = (0.15 + 1.3 * smoothstep(-0.2, 0.9, dot(wn.xz, normalize(vec2(sin(vLmInfo.z * 40.0), cos(vLmInfo.z * 40.0)))))) * (0.6 + 0.8 * lmN(vLmUv * vec2(5.0, 1.2)));
  vec3 lamp = mix(vec3(1.0, 0.96, 0.92), vec3(1.0, 0.78, 0.54), vLmInfo.z);
  vec3 refl = mix(alb, vec3(dot(alb, vec3(0.3, 0.6, 0.1))), desat);
  vec3 lit = refl * lamp * vLmInfo.y * under * lmU1.x * uLmNight * uLmGlow * mix(0.6, 1.0, vLmColor.a);
  // The brightest leaves bleach toward the colour of the lamp.
  float hot = smoothstep(0.15, 0.9, dot(lit, vec3(0.3, 0.6, 0.1)));
  totalEmissiveRadiance = mix(lit, lamp * dot(lit, vec3(0.3, 0.6, 0.1)), hot * 0.5); }`,

  lit: /* glsl */`
  // Light passing through thin leaves.
  reflectedLight.directDiffuse += diffuseColor.rgb * vec3(0.05, 0.06, 0.03) * (1.0 - uLmNight) * vLmColor.a;
  reflectedLight.directSpecular *= 0.35;` + CM_LIT,
});

const lin = (h: number) => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const leafS = (color: number, bloom = 0xffffff, gain = 2.6): Surface => surface({ color, wet: 0, uber: leafUber, params: [...lin(bloom), 0, gain], bake: { density: 0, opacity: 0.25 } });
const solidS = (color: number, mode = 1, gain = 1.3, rep = 3): Surface => surface({ color, wet: 0, uber: leafUber, params: [0, 0, 0, mode, gain, rep], bake: { density: 0, opacity: mode === 3 ? 0 : 1 } });

export const F = {
  deep: leafS(0x3f5832), mid: leafS(0x53693e), fresh: leafS(0x607440), palm: leafS(0x5c7244), sage: leafS(0x808a6c), blue: leafS(0x6e8478),
  red: leafS(0x4a6830, 0x963c32), pink: leafS(0x4a6830, 0xa86e86), yellow: leafS(0x4a6830, 0xb09448), white: leafS(0x4a6830, 0xbcb8ae), violet: leafS(0x4a6830, 0x745e8c), orange: leafS(0x4a6830, 0xac7240),
  mass: solidS(0x3a542c, 2, 1.0, 3.2), massDry: solidS(0x4a5e36, 2, 0.9, 3.2),
  bark: solidS(0x6a5e50, 1, 2.2), pale: solidS(0x857c70, 1, 2.0), cactus: solidS(0x5f7a50), soil: solidS(0x40362a, 5, 0.4), stone: solidS(0x6f6a61, 4, 0.35), clay: solidS(0x7d6a5a, 4, 0.35),
  lamp: solidS(0x8a8a84, 3, 14),
};

const UP: V3 = [0, 1, 0];
const basis = (n: Vec3): [V3, V3] => { const x = norm(cross(n, Math.abs(n[1]) > 0.95 ? [1, 0, 0] : UP)); return [x, cross(n, x)]; };

/** Builds plants from leaf cards. `light` gives [level, warmth] for the plant being built. */
export class Garden {
  level = 0; warm = 0.5; ao = 1;
  /** 0 medium, 1 high, 2 ultra. */
  rich = 0;
  constructor(readonly b: MeshBuilder, readonly light: (x: number, y: number, z: number) => [number, number]) {}
  r(a = 0, c = 1) { return a + (c - a) * this.b.rand(); }
  any<T>(l: readonly T[]): T { return l[Math.floor(this.b.rand() * l.length)]; }
  /** Run fn with the light found at p. */
  at(p: Vec3, fn: () => void, k = 1) {
    [this.level, this.warm] = this.light(p[0], p[1], p[2]);
    this.rich = this.b.atLeast('ultra') ? 2 : this.b.atLeast('high') ? 1 : 0;
    const t = this.r(0.85, 1.15);
    const m = k * this.r(0.6, 1.3);
    // Sample at every vertex so light falls off across each plant.
    this.b.shade({ glow: this.b.lod ? this.level * m : (x, y, z) => this.light(x, y, z)[0] * m, phase: this.b.lod ? this.warm : (x, y, z) => this.light(x, y, z)[1], ao: this.ao, tint: [t * this.r(0.92, 1.08), t, t * this.r(0.9, 1.05)] }, fn);
  }
  private v(p: Vec3, n: Vec3, t: number, u: number, w: number) { const q = tileUv(t, u, w); return this.b.vert(p[0], p[1], p[2], n[0], n[1], n[2], q[0], q[1]); }
  /** Card centred on c spanning ±x and ±y. Normals bend away from `core`. */
  card(s: Surface, t: Tile, c: Vec3, x: Vec3, y: Vec3, core: Vec3) {
    const b = this.b, id = TILE[t], fl = b.rand() < 0.5 ? 1 : 0;
    b.begin(s);
    const P = [add(add(c, x, -1), y, -1), add(add(c, x, 1), y, -1), add(add(c, x, 1), y, 1), add(add(c, x, -1), y, 1)];
    const i = P.map((p, k) => this.v(p, norm(add(norm(sub(p, core)), UP, 0.35)), id, Math.abs(fl - (k === 1 || k === 2 ? 1 : 0)), k > 1 ? 1 : 0));
    b.tri(i[0], i[1], i[2]); b.tri(i[0], i[2], i[3]);
  }
  /** Bent strip growing from base along dir, arching by `lift` and drooping at the tip. */
  frond(s: Surface, t: Tile, base: Vec3, dir: Vec3, up: Vec3, L: number, W: number, lift: number, droop: number, seg = 2) {
    const b = this.b, id = TILE[t], w = norm(cross(dir, up));
    b.begin(s);
    let A = -1, B = -1;
    for (let i = 0; i <= seg; i++) {
      const f = i / seg, p = add(add(base, dir, L * f), up, L * (lift * f - droop * f * f));
      const n = norm(add(up, dir, 0.3 + f * 0.4));
      const a = this.v(add(p, w, -W / 2), n, id, 0, f), c = this.v(add(p, w, W / 2), n, id, 1, f);
      if (i) { b.tri(A, B, c); b.tri(A, c, a); }
      A = a; B = c;
    }
  }
  /** Upright crossed cards. */
  cross(s: Surface, t: Tile, base: Vec3, h: number, w: number, n = 2) {
    const a0 = this.r(0, 3.14), c = add(base, UP, h / 2), core = add(base, UP, -h * 0.3);
    for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI; this.card(s, t, c, [Math.cos(a) * w / 2, 0, Math.sin(a) * w / 2], [0, h / 2, 0], core); }
  }
  /** Volume of leaf cards around c. */
  puff(s: Surface, t: Tile, c: Vec3, r: number, n: number, flat = 0.75, size = 0.75) {
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + this.r(), e = this.r(-0.5, 1), ce = Math.sqrt(1 - e * e), d: V3 = [Math.cos(a) * ce, e * flat, Math.sin(a) * ce];
      const p = add(c, d, r * this.r(0.35, 0.7));
      const [x, y] = basis(norm(add(d, [this.r(-0.6, 0.6), this.r(-0.3, 0.6), this.r(-0.6, 0.6)])));
      const k = r * size * this.r(0.8, 1.2);
      this.card(s, t, p, add([0, 0, 0], x, k), add([0, 0, 0], y, k), c);
    }
  }
  /** Spray of fronds. */
  spray(s: Surface, t: Tile, base: Vec3, L: number, n: number, up: Vec3 = UP, lift = 0.8, droop = 0.9, wide = 0.8, seg = 2) {
    const [x, y] = basis(up), a0 = this.r(0, 6.28);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * 6.283 + this.r(-0.3, 0.3), d = add(add([0, 0, 0], x, Math.cos(a)), y, Math.sin(a)), l = L * this.r(0.75, 1.15);
      this.frond(s, t, base, d, up, l, l * wide, lift * this.r(0.7, 1.3), droop, seg);
    }
  }
  trunk(s: Surface, pts: Vec3[], r0: number, r1: number, seg = 5) { this.b.tube(s, pts, (t) => r0 + (r1 - r0) * t, { radial: seg }); }
  /** Pick by tier. */
  q(a: number, b: number, c = b) { return this.rich === 0 ? a : this.rich === 1 ? b : c; }
  /** Leaves trailing down from the top edge at p, facing out. */
  trail(p: Vec3, out: Vec3, w: number, h: number, s: Surface) {
    this.at(p, () => {
      const x: V3 = [-out[2] * w * 0.5, 0, out[0] * w * 0.5];
      this.card(s, 'vine', add(add(p, out, 0.25), UP, -h * 0.5 + 0.15), x, add([0, h * 0.5, 0], out, -0.2), add(p, out, -2));
    });
  }
  /** Small ground fitting. */
  lamp(p: Vec3, warm: number) {
    this.b.shade({ glow: 1, phase: warm, ao: 1 }, () => this.b.cylinder(F.lamp, p[0], p[1], p[2], 0.16, 0.22, 4, { rTop: 0.1 }));
  }

  shrub(p: Vec3, r: number, s: Surface, t: Tile = 'clump') {
    this.at(add(p, UP, r), () => {
      if (this.b.lod) { this.puff(s, t, add(p, UP, r * 0.5), r * 1.2, 4, 0.7, 1.0); return; }
      this.puff(s, t, add(p, UP, r * 0.55), r, this.q(8, 12, 16), 0.8, this.q(0.66, 0.58, 0.54));
    });
  }
  fern(p: Vec3, r: number, s: Surface = F.fresh) { this.at(add(p, UP, r), () => this.spray(s, 'fern', p, r, this.b.lod ? 5 : this.q(6, 9, 12), UP, 1.0, 1.0, 0.9, this.b.lod ? 1 : 2)); }
  broadleaf(p: Vec3, r: number, s: Surface = F.deep) { this.at(add(p, UP, r), () => this.spray(s, 'broad', add(p, UP, r * 0.2), r * 0.8, this.b.lod ? 5 : this.q(7, 10, 13), UP, 1.1, 0.9, 0.75, this.b.lod ? 1 : 2)); }
  treeFern(p: Vec3, h: number) {
    this.at(add(p, UP, h), () => {
      const top = add(p, [this.r(-0.5, 0.5), h, this.r(-0.5, 0.5)]);
      this.trunk(F.bark, [p, top], 0.22, 0.16, this.b.lod ? 3 : 4);
      this.spray(F.fresh, 'fern', top, 2.6, this.b.lod ? 7 : this.q(9, 12, 15), UP, 0.6, 0.9, 0.8, this.b.lod ? 1 : this.q(2, 3));
    });
  }
  palm(p: Vec3, h: number, s: Surface = F.palm) {
    this.at(add(p, UP, h), () => {
      const lean: V3 = [this.r(-0.8, 0.8), 0, this.r(-0.8, 0.8)], top = add(add(p, lean), UP, h);
      this.trunk(F.pale, [p, add(add(p, lean, 0.3), UP, h * 0.5), top], 0.3, 0.2, this.b.lod ? 4 : this.q(5, 7));
      this.spray(s, 'palm', top, 3.4, this.b.lod ? 7 : this.q(10, 13, 16), UP, 0.7, 1.0, 0.9, this.b.lod ? 1 : this.q(2, 3));
    });
  }
  tree(p: Vec3, h: number, r: number, s: Surface, t: Tile = 'clump', fat = 0.25, bark: Surface = F.bark) {
    this.at(add(p, UP, h), () => {
      const fork = add(p, [this.r(-0.3, 0.3), h * 0.55, this.r(-0.3, 0.3)]), lod = this.b.lod;
      this.trunk(bark, this.rich || fat > 0.8 ? [p, add(p, UP, h * 0.12), add(p, UP, h * 0.35), fork] : [p, fork], fat * (fat > 0.8 ? 1.0 : 1.25), fat * (fat > 0.8 ? 0.45 : 0.8), lod ? 4 : fat > 0.8 ? this.q(9, 12) : this.q(4, 6));
      const n = lod ? 3 : this.q(5, 6, 8);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + this.r(), o = i ? r * this.r(0.45, 0.75) : 0;
        const c: V3 = [fork[0] + Math.cos(a) * o, p[1] + h + (i ? this.r(-0.35, 0.2) : 0.3) * r, fork[2] + Math.sin(a) * o];
        if (!lod) this.trunk(bark, this.rich ? [fork, add(add(fork, sub(c, fork), 0.5), UP, -0.2), c] : [fork, c], fat * 0.5, fat * 0.15, this.q(3, 4));
        this.puff(s, t, c, r * (lod ? 0.75 : this.q(0.66, 0.6)), lod ? 6 : this.q(9, 13, 16), 0.65, lod ? 0.9 : this.q(0.7, 0.62, 0.58));
      }
    });
  }
  /** Feature tree under its own uplight: fuller crown and a fitting at its foot. */
  feature(p: Vec3, h: number, r: number, out: Vec3, kind: number) {
    if (kind === 0) this.tree(p, h * 0.68, r * 1.15, this.any([F.mid, F.fresh, F.deep]), 'clump2', 0.28);
    else if (kind === 1) this.palm(p, h * 0.85);
    else { this.treeFern(p, Math.min(h * 0.6, 6)); this.treeFern(add(p, [1.6, 0, 1.0]), Math.min(h * 0.4, 4)); }
    const foot = add(p, out, 1.6);
    this.fern(foot, 1.5, F.mid);
    if (!this.b.lod) { this.broadleaf(add(p, [out[2] * 1.5, 0, -out[0] * 1.5]), 1.5); this.lamp(add(p, out, 2.6), this.light(p[0], 2, p[2])[1]); }
  }
  cypress(p: Vec3, h: number, s: Surface = F.deep) { this.at(add(p, UP, h * 0.5), () => this.cross(s, 'cypress', p, h, h * 0.55, this.b.lod ? 2 : 3)); }
  agave(p: Vec3, r: number) { this.at(add(p, UP, 1), () => this.spray(F.blue, 'grass', p, r, this.b.lod ? 4 : this.q(6, 8, 10), UP, 1.2, 0.6, 0.7, 1)); }
  cactus(p: Vec3, h: number) {
    this.at(add(p, UP, h * 0.5), () => {
      this.b.lathe(F.cactus, [[0.25, 0], [0.3, h * 0.5], [0.24, h * 0.95], [0, h]], p[0], p[1], p[2], this.b.lod ? 4 : this.q(5, 8));
      if (!this.b.lod) for (let i = 0; i < 2; i++) { const a = this.r(0, 6.28), d: V3 = [Math.cos(a), 0, Math.sin(a)], y = h * this.r(0.3, 0.5); this.trunk(F.cactus, [add(p, UP, y), add(add(p, d, 0.7), UP, y + 0.2), add(add(p, d, 0.8), UP, y + h * 0.35)], 0.18, 0.14, this.q(4, 6)); }
    });
  }
  bed(p: Vec3, r: number, s: Surface) {
    this.at(add(p, UP, 1), () => {
      const t: Tile = this.b.rand() < 0.5 ? 'bloom' : 'bloom2';
      this.puff(s, t, add(p, UP, 0.25), r, this.b.lod ? 3 : this.q(4, 6, 8), 0.35, 0.8);
    });
  }
}

/** Surfaces of the pre-lit night interior. */
export const cmSurface = (mode: number): Surface => surface({ color: 0xffffff, wet: 0, uber: leafUber, params: [0, 0, 0, mode], bake: false });
