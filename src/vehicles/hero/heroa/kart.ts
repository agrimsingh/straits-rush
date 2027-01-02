/**
 * Baked hero karts. The shared kit still supplies the skeleton, motion, glider, foils and race
 * numbers; the baked mesh rides on that skeleton.
 */
import * as THREE from 'three';
import { forgetFailure } from '../../../core/loadGuard';
import { vehiclesSave } from '../../../perf/mem/vehicles/gate';
import { fixed } from '../../../perf/mem/vehicles/fixed';
import { lazyLevels, refetcher, shared, type LazyLods } from '../../../perf/mem/vehicles/lazyLods';
import type { V3 } from '../../core/fit';
import type { BuildOpts, KartInstance, KartModelDef, Lod, VehicleEnv } from '../../core/types';
import { assembleKart, defineKart, type KartSpec } from '../../karts/kit/assemble';
import { Geo, projector } from '../../karts/kit/geo';
import { DATA_BONE } from '../../karts/kit/material';
import { decal } from '../../karts/kit/parts';
import { CORNERS } from '../../karts/kit/wheels';
import { canLoad, decodeLod, decodeTexture, parse, span, topLevel, type HeroFile, type HeroHeader } from './format';
import { heroMaterial } from './material';

/** Must match the kit's fixed bone order. */
const KIT_BONES = ['chassis', 'steer', ...CORNERS.flatMap((c) => ['wheel' + c, 'hub' + c, 'foil' + c, 'fin' + c]), 'wingL', 'wingR', 'strutL', 'strutR', 'seatFill'];

interface Loaded { h: HeroHeader; lods: THREE.BufferGeometry[]; near: () => THREE.Material; far: () => THREE.Material; spec: KartSpec; shadow: THREE.Texture | null; lazy?: LazyLods<THREE.BufferGeometry> }
const cache = new Map<string, Promise<Loaded>>();

/** Meshes and carrier of one model, whatever texture size it was loaded with. */
interface Body { lazy: LazyLods<THREE.BufferGeometry>; spec: Promise<KartSpec> }
const bodies = new Map<string, Body>();
const decoder = (map: number[]) => (f: HeroFile, i: number) => decodeLod(f, f.header.lods[i], (j) => map[j]);
async function body(env: VehicleEnv, path: string, f: HeroFile, base: KartSpec, map: number[], top: number): Promise<Body> {
  const key = path.split('#')[0], dec = decoder(map);
  const b = shared(bodies, key, () => {
    const lazy = lazyLevels(f.header.lods.length, refetcher(env.assets, path, (buf) => parse(buf)), dec);
    const want = top >= 0 && f.header.lods[top] ? top : -1;
    const spec = Promise.all([dec(f, 0), dec(f, 1), dec(f, 2), want > 2 ? dec(f, want) : null]).then(([g, g1, g2, gt]) => {
      if (want === 0) lazy.put(0, g);
      if (gt) lazy.put(want, gt);
      lazy.put(1, g1); lazy.put(2, g2);
      return carrier(f.header, base, g);
    });
    return { lazy, spec };
  });
  await b.spec.catch((e) => { bodies.delete(key); throw e; });
  return b;
}

/** Body triangles near a point, for draping decals. */
function patchNear(g: THREE.BufferGeometry, at: V3, r: number): Geo {
  const P = g.attributes.position.array, N = g.attributes.normal.array, I = g.index!.array, out = new Geo();
  for (let i = 0; i < I.length; i += 3) {
    const a = I[i] * 3;
    if (Math.hypot(P[a] - at[0], P[a + 1] - at[1], P[a + 2] - at[2]) > r) continue;
    const v = [0, 1, 2].map((k) => { const j = I[i + k] * 3; return out.vertex([P[j], P[j + 1], P[j + 2]], [N[j], N[j + 1], N[j + 2]]); });
    out.tri(v[0], v[1], v[2]);
  }
  return out;
}

function carrier(h: HeroHeader, base: KartSpec, g: THREE.BufferGeometry): KartSpec {
  const targets = (h.decals ?? []).map((d) => {
    if (!d.flat) return { d, pr: projector(patchNear(g, d.at, d.size)) };
    const q = new Geo(), [x, y, z] = d.at, s = d.size;
    [[-s, -s], [s, -s], [s, s], [-s, s]].forEach(([u, v]) => q.vertex([x + u, y + v, z], d.n));
    return { d, pr: projector(q.quad(0, 1, 2, 3)) };
  });
  return {
    id: `heroa-${h.id}`, wheels: { style: 'classic', ...h.wheels }, anchors: h.anchors, motion: base.motion,
    seat: false, steering: false, suspension: false, undertray: false, liftPoints: false, headlamps: false, tailbar: false, exhausts: false,
    // Without a kit pod the stowed strut has to hide inside the bodywork.
    glider: { ...(base.glider || {}), mount: [h.gliderMount[0], h.gliderMount[1] - 0.12, h.gliderMount[2]], pod: false, fairing: false, podLength: 0.05 }, foils: base.foils, ao: false, grime: 0,
    body(b) {
      // The baked mesh has its own wheels.
      const add = b.add.bind(b);
      b.add = (m, geo, o) => (/^(wheel|hub)/.test(o?.bone ?? '') || o?.tag === 'wheels' ? b : add(m, geo, o));
      for (const { d, pr } of targets) decal(b, d.kind, pr, d.at, d.n, d.size);
    },
  };
}

