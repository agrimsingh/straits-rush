// Hero garden trees on the east garden path of supertree-loop: a few large modelled trees, each lit by its own uplights
// and by the garden lamps around it. The light is traced through each crown once and kept in the vertices.
import * as THREE from 'three';
import { AssetPack, assetIO } from '../../../../core/assets-io';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { SR_GLSL, bindSharedUniforms, fogGlsl, type RenderSystem } from '../../../../render/lighting/shared';
import { Mesh3, add, len, mix, mul, norm, sub, type V } from '../../../../tracks/supertree-loop/mesh';
import { denseHolds } from '../../../vegetation/dense/gate';
import { breathe, brokenShader, uploadPaced } from '../../../vegetation/dense/stream';
import { hideStands, hideStandTrees } from '../../../vegetation/dense/stands/state';
import { hideDenseTrees } from '../../../vegetation/dense/trees';
import type { Img, MipKind } from '../../../vegetation/runtime/mips';
import type { SpanApi } from '../garden-a/span';
import type { Lamp, Look } from './bake';
import { grow, random, type AtlasInfo } from './grow';
import { SITES, type Site } from './sites';
import { pool, type Packed, type Pool } from './work';

export const PACK = 'vegetation/gtrees-c.pack.bin';

export const TUNE = {
  /** Levels in the exposed units of garden-a, where a lit pool on the path is 0.4. */
  gain: 1.0, amb: 0.13, sat: 0.95, roll: 0.3, bark: 1.25,
  level: 1.9, wood: 2.4, spill: 0.25, vary: 0.6, gamma: 1.1, bounce: 0.12, rest: 0.08,
  absorb: 0.5, sky: 0.6, wrap: 0.7, through: 0.4,
  fill: 0.65, open: 1, scale: 0.75, size: 1, trim: 0.2,
  near: 70, far: 240, off: 0.18, inward: 0.45, cone: 0.55, second: 0.5, other: 0.45, dim: 0.35, clear: 0.3,
  back: 28, wash: 1.2, barkRoll: 2.3, palm: 0.75,
};
export type Tune = typeof TUNE;

