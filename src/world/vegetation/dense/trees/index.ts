/** Alternative tree kit: de-lit photographs of whole trees on an inflated core with lobes anchored around it. */
import * as THREE from 'three';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { AssetPack, assetIO } from '../../../../core/assets-io';
import type { WorldContext } from '../../../../core/world-types';
import { registeredLights } from '../../../../render/lighting/shared/hooks';
import { fieldInput } from '../../../../render/lighting/step/night-field/api';
import { denseHolds } from '../gate';
import type { DenseBuild, DenseTree as TreeSpec } from '../types';
import { CLUMPY, FORMS, LOOSE, UPRIGHT, YOUNG } from './cast';
import { GRID, KNEE, PROTO_TEXELS, TREE_TEXELS, casterMaterial, makeUniforms, treeMaterial } from './material';

interface Proto {
  name: string; kind: string; palm: boolean; w: number; h: number; base: number; top: number; bottom: number; clear: number;
  crown: number[]; gw: number; gh: number; grid: string; rect: number[]; g: Uint8Array; i: number; lobed: boolean;
}

const { clamp, smoothstep } = THREE.MathUtils;
const MAX_LOBES = 16;

function rng(seed: number) {
  let s = (Math.imul(Math.floor(seed * 7919) | 0, 0x9e3779b1) ^ 0x85ebca6b) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function sample(P: Proto, u: number, v: number, c: number) {
  const x = clamp(u * P.gw - 0.5, 0, P.gw - 1.001), y = clamp(v * P.gh - 0.5, 0, P.gh - 1.001);
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, k = (j * P.gw + i) * 4 + c, r = P.gw * 4, g = P.g;
  return ((g[k] * (1 - a) + g[k + 4] * a) * (1 - b) + (g[k + r] * (1 - a) + g[k + r + 4] * a) * b) / 255;
}

/** Lobes around the upper rim of a crown: centre, radii and outward direction, in image units. */
function rimLobes(P: Proto) {
  const out: number[][] = [];
  if (P.palm || ['bamboo', 'frangi', 'khaya'].includes(P.kind)) return out;
  const [cu, cv, cru, crv] = P.crown, r = 0.3 * Math.min(cru * P.w, crv * P.h * 1.3);
  for (const deg of [-165, -135, -105, -75, -45, -15, 15, 165]) {
    const t = (deg * Math.PI) / 180, ox = Math.cos(t), oy = Math.sin(t);
    let e = 0.4;
    for (let k = 0.4; k < 1.4; k += 0.05) if (sample(P, cu + ox * cru * k, cv + oy * crv * k, 2) > 0.45) e = k;
    if (e < 0.6) continue;
    // Move inward until the lobe is well filled, so no stray clumps float free of it.
    for (let inset = 0.6; inset < 1.6; inset += 0.25) {
      const u = (cu * P.w + ox * (cru * P.w * e - r * inset)) / P.w, v = (cv * P.h + oy * (crv * P.h * e - r * inset)) / P.h;
      let fill = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) fill += sample(P, u + (a * 0.5 * r) / P.w, v + (b * 0.45 * r) / P.h, 2) / 9;
      if (fill > 0.68) { out.push([u, v, r / P.w, (r * 0.85) / P.h, ox, oy]); break; }
    }
  }
  return out;
}

function axisEnd(P: Proto) {
  if (P.palm) return P.crown[0];
  const j = clamp(Math.floor(P.clear * P.gh) + 1, 0, P.gh - 1);
  let s = 0, w = 0;
  for (let i = 0; i < P.gw; i++) { const c = P.g[(j * P.gw + i) * 4]; s += c * (i + 0.5); w += c; }
  return w > 0 && P.clear < P.bottom - 0.1 ? s / w / P.gw : P.base;
}

/** Metres per image unit. The bare trunk alone stretches to reach the wanted clearance; `floor` is a hard minimum. */
function fit(T: TreeSpec, P: Proto, clear: number, floor = 0) {
  const span = P.bottom - P.top, c0 = (P.bottom - P.clear) / span;
  let H = T.height, c1 = c0;
  if (clear > 0 && c0 > 0.12) c1 = clamp(clear / H, c0 * 0.6, Math.min(0.7, c0 * 2.4));
  if (floor > H * c1 && c0 > 0.08) {
    // Lift the whole crown rather than squash it.
    const crownH = H * (1 - c1);
    H = Math.max(H, floor + crownH * 0.75); c1 = floor / H;
  }
  const sy = (H * (1 - c1)) / (span * (1 - c0)), natural = (sy * P.w) / P.h, w = (P.w - 16) / P.w;
  // Crowns keep to the layout's width.
  const want = (T.crown || w * natural) / (w * natural), sx = natural * clamp(want, 0.62, 1.2);
  return { sx, sy, knee: H * c1, W: w * sx, H, want, stretch: sx / natural };
}