/** Texture size for an instance; 0 keeps the stored size. Two 512 px maps cost rivals under 3 MB per model. */
export function textureSize(env: VehicleEnv, o: BuildOpts): number {
  const high = (env.quality?.level ?? 0) >= 2;
  if (o.rival || o.hero === false || o.minLod > 0) return high ? 1024 : 512;
  return env.studio || topLevel(env, o) === 3 ? 0 : 1024;
}

function load(env: VehicleEnv, path: string, base: KartSpec, size: number, top = -1): Promise<Loaded> {
  const key = `${path}#${size}`;
  let p = cache.get(key);
  if (!p) cache.set(key, (p = (async () => {
    const f = parse(await env.assets.binary(path)), h = f.header;
    const map = h.bones.map((b) => { const i = KIT_BONES.indexOf(b); if (i < 0) throw new Error(`unknown kart bone ${b}`); return i + DATA_BONE + 1; });
    let own: Body | undefined;
    const [lods, maps, shadow] = await Promise.all([
      vehiclesSave() && !env.studio ? body(env, path, f, base, map, top).then((b) => ((own = b), b.lazy.lods)) : Promise.all(h.lods.map((l) => decodeLod(f, l, (j) => map[j]))),
      Promise.all(h.tex.map((s, i) => size && size * 2 < h.res ? decodeTexture(span(f, s).slice(), i === 0, 'image/webp', 0, env.renderer, size) : decodeTexture(span(f, s).slice(), i === 0, 'image/webp', size && size < h.res ? h.res : 0, env.renderer))),
      h.shadow ? decodeTexture(Uint8Array.from(atob(h.shadow), (c) => c.charCodeAt(0)), false, 'image/png') : null,
    ]);
    env.assets.release(path);
    for (const t of maps) fixed(t, 'hero kart');
    let near: THREE.Material | undefined, far: THREE.Material | undefined;
    if (own) { const spec = await own.spec; return { lazy: own.lazy, h, lods, near: () => (near ??= heroMaterial(maps, true, env.materials)), far: () => (far ??= heroMaterial(maps, false, env.materials)), spec, shadow }; }
    return { h, lods, near: () => (near ??= heroMaterial(maps, true, env.materials)), far: () => (far ??= heroMaterial(maps, false, env.materials)), spec: carrier(h, base, lods[0]), shadow };
  })()));
  return forgetFailure(cache, key, p);
}

export interface HeroKartOpts { asset: string }

/** Register a baked kart. `base` is the kit kart used when the asset or a browser is unavailable. */
export function heroKart(base: KartSpec, o: HeroKartOpts): KartModelDef {
  const fallback = defineKart(base);
  const build = async (env: VehicleEnv, opts: BuildOpts, sample: boolean): Promise<KartInstance> => {
    const kitKart = () => (sample ? fallback.sample!(env, opts) : assembleKart(base, env, opts));
    if (!canLoad(env)) return kitKart();
    let L: Loaded;
    try {
      L = await load(env, o.asset, base, textureSize(env, opts), opts.minLod ? -1 : opts.rival || opts.hero === false ? 4 : topLevel(env, opts));
      if (L.lazy && !opts.minLod) await L.lazy.need((opts.rival || opts.hero === false) && L.h.lods[4] ? 4 : topLevel(env, opts));
    } catch (e) {
      console.warn(`hero kart ${base.id}: ${(e as Error).message}; using kit model`);
      return kitKart();
    }
    const k = await assembleKart(L.spec, env, { ...opts, hero: false });
    const kit = k.object.children.find((c) => (c as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh;
    // Any kart the camera does not follow uses the lighter mesh and shading.
    const rival = !!opts.rival || opts.hero === false || opts.minLod > 0;
    const top = rival && (L.lazy ? L.h.lods[4] : L.lods[4]) ? 4 : topLevel(env, opts);
    const mk = (g: THREE.BufferGeometry, m: THREE.Material) => {
      const s = new THREE.SkinnedMesh(g, m);
      s.bindMode = THREE.DetachedBindMode;
      s.bind(kit.skeleton, new THREE.Matrix4());
      s.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.6);
      k.object.add(s);
      return s;
    };
    const mesh = mk(L.lods[opts.minLod || top], rival ? L.far() : L.near());
    mesh.name = `hero-${base.id}`;
    mesh.userData.shadowCascades = 2;
    if (L.shadow) k.object.userData.contact = { map: L.shadow, half: L.h.shadowHalf, wheels: [L.h.wheels.rearTrack ?? L.h.wheels.track ?? 0.62, 0.625] };
    // Beyond LOD 0 the kit carrier only draws while the glider or foils are out.
    let level = 0, hold = 0, live: THREE.Object3D = kit;
    const showKit = () => { live.visible = level === 0 || hold > 0; };
    const update: NonNullable<KartInstance['update']> = (dt, s) => {
      k.update?.(dt, s);
      hold = s.glide > 0 || s.water > 0.05 ? 1 : Math.max(0, hold - dt);
      showKit();
    };
    const setLod = (l: Lod) => {
      k.setLod(l);
      live = k.object.children.find((c) => c !== mesh && (c as THREE.Mesh).isMesh && c.visible) ?? kit;
      const lv = level = Math.max(l, opts.minLod);
      mesh.geometry = L.lods[lv || top];
      mesh.material = lv === 0 && !rival ? L.near() : L.far();
      mesh.receiveShadow = lv < 2;
      mesh.castShadow = lv < 2;
      showKit();
    };
    setLod(opts.minLod);
    if (sample) mesh.userData.prewarmMaterials = rival ? [L.far()] : [L.near(), L.far()];
    return { ...k, setLod, update };
  };
  return { id: base.id, build: (env, opts) => build(env, opts, false), sample: (env, opts) => build(env, opts, true) };
}