const VERT = /* glsl */ `${SR_GLSL}
attribute vec3 aLit; attribute vec2 aAmb; attribute vec3 aDir; attribute vec3 aFace; varying float vEdge;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vLit; varying vec2 vAmb; varying vec3 vDir;
void main() {
  vec3 p = position;
  if (aAmb.y < 0.5) {
    float ph = dot(p, vec3(0.7, 0.4, 0.9));
    p += vec3(sin(srTime * 1.3 + ph), 0.5 * sin(srTime * 1.9 + ph * 1.7), cos(srTime * 1.1 + ph)) * 0.025;
  }
  vEdge = aAmb.y < 0.5 ? smoothstep(0.08, 0.35, abs(dot(aFace, normalize(cameraPosition - p)))) : 1.0;
  vW = p; vN = normal; vUv = uv; vLit = aLit; vAmb = aAmb; vDir = aDir;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D tLeaf, tLeafS, tBark, tBarkS;
uniform vec4 gtK; uniform vec4 gtT; uniform vec3 gtSky; uniform float gtBark; uniform float gtRoll;
varying vec3 vW; varying vec3 vN; varying vec2 vUv; varying vec3 vLit; varying vec2 vAmb; varying vec3 vDir; varying float vEdge;
const vec3 LW = vec3(0.2126, 0.7152, 0.0722);
void main() {
  vec3 N = normalize(vN), L = normalize(vDir + vec3(0.0, 1e-4, 0.0));
  vec3 col;
  if (vAmb.y < 0.5) {
    vec4 a = texture2D(tLeaf, vUv, -0.5);
    if (a.a * mix(0.55, 1.0, vEdge) < 0.5) discard;
    vec4 s = texture2D(tLeafS, vUv, -0.5);
    vec2 n = s.xy * 2.0 - 1.0;
    // Relief inside each spray: leaves turned toward the lamp catch more of it.
    vec3 T = normalize(cross(N, vec3(0.31, 0.9, 0.27))), B = cross(N, T);
    vec3 M = normalize(N + (T * n.x + B * n.y) * 0.9);
    float relief = clamp(1.0 + 1.8 * (dot(M, L) - dot(N, L)), 0.35, 1.9);
    float l = dot(a.rgb, LW);
    vec3 alb = max(mix(vec3(l), a.rgb, gtK.z), 0.0);
    // Light that has crossed leaves comes out yellower.
    vec3 thru = alb * mix(vec3(1.0), vec3(1.12, 1.05, 0.75), s.a);
    // Roll the light off before the leaf detail goes on, so lit sprays keep their contrast.
    vec3 E = vLit * gtK.x;
    E /= 1.0 + dot(E, LW) * 0.08 / gtK.w;
    vec3 c = thru * E * relief * mix(0.3, 1.45, s.b);
    col = c + alb * gtSky * (gtK.y * vAmb.x * mix(0.6, 1.2, s.b) * (1.0 + 0.3 * n.y));
  } else {
    float k = vAmb.y - 1.0;
    vec2 f = fract(vUv), uv = vec2(f.x, (f.y * 0.996 + 0.002 + (1.0 - k)) * 0.5);
    vec2 dx = dFdx(vUv) * vec2(1.0, 0.5), dy = dFdy(vUv) * vec2(1.0, 0.5);
    vec3 a = textureGrad(tBark, uv, dx, dy).rgb;
    vec4 s = textureGrad(tBarkS, uv, dx, dy);
    vec2 n = s.xy * 2.0 - 1.0;
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.001), N) + 1e-4), B = cross(N, T);
    vec3 M = normalize(N + (T * n.x + B * n.y) * 1.2);
    float relief = clamp(1.0 + 2.2 * (dot(M, L) - dot(N, L)), 0.3, 2.0);
    vec3 c = a * vLit * gtK.x * gtBark * relief * s.b;
    c /= 1.0 + dot(c, LW) / (gtK.w * gtRoll);
    col = c + a * gtSky * (gtK.y * vAmb.x * s.b);
  }
  gl_FragColor = vec4(srApplyFog(clamp(col, 0.0, 20.0) * gtT.x, vW), 1.0);
}`;