/** One shared mesh for every tree at a level of detail. */
function template(cols: number, crownRows: number, trunkRows: number, parts: number[], lobes: number, lobeN: number, cap: number) {
  const a: number[] = [], idx: number[] = [];
  const grid = (xs: number[], ys: number[], part: number) => {
    const b = a.length / 4, n = xs.length;
    for (const y of ys) for (const x of xs) a.push(x, y, part, 0);
    for (let j = 0; j < ys.length - 1; j++) for (let i = 0; i < n - 1; i++) { const q = b + j * n + i; idx.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); }
  };
  const steps = (n: number, from = 0, to = 1) => Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  const ys = [...steps(crownRows, 0, KNEE), ...steps(trunkRows, KNEE, 1).slice(1)];
  for (const p of parts) grid(steps(cols), p === 2 ? [0, 0.5, 1] : ys, p);
  for (let l = 0; l < lobes; l++) grid(steps(lobeN), steps(lobeN), l);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('aTpl', new THREE.Float32BufferAttribute(a, 4));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((a.length / 4) * 3), 3));
  const ids = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, cap)), 1).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aTree', ids);
  g.setIndex(idx); g.instanceCount = 0;
  return { g, ids, tris: idx.length / 3 };
}

function dataTexture(d: Float32Array, w: number, h: number) {
  const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType);
  t.needsUpdate = true;
  return t;
}