function texture(mips: Img[], srgb: boolean, wrap: boolean) {
  const img = mips[0];
  const t = new THREE.DataTexture(img.data, img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  (t as { mipmaps: unknown }).mipmaps = mips.map((m) => ({ data: m.data, width: m.w, height: m.h }));
  t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4;
  t.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

function buffer(G: Packed) {
  const g = new THREE.BufferGeometry();
  const set = (n: string, a: Float32Array, k: number) => g.setAttribute(n, new THREE.BufferAttribute(a, k));
  set('position', G.pos, 3); set('normal', G.nrm, 3); set('uv', G.uv, 2);
  set('aLit', G.lit, 3); set('aAmb', G.amb, 2); set('aFace', G.face, 3); set('aDir', G.dir, 3);
  g.setIndex(new THREE.BufferAttribute(G.idx, 1)); g.computeBoundingSphere();
  return g;
}

interface Assets { atlas: AtlasInfo; tex: THREE.DataTexture[] }
let shared: Promise<Assets> | null = null;
function load(work: Pool): Promise<Assets> {
  return (shared ??= (async () => {
    const pack = await AssetPack.fromBuffer(await assetIO.read(PACK), PACK);
    const img = async (n: string, kind: MipKind, tile = 0) => work.run({ type: 'mips', buf: await pack.read(n), kind, tile });
    const [atlas, a, b, c, d] = await Promise.all([pack.json<AtlasInfo>('atlas.json'), img('leaves.webp', 'coverage', 512), img('leaves-s.webp', 'plain', 256), img('bark.webp', 'opaque'), img('bark-s.webp', 'plain')]);
    return { atlas, tex: [texture(a, true, false), texture(b, false, false), texture(c, true, true), texture(d, false, true)] };
  })().catch((e) => { shared = null; throw e; }));
}

const WARM: V = [1.14, 1.0, 0.7], AMBER: V = [1.3, 0.96, 0.62], LAMP = mix(WARM, AMBER, 0.4);

export interface Placed { site: Site; p: V; s: number }
interface Heroes { dispose(): void; stats: Record<string, number>; placed: Placed[] }

export async function buildHeroes(api: SpanApi, o: Partial<Tune> = {}, sites: Site[] = SITES): Promise<Heroes> {
  const holds = denseHolds(api.ctx.params), work = pool(!holds);
  try { return await build(api, { ...TUNE, ...o }, sites, work, holds); } finally { work.stop(); }
}

async function build(api: SpanApi, K: Tune, sites: Site[], work: Pool, holds: boolean): Promise<Heroes> {
  const ctx = api.ctx, t0 = performance.now();
  const { atlas, tex } = await load(work);
  if (!holds) for (const t of tex) await uploadPaced(ctx.renderer, t);
  const placed: Placed[] = sites.map((site) => { const p: V = [site.x, site.y, site.z]; return { site, p, s: api.locate(p).s }; });
  const mat = new THREE.ShaderMaterial({ uniforms: bindSharedUniforms({
    tLeaf: { value: tex[0] }, tLeafS: { value: tex[1] }, tBark: { value: tex[2] }, tBarkS: { value: tex[3] },
    gtK: { value: new THREE.Vector4(K.gain, K.amb, K.sat, K.roll) }, gtT: api.uniforms.gaT, gtSky: { value: new THREE.Vector3(0.85, 1.0, 1.05) }, gtBark: { value: K.bark }, gtRoll: { value: K.barkRoll },
  }), vertexShader: VERT, fragmentShader: fogGlsl() + FRAG, side: THREE.DoubleSide });
  mat.name = 'gtrees-c';
  const root = new THREE.Group(); root.name = 'gtrees-c';
  const fit = new Mesh3();
  const items: { c: THREE.Vector3; r: number; lods: THREE.Mesh[]; tris: number[] }[] = [];
  const branches = api.t.data.paths.filter((q) => q.index > 0);
  const jobs: { p: V; h: number; r: number; done: Promise<Packed[]> }[] = [];

  for (const [i, P] of placed.entries()) {
    const { site, p } = P, r = (site.w / 2) * K.size, h = site.h * K.size;
    const c = api.at(P.s, 0), toward = norm([c[0] - p[0], 0, c[2] - p[2]]);
    const back = api.at(P.s - K.back, 0), seen = norm([back[0] - p[0], 0, back[2] - p[2]]);
    // Clearance over the racing surface, sampled on a coarse grid.
    const grid = new Map<number, number>();
    const floor = (x: number, z: number) => {
      const gx = Math.round(x / 2), gz = Math.round(z / 2), key = gx * 1000 + gz;
      let f = grid.get(key);
      if (f === undefined) {
        const w: V = [p[0] + gx * 2, p[1], p[2] + gz * 2], l = api.locate(w);
        f = l.outside < 1.5 ? 5.6 + (l.y - p[1]) : -1;
        for (const q of branches) { const b = api.t.locateOn(q.index, w[0], w[1], w[2]); if (b.outside < 2 && b.y - p[1] < h) f = Math.max(f, b.y - p[1] + 5.6); }
        grid.set(key, f);
      }
      return f;
    };
    const g = grow({ form: site.form, h, r, seed: 101 + (site.seed ?? i) * 17, toward, floor, atlas, fill: K.fill, open: K.open, scale: K.scale, trim: site.trim ?? K.trim, uneven: site.uneven });
    if (!g.cards.length) continue;
    const R = random(7 + (site.seed ?? i));
    const lamps: Lamp[] = [];
    const power = (site.light ?? 1) * (0.9 + 0.2 * R());
    // One main uplight near the foot on the side drivers see climbs a limb into its lobe of the crown.
    // A weaker one picks out a second lobe; the rest of the crown stays dim.
    const side: V = [-seen[2], 0, seen[0]];
    const score = (t: V) => (t[0] * seen[0] + t[2] * seen[2]) / (Math.hypot(t[0], t[2]) + 1) + (Math.hypot(t[0], t[2]) < r * 0.3 ? -0.5 : 0);
    const order = g.lobes.map((_, k) => k).sort((a, b) => score(g.lobes[b]) - score(g.lobes[a]));
    const stand = (dir: V, d: number): V => {
      for (let k = d; k > 1; k -= 0.5) { const q = mul(dir, k); if (api.locate([p[0] + q[0], p[1], p[2] + q[2]]).outside > 0.8) return [q[0], 0.3, q[2]]; }
      return [dir[0], 0.3, dir[2]];
    };
    const across = (t: V) => t[0] * side[0] + t[2] * side[2];
    const pick = [order[0], order.find((k) => across(g.lobes[k]) * across(g.lobes[order[0]]) < 0) ?? order[1]];
    const other = K.other * (site.other ?? 1);
    const lobes = g.lobes.map((_, k) => (k === pick[0] ? 1 : k === pick[1] ? Math.max(other, (K.second + 0.2) * (0.5 + 0.5 * (site.other ?? 1))) : other));
    pick.forEach((k, j) => {
      const t = g.lobes[k], o = norm([t[0], 0, t[2]]), at = stand(norm(add(o, seen, 0.8)), Math.max(g.girth + 1.2, r * K.off));
      const to = mix(t, g.mid, K.inward);
      const aim = norm(sub(to, at));
      lamps.push({ p: at, aim, cone: K.cone, power: j ? K.second : 1, ref: len(sub(to, at)) * 0.9, range: h * 1.8, c: LAMP, bark: 0.8, leaf: 1 });
      if (site.light !== 0) stake(fit, add(p, [at[0], 0, at[2]]), aim);
    });
    const lean = R() < 0.5 ? 0.4 : -0.4;
    // A wide wash from the side drivers see runs up the trunk into the limbs.
    const tw = stand(norm(add(seen, side, lean)), g.girth + 1.8);
    lamps.push({ p: tw, aim: norm(sub([0, h * 0.28, 0], tw)), cone: 0.9, power: K.wash, ref: 4, range: h * 1.2, c: AMBER, bark: 1.4, leaf: 0.15, wash: true });
    // Spill from the garden's own lamps nearby.
    for (const f of api.fixes) {
      if (f.kind !== 0) continue;
      const q = sub(f.p, p);
      if (Math.hypot(q[0], q[2]) > r + 8) continue;
      const inside = Math.hypot(q[0], q[2]) < r * 0.6;
      lamps.push({ p: q, aim: norm(sub(f.at, f.p)), cone: inside ? 2.0 : 1.2, power: K.spill * (inside ? 1.4 : 1), ref: 5, range: 16, c: f.c, bark: 0.8, leaf: 1 });
    }
    const lit = site.light === 0 ? K.dim : power;
    const look: Look = { absorb: K.absorb, sky: K.sky, wrap: K.wrap, through: K.through, level: K.level * lit, wood: K.wood * lit, vary: K.vary, gamma: K.gamma, bounce: K.bounce, lobes, rest: K.rest };
    const done = work.run({ type: 'bake', g, lamps, look, atlas, at: p });
    done.catch(() => {});
    jobs.push({ p, h, r, done });
    if (!holds) await breathe(6);
  }
  for (const { p, h, r, done } of jobs) {
    const [A, B] = await done;
    const lods = [A, B].map((G) => {
      const m = new THREE.Mesh(buffer(G), mat);
      m.matrixAutoUpdate = false; m.userData.noReflection = true; m.visible = false; m.name = 'gtrees-c-tree';
      root.add(m); return m;
    });
    items.push({ c: new THREE.Vector3(p[0], p[1] + h * 0.6, p[2]), r: Math.max(r, h * 0.6), lods, tris: [A.idx.length / 3, B.idx.length / 3] });
  }

  const fittings = api.root.getObjectByName('garden-a-fittings') as THREE.Mesh | undefined;
  const stakes = fittings && fit.idx.length ? fit.build(fittings.material as THREE.Material, false) : null;
  if (stakes) { stakes.receiveShadow = false; stakes.userData.noReflection = true; root.add(stakes); }

  const stats = { trees: items.length, tris: 0, draws: 0, total: items.reduce((n, i) => n + i.tris[0], 0), ms: Math.round(performance.now() - t0) };
  const fr = new THREE.Frustum(), M = new THREE.Matrix4(), sph = new THREE.Sphere();
  const select = (cam: THREE.Camera) => {
    cam.updateMatrixWorld();
    fr.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    stats.tris = stats.draws = 0;
    for (const it of items) {
      const d = it.c.distanceTo(cam.position);
      sph.center.copy(it.c); sph.radius = it.r * 1.3;
      const on = d < K.far && fr.intersectsSphere(sph), l = d < K.near ? 0 : 1;
      it.lods[0].visible = on && l === 0; it.lods[1].visible = on && l === 1;
      if (on) { stats.tris += it.tris[l]; stats.draws++; }
    }
  };

  const warm = ctx.services.get<{ prewarm(o: THREE.Object3D, opts: { timeoutMs: number; shadows: boolean }): Promise<unknown> }>('perfPrewarm');
  if (items[0]) {
    items[0].lods[0].visible = true;
    try { await (warm ? warm.prewarm(root, { timeoutMs: 8000, shadows: false }) : ctx.renderer.compileAsync(root, ctx.camera, ctx.scene)); } catch (e) { console.warn('[gtrees-c] prewarm failed', e); }
  }
  const free = () => { for (const it of items) for (const m of it.lods) m.geometry.dispose(); stakes?.geometry.dispose(); mat.dispose(); };
  if (brokenShader(ctx.renderer, [mat])) { free(); throw new Error('shader failed to link'); }
  // Make way: the replaced tree and any kit tree crowding its crown.
  const crowds = (x: number, y: number, z: number) => placed.some((P) => Math.abs(P.p[1] - y) < 6 && Math.hypot(P.p[0] - x, P.p[2] - z) < Math.max(1, P.site.w * K.clear));
  const undo = hideDenseTrees(crowds), undoStands = hideStandTrees(crowds);
  // Authored palms whose crowns would grow through a hero crown, and planting at its foot.
  const unhide = hideStands((x, y, z, h, w, tall) => placed.some((P) => {
    if (Math.abs(P.p[1] - y) > 6) return false;
    const d = Math.hypot(P.p[0] - x, P.p[2] - z), r = (P.site.w / 2) * K.size;
    if (tall && h > 5) return d < (r + w / 2) * K.palm;
    return d < (h > 2 ? 2.6 : 1.3);
  }));
  api.root.add(root);
  select(ctx.camera);
  const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline;
  const rs: RenderSystem = { name: 'gtrees-c', init() {}, update() {}, preRender(c) { select(c.camera); } };
  pipe?.systems.push(rs);
  return {
    stats, placed,
    dispose() {
      if (pipe) { const i = pipe.systems.indexOf(rs); if (i >= 0) pipe.systems.splice(i, 1); }
      undo(); undoStands(); unhide();
      root.removeFromParent();
      free();
    },
  };
}

/** A small dark ground spot aimed up into the crown. */
function stake(g: Mesh3, o: V, aim: V) {
  g.use(0, [0.03, 0.03, 0.03], 0).tube([[o[0], o[1] - 0.3, o[2]], [o[0], o[1] + 0.2, o[2]]], 0.025, 4);
  const a: V = [o[0], o[1] + 0.2, o[2]], b = add(a, aim, 0.22);
  g.tube([a, b], (i) => (i ? 0.09 : 0.06), 6);
  g.use(0, [1, 0.8, 0.5], 3).tube([b, add(b, aim, 0.01)], (i) => (i ? 0.005 : 0.075), 6);
}