async function grainMap(buf: ArrayBuffer) {
  const bmp = await createImageBitmap(new Blob([buf]), { colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

async function loadKit(ctx: WorldContext, dir: string) {
  // The whole kit ships as one archive.
  const pack = await AssetPack.fromBuffer(await assetIO.read(`${dir}kit.pack.bin`), dir);
  const ktx = new KTX2Loader().detectSupport(ctx.renderer);
  let bytes = 0;
  const get = async (n: string) => {
    const buf = await pack.read(`${n}.ktx2`);
    const x = await new Promise<THREE.CompressedTexture>((ok, no) => ktx.parse(buf, ok, no));
    x.anisotropy = 4;
    for (const m of x.mipmaps as { data: Uint8Array }[]) bytes += m.data.byteLength;
    return x;
  };
  const [doc, albedo, form, grain] = await Promise.all([pack.text('trees.json').then((t) => JSON.parse(t) as { trees: Proto[] }), get('albedo'), get('shape'), pack.read('grain.jpg').then(grainMap)]).finally(() => ktx.dispose());

  const lib = new Map<string, Proto>();
  const pd = new Float32Array(doc.trees.length * PROTO_TEXELS * 4), G = GRID * 8, gd = new Uint8Array(G * G * 4);
  doc.trees.forEach((P, i) => {
    P.g = Uint8Array.from(atob(P.grid), (c) => c.charCodeAt(0)); P.i = i; lib.set(P.name, P);
    const o = i * PROTO_TEXELS * 4, rim = rimLobes(P);
    P.lobed = rim.length > 2;
    pd.set([...P.rect, P.base, P.clear, P.bottom, P.top, ...P.crown, clamp(axisEnd(P) - P.base, -0.03, 0.03), P.palm ? P.crown[1] : P.clear, P.palm ? 1 : 0, 0], o);
    if (P.lobed) for (let k = 0; k < 8; k++) pd.set([...rim[k % rim.length], 0, 0], o + 16 + k * 8);
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) for (let c = 0; c < 4; c++)
      gd[(((i >> 3) * GRID + y) * G + (i % 8) * GRID + x) * 4 + c] = sample(P, (x + 0.5) / GRID, (y + 0.5) / GRID, c) * 255;
  });
  const grid = new THREE.DataTexture(gd, G, G);
  grid.minFilter = grid.magFilter = THREE.LinearFilter; grid.needsUpdate = true;

  const protos = dataTexture(pd, PROTO_TEXELS, doc.trees.length);
  bytes += 768 * 768 * 4 * 1.33;
  return { doc, lib, albedo, form, grain, grid, protos, bytes, dispose() { for (const t of [albedo, form, grain, grid, protos]) t.dispose(); } };
}

// Every placement in a session shares one copy of the kit.
let shared: { kit: ReturnType<typeof loadKit>; users: number } | null = null;
function release() {
  if (shared && --shared.users === 0) { void shared.kit.then((k) => k.dispose(), () => {}); shared = null; }
}

export const forms = Object.keys(FORMS);

type HideTest = (x: number, y: number, z: number) => boolean;
const hides = new Set<HideTest>(), redraws = new Set<() => void>();
/** Stop drawing the kit trees `test` picks while another layer draws its own there. Returns the undo. */
export function hideDenseTrees(test: HideTest): () => void {
  hides.add(test); redraws.forEach((f) => f());
  return () => { if (hides.delete(test)) redraws.forEach((f) => f()); };
}

/** A bank of circuit floodlights. `aim` points the way its lamps throw. */
interface Bank { x: number; y: number; z: number; ax: number; az: number; w: number }

function banks(): Bank[] {
  const R = fieldInput.route, out: Bank[] = [];
  if (!R?.circuit) return out;
  const add = (x: number, y: number, z: number, dx: number, dz: number, w: number) => {
    const l = Math.hypot(dx, dz);
    out.push({ x, y, z, ax: l > 0.05 ? dx / l : 0, az: l > 0.05 ? dz / l : 0, w });
  };
  for (const f of [...R.fixtures, ...[...fieldInput.extra].flat()]) {
    if (f.p[1] - f.to[1] < 6 || f.range < 30) continue;
    // The truss records one source straight down on its own side and one thrown across the road.
    const dx = f.to[0] - f.p[0], dz = f.to[2] - f.p[2];
    const truss = f.range === 44 && f.cone === 1.5;
    if (truss && Math.hypot(dx, dz) < 1) continue;
    const back = truss ? 1.6 : 0;
    add(f.p[0] - dx * back, f.p[1], f.p[2] - dz * back, dx, dz, 1);
  }
  for (const b of registeredLights().batches) for (const l of b) {
    if (l.preset !== 'flood' || (l.range ?? 40) < 25) continue;
    add(l.position.x, l.position.y, l.position.z, l.direction?.x ?? 0, l.direction?.z ?? 0, 1);
  }
  return out;
}

export const build: DenseBuild = async ({ ctx, level, trees, dir, budget, stream, track: id }) => {
  shared ??= { kit: loadKit(ctx, dir), users: 0 };
  shared.users++;
  const { doc, lib, albedo, form, grain, grid, protos: tProtos, bytes } = await shared.kit.catch((e) => { release(); throw e; });

  // Upload ahead of the first draw, yielding when that takes a while.
  if (stream && !denseHolds(ctx.params)) for (const t of [albedo, form, grain]) {
    if ((ctx.renderer.properties.get(t) as { __webglTexture?: unknown }).__webglTexture) continue;
    ctx.renderer.initTexture(t); ctx.renderer.getContext().flush();
    await stream.breathe();
  }

  // Choose photographs, avoiding the same one on neighbouring trunks.
  const list = trees.filter((t) => t.form !== 'none' && t.height > 0);
  const cell = (x: number, z: number) => `${Math.floor(x / 16)},${Math.floor(z / 16)}`;
  const near = new Map<string, { x: number; y: number; z: number; r: number; n: string }[]>();
  const around = (x: number, z: number) => {
    const out: { x: number; y: number; z: number; r: number; n: string }[] = [], cx = Math.floor(x / 16), cz = Math.floor(z / 16);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(near.get(`${cx + i},${cz + j}`) ?? []));
    return out;
  };
  const track = ctx.race?.track, circuit = id === 'marina-night';
  const rows = Math.max(1, Math.ceil(list.length / 256)), td = new Float32Array(rows * 256 * TREE_TEXELS * 4);
  const pos = new Float32Array(list.length * 4);
  const pick = (T: TreeSpec, i: number) => {
    const [x, y, z] = T.pos, R = rng((T.seed ?? i) + x * 0.37 + z * 0.11), F = FORMS[T.form] ?? FORMS['rounded-crown'];
    const used = new Set(around(x, z).filter((q) => Math.hypot(q.x - x, q.z - z) < 16).map((q) => q.n));
    // Prefer a photograph whose proportions suit the wanted size.
    const ratio = T.crown / T.height, young = T.height < 10 && ratio < 0.68 && T.form !== 'pruned-vase';
    const miss = (n: string) => {
      const q = lib.get(n)!, m = Math.log(fit(T, q, T.clear).want);
      const own = young ? (YOUNG.includes(n) ? 0 : 0.5) : F.cast.includes(n) ? 0 : 0.3;
      const flood = circuit ? (LOOSE.includes(n) ? -0.15 : CLUMPY.includes(n) ? 0.35 : 0) : 0;
      return (m < 0 ? -2 * m : m) + own + flood + (used.has(n) ? 0.3 : 0) + R() * 0.3;
    };
    const cast = young ? [...new Set([...YOUNG, ...F.cast])] : F.lobes && ratio < 0.85 ? [...new Set([...F.cast, ...UPRIGHT])] : F.cast;
    const P = lib.get(cast.map((n) => [miss(n), n] as const).sort((a, b) => a[0] - b[0])[0][1])!;
    const clear = (T.clear ?? 0) * (P.lobed ? 0.9 : 1);
    let k = fit(T, P, clear), floor = 0, edge = 99, rx = 0, rz = 0, room = 0, leanA = R() * 6.283;
    if (T.lift) k = fit(T, P, clear, T.lift);
    if (track) {
      // Keep foliage over the racing surface above 5 m.
      const m = track.project({ x, y, z }, T.s);
      const gap = Math.abs(m.lateral) - ((m.lateral > 0 ? m.left?.halfWidth : m.right?.halfWidth) ?? m.halfWidth);
      const dx = m.center.x - x, dz = m.center.z - z, dl = Math.hypot(dx, dz) || 1;
      rx = dx / dl; rz = dz / dl;
      const need = 5.2 + m.center.y - y;
      if (gap < k.W * 0.65 && T.height > 7 && need > k.knee - 1 && !(T.lift && T.lift >= need)) {
        floor = need;
        // With room beside the road the low foliage over it is trimmed; close to it the crown is lifted.
        if (gap > k.W * 0.3 && P.lobed) {
          room = gap;
          if (need - k.knee > 0.8) k = fit(T, P, clear, need - 0.8);
        } else k = fit(T, P, clear, floor);
      }
      // Roadside crowns lean a little toward the open road.
      if (R() < 0.6 && !room) leanA = Math.atan2(dz, dx) + (R() - 0.5) * 1.8;
      edge = gap;
    }
    const key = cell(x, z);
    if (!near.has(key)) near.set(key, []);
    near.get(key)!.push({ x, y, z, r: k.W / 2, n: P.name });
    return { T, P, F, R, k, floor, edge, rx, rz, room, leanA };
  };
  const picks: ReturnType<typeof pick>[] = [];
  for (let i = 0; i < list.length; i++) { picks.push(pick(list[i], i)); if (i % 48 === 47) await stream?.breathe(); }
  picks.forEach(({ T, P, F, R, k, floor, rx, rz, room, leanA }, i) => {
    const [x, y, z] = T.pos;
    // Crowns crowded by neighbours lose some sky, whatever the sun's bearing.
    let crowd = 0;
    for (const q of around(x, z)) { const d = Math.hypot(q.x - x, q.z - z); if (d > 0.01) crowd += 1 - smoothstep(d, 0.3 * (q.r + k.W / 2), q.r + k.W / 2); }
    const tv = (0.84 + R() * 0.3) * (F.tone ?? 1), th = (R() - 0.5) * 0.24, lean = P.lobed ? k.W * (0.01 + R() * 0.03) : 0, yaw = (T.heading ?? 0) + R() * 6.283;
    td.set([x, y, z, P.i, k.sx, k.sy, k.knee, R() < 0.5 ? -1 : 1, tv * (1 + th), tv, tv * (1 - th), P.palm ? 0.7 : F.dense ?? 1.2,
      Math.cos(yaw), Math.sin(yaw), 1 + R() * 50, P.lobed ? Math.min(MAX_LOBES, F.lobes ?? 0) : 0, 1 - 0.15 * Math.min(1, crowd / 2), Math.cos(leanA) * lean, Math.sin(leanA) * lean, floor, rx, rz, R() * 2 - 1, circuit ? 1 : 0, room, clamp(1 / k.stretch, 0.85, 1.4), (T.crown || k.W) / 2, 0, 0, 0, 0, 0], i * TREE_TEXELS * 4);
    pos.set([x, y + k.H / 2, z, Math.max(k.H, k.W) * 0.8], i * 4);
  });

  const tTrees = dataTexture(td, 256 * TREE_TEXELS, rows);
  // Each crown on the circuit takes its light from the nearest bank of floodlights.
  let seen = -1;
  const light = () => {
    const v = registeredLights().version * 4096 + fieldInput.version;
    if (v === seen) return;
    seen = v;
    const B = banks();
    if (!B.length) return;
    picks.forEach(({ T, k, edge, rx, rz }, i) => {
      const [x, y, z] = T.pos, cy = y + (k.knee + k.H) / 2, r = k.W / 2, o = i * TREE_TEXELS * 4;
      let best = 0, bx = rx, by = 0.2, bz = rz;
      for (const b of B) {
        const dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz);
        if (d > 70 || Math.abs(b.y - cy) > 20) continue;
        // Lamps throw across the road; crowns behind the truss get spill only close to it.
        const facing = -(dx * b.ax + dz * b.az) / (d || 1), gap = Math.max(0, d - r * 0.7);
        const reach = facing > 0.2 ? 30 : 14;
        const w = b.w * Math.exp(-((gap / reach) ** 2)) * (facing > 0.2 ? 1 : 0.85);
        if (w > best) { best = w; bx = dx / (d || 1); bz = dz / (d || 1); by = clamp((b.y - cy) / (d || 1), 0.15, 0.6); }
      }
      // Crowns between the bank and this one take most of the light.
      let block = 0;
      for (const q of around(x, z)) {
        const dx = q.x - x, dz = q.z - z, along = dx * bx + dz * bz, side = Math.abs(dx * bz - dz * bx);
        if (along > 2 && side < q.r + r * 0.5) block = Math.max(block, 1 - smoothstep(side, q.r * 0.5, q.r + r * 0.5));
      }
      // Groups of lamps along the truss light some crowns more than their neighbours.
      const beat = 0.5 + 0.5 * Math.sin((T.s ?? x + z) / 7.5 + (rx * 3 + rz * 5));
      const w = best * (1 - 0.6 * block) * (0.55 + 0.7 * beat) * (1 - 0.5 * smoothstep(edge - r, 8, 30));
      td.set([bx, by, bz, w], o + 28);
      td[o + 23] = 1;
    });
    tTrees.needsUpdate = true;
  };
  light();
  const u = makeUniforms(albedo, form, tTrees, tProtos, grid, grain);
  const lit = treeMaterial(u), depth = casterMaterial(u);
  const rich = level > 1 ? 1.4 : 1;
  u.tL.value.x = 70 * rich; u.tL.value.y = 110 * rich;
  const far = 420 * Math.min(1.2, rich), reach = 120 * rich;

  const object = new THREE.Group(); object.name = 'dense-alt-trees';
  const layer = (t: ReturnType<typeof template>, m: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(t.g, m);
    mesh.name = name; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false;
    mesh.userData.noMerge = true; mesh.userData.noCull = true; mesh.userData.noReflection = true; mesh.userData.reflection = false;
    object.add(mesh);
    return { ...t, mesh, n: 0 };
  };
  const N = list.length;
  const L = [layer(template(8, 9, 3, [-1], MAX_LOBES, 2, N), lit, 'dense-alt-near'), layer(template(4, 3, 1, [-1], 0, 1, N), lit, 'dense-alt-mid'),
    layer(template(1, 1, 1, [-1], 0, 1, N), lit, 'dense-alt-far')];
  // Drawn before the opaque scene, nearest first, so their depth rejects the costlier pixels behind.
  L.forEach((l, i) => { l.mesh.receiveShadow = true; l.mesh.renderOrder = -5 + i; });
  // The lit material stands in here, so prewarming compiles no second program for the depth material.
  const C = layer(template(1, 1, 2, [0, 2], 0, 1, N), lit, 'dense-alt-casters');
  C.mesh.castShadow = C.mesh.receiveShadow = true; C.mesh.customDepthMaterial = depth; C.mesh.userData.shadowCascades = 3; C.mesh.userData.casterOnly = true; C.mesh.frustumCulled = true;
  C.g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  // Only the shadow cascades see this mesh.
  C.mesh.intersectsFrustum = (f) => !!(f as unknown as { shadowCascade?: boolean }).shadowCascade;

  const fr = new THREE.Frustum(), M4 = new THREE.Matrix4(), eye = new THREE.Vector3(), last = new THREE.Vector3(1e9, 0, 0), fwd = new THREE.Vector3(), lastF = new THREE.Vector3();
  const sph = new THREE.Sphere(), order: number[] = [], dist = new Float32Array(N);
  const put = (l: (typeof L)[number], i: number) => { l.ids.array[l.n++] = i; };
  const castAt = new THREE.Vector3(1e9, 0, 0);
  let castOn = false, held: Uint8Array | null = null;
  const gone = new Uint8Array(N);
  const mask = () => { for (let i = 0; i < N; i++) { const [x, y, z] = list[i].pos; gone[i] = 0; for (const h of hides) if (h(x, y, z)) { gone[i] = 1; break; } } };
  const redraw = () => { mask(); last.x = castAt.x = 1e9; update(ctx.camera); };
  if (hides.size) mask();
  const update = (camera: THREE.Camera, _dt = 0) => {
    light();
    camera.updateMatrixWorld();
    eye.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(fwd);
    if (eye.distanceToSquared(last) < 4 && fwd.dot(lastF) > 0.995) return;
    last.copy(eye); lastF.copy(fwd);
    fr.setFromProjectionMatrix(M4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const l of L) l.n = 0;
    order.length = 0;
    const omni = stream?.omni() ?? false;
    const shadows = ctx.env.night < 0.6, recast = shadows !== castOn || eye.distanceToSquared(castAt) > 400;
    if (recast) { C.n = 0; castAt.copy(eye); castOn = shadows; }
    for (let i = 0; i < N; i++) {
      if (gone[i]) continue;
      const x = pos[i * 4], y = pos[i * 4 + 1], z = pos[i * 4 + 2], d = (dist[i] = Math.hypot(x - eye.x, z - eye.z));
      if (held?.[i]) continue;
      if (recast && shadows && d < reach) put(C, i);
      if (d > far) continue;
      // A margin covers the movement allowed before the next refresh.
      sph.center.set(x, y, z); sph.radius = pos[i * 4 + 3] + 6 + d * 0.12;
      if (omni || fr.intersectsSphere(sph)) order.push(i);
    }
    order.sort((a, b) => dist[a] - dist[b]);
    const most = Math.floor((budget.tris * (stream?.scale() ?? 1) * 0.7) / L[0].tris);
    for (const i of order) put(L[dist[i] < u.tL.value.y + 4 && L[0].n < most ? 0 : dist[i] < 200 * rich ? 1 : 2], i);
    for (const l of recast ? [...L, C] : L) {
      l.g.instanceCount = l.n; l.mesh.visible = l.n > 0;
      l.ids.clearUpdateRanges(); l.ids.addUpdateRange(0, Math.max(1, l.n)); l.ids.needsUpdate = true;
    }
  };
  update(ctx.camera);
  redraws.add(redraw);

  const w = window as unknown as Record<string, unknown>;
  const stats = () => ({ tris: L.reduce((n, l) => n + l.n * l.tris, 0), draws: L.filter((l) => l.n > 0).length, texMB: +(bytes / 1048576).toFixed(1) });
  w.__denseTrees = { u, stats, count: N, refresh: () => { last.x = castAt.x = 1e9; update(ctx.camera); }, trees: picks.map((p, i) => ({ ...p.T, proto: p.P.name, width: p.k.W, flood: Array.from(td.subarray(i * TREE_TEXELS * 4 + 28, i * TREE_TEXELS * 4 + 32)) })), banks: () => banks().length };
  return {
    object, update, stats, settle: async () => light(),
    withhold(skip) { held = skip ? Uint8Array.from(picks, (q) => +skip(q.T)) : null; last.x = castAt.x = 1e9; update(ctx.camera, 0); },
    dispose() {
      redraws.delete(redraw);
      object.removeFromParent();
      for (const l of [...L, C]) l.g.dispose();
      for (const r of [lit, depth, tTrees]) r.dispose();
      release();
      delete w.__denseTrees;
    },
  };
};
