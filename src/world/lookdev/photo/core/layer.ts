// One layer built on one stretch.
import * as THREE from 'three';
import { shadeMaterial } from '../../../../render/lighting/photo/shade/material';
import type { FrameInfo, RaceSession, WorldContext } from '../../../../core/world-types';
import type { Track } from '../../../../sim/track';
import type { CrowdsService } from '../../../crowds/api';
import { textures } from '../pack/runtime';
import { photo, type Hidden, type HideFilter, type LayerId, type Manifest, type MaterialOpts, type PhotoBuilt, type PhotoContext, type PhotoLayerDef, type PhotoLight, type PhotoSource, type Stretch, type V3 } from './api';
import { regionOf, type CrowdSwap, type Hiding, type Region } from './hide';
import { addCustom, addSkin, keepAnchor, moveFigure } from './material';
import type { Route } from './route';

export interface Host { ctx: WorldContext; race: RaceSession; track: Track; route: Route; stretch: Stretch; source: PhotoSource; hiding: Hiding; crowd: CrowdSwap; root: THREE.Group; placed?: { p: V3; yaw: number; energy: number }[] }

export interface Live {
  layer: LayerId; name: string; manifest: Manifest; c: PhotoContext;
  light: PhotoLight | null;
  stats: { hidden: number; crowd: number; buildMs: number; custom: boolean };
  readonly on: boolean;
  setEnabled(on: boolean): void;
  update(f: FrameInfo): void;
  dispose(): void;
}

async function decode(bytes: ArrayBuffer, o: { data?: boolean; repeat?: boolean }, anisotropy: number): Promise<THREE.Texture> {
  const bmp = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bmp);
  t.flipY = false; t.colorSpace = o.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = anisotropy;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}
const free = (t: THREE.Texture) => { t.dispose(); (t.image as ImageBitmap | undefined)?.close?.(); };

/** 0..1 coverage at s. */
function fadeAt(s: number, s0: number, s1: number, a: number, b: number) {
  const t = Math.min(1, Math.max(0, Math.min(a > 0 ? (s - s0) / a : 1, b > 0 ? (s1 - s) / b : 1)));
  return t * t * (3 - 2 * t);
}

export async function buildLayer(H: Host, m: Manifest, def: PhotoLayerDef, light: PhotoLight | null): Promise<Live> {
  const t0 = performance.now(), { ctx, route: R, stretch, source } = H, layer = m.layer;
  const undo: (() => void)[] = [];
  const group = new THREE.Group(); group.name = `photo-${layer}-${m.name}`;
  if (layer === 'crowd') group.userData.perfLayer = 'crowds';
  const aniso = Math.min(16, ctx.renderer.capabilities.getMaxAnisotropy());
  const stats = { hidden: 0, crowd: 0, buildMs: 0, custom: true };
  let on = true, gone = false;

  const bytes = (f: string) => source.bytes(stretch.id, layer, m.name, f);
  const url = (f: string) => source.url(stretch.id, layer, m.name, f);
  const texs = new Map<string, Promise<THREE.Texture>>();
  const texture: PhotoContext['texture'] = (f, o = {}) => {
    const k = `${f}|${!!o.data}|${!!o.repeat}|${!!o.raw}`;
    let p = texs.get(k);
    if (!p) {
      p = (async () => {
        const at = url(f), packed = o.raw ? null : textures(ctx);
        let t = packed && at.includes('.pack.bin/') ? await packed.open(at, o) : null;
        if (!t) { const b = await bytes(f); t = (await packed?.load(f, b, o)) ?? (await decode(b, o, aniso)); }
        t.name = f; t.userData.file = f;
        return t;
      })();
      texs.set(k, p); p.then((t) => (gone ? free(t) : undo.push(() => free(t))), () => {});
    }
    return p;
  };

  // Fade over the stretch, widened to whatever the content covers.
  const [fa, fb] = typeof m.fade === 'number' ? [m.fade, m.fade] : m.fade ?? [10, 10];
  let s0 = stretch.s0, s1 = stretch.s1;
  const grow = (a: number, b = a) => { s0 = Math.min(s0, a); s1 = Math.max(s1, b); };
  const growAt = (p: V3) => { const l = R.locate(p[0], p[2]); if (l) grow(l.s - 1, l.s + 1); };
  for (const s of m.surfaces ?? []) { if (s.kind === 'strip' || s.kind === 'wall') grow(s.s[0], s.s[1]); else if (s.kind === 'quad') growAt(s.quad[0]); }
  for (const set of m.instances ?? []) for (const it of set.items ?? []) growAt(it.p);

  // Hiding follows the layer's on/off state.
  const holds: { make: () => Hidden; now: Hidden | null }[] = [];
  const clear = (l: LayerId, f?: HideFilter): Hidden => {
    const r: Region = regionOf(R, l, f);
    const make = (): Hidden => {
      for (const other of photo.hiders[l] ?? []) {
        const got = other(c, { s: r.s, discs: r.discs, polygon: r.polygon, ids: r.ids, parts: r.parts, test: r.test, ...f });
        if (!got) continue;
        if (!got.partial) return got;
        const rest = H.hiding.hide(l, r, true);
        return { get count() { return got.count + rest.count; }, restore() { rest.restore(); got.restore(); } };
      }
      return H.hiding.hide(l, r);
    };
    const h = { make, now: on ? make() : null as Hidden | null }; holds.push(h);
    return { get count() { return h.now?.count ?? 0; }, restore() { h.now?.restore(); h.now = null; const i = holds.indexOf(h); if (i >= 0) holds.splice(i, 1); } };
  };

  const material: PhotoContext['material'] = async (o) => {
    const full: MaterialOpts = { light, baked: m.baked, ...o, layer: o.layer ?? layer, encoding: o.encoding ?? m.encoding ?? 'albedo' };
    // Maps made by builders get anisotropic filtering too.
    for (const t of [full.map, full.normalMap, full.roughnessMap, full.alphaMap]) if (t && t.anisotropy <= 1 && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter) t.anisotropy = aniso;
    const { body, custom } = full;
    let skin = body, own = custom;
    if (skin && own?.vertex) { skin = moveFigure(skin, own); own = { ...own, vertex: undefined, vertexPars: undefined }; }
    const mat = await shadeMaterial({ ...full, body: undefined, custom: undefined, detail: null }, c);
    if (skin) addSkin(mat, skin);
    if (own) addCustom(mat, own);
    keepAnchor(mat);
    return mat;
  };

  let people = 0, spots: V3[] = [], unshow: (() => void) | null = null;
  const mid = new THREE.Vector3(...R.point((stretch.s0 + stretch.s1) / 2));
  const reshow = () => {
    unshow?.(); unshow = null; stats.crowd = people;
    if (!on || people <= 0) return;
    const k = spots.length ? people / spots.length : 0;
    unshow = H.crowd.show({ count: people, pts: Float32Array.from(spots.flat()), each: new Float32Array(spots.length).fill(k), at: mid });
  };

  const c: PhotoContext = {
    ctx, race: H.race, track: H.track, stretch, manifest: m, light,
    url, bytes, texture, material,
    json: async (f) => JSON.parse(new TextDecoder().decode(await bytes(f))),
    hide: clear,
    point: (s, d = 0, h = 0) => R.point(s, d, h),
    locate: (x, z) => R.locate(x, z),
    edge: (s, side) => R.edge(s, side),
    fade: (s) => fadeAt(s, s0, s1, fa, fb),
    standard: async () => { throw new Error('standard drawing is not shipped; draw in the builder'); },
    crowd(n, at) { people = Math.max(0, n); if (at) spots = at; reshow(); },
    spectators() {
      return (ctx.services.get<CrowdsService>('crowds')?.everyone?.() ?? []).filter((q) => { const l = R.locate(q.x, q.z); return !!l && l.s >= stretch.s0 && l.s <= stretch.s1 && Math.abs(l.lateral) - l.edge < 40; })
        .map((q) => ({ p: [q.x, q.y, q.z] as V3, yaw: q.heading, energy: q.energy })).concat(H.placed ?? []);
    },
    onDispose: (f) => { undo.push(f); },
  };

  let built: PhotoBuilt | null = null;
  const dispose = () => {
    if (gone) return; gone = true;
    group.removeFromParent();
    try { built?.dispose(); } catch (e) { console.warn('[lookdev-photo]', e); }
    for (const h of holds.splice(0)) h.now?.restore();
    unshow?.(); unshow = null;
    for (const u of undo.splice(0).reverse()) u();
  };
  try {
    built = await def.build(c);
    if (built.object) group.add(built.object);
    if (Array.isArray(m.hide)) for (const f of m.hide) c.hide(f.layer ?? layer, f);
    H.root.add(group);
  } catch (e) { dispose(); throw e; }
  stats.buildMs = Math.round(performance.now() - t0);
  Object.defineProperty(stats, 'hidden', { enumerable: true, get: () => holds.reduce((a, h) => a + (h.now?.count ?? 0), 0) });

  return {
    layer, name: m.name, manifest: m, c, light: layer === 'light' ? built.light ?? null : null, stats,
    get on() { return on; },
    setEnabled(v) {
      if (v === on || gone) return;
      on = v; group.visible = v;
      for (const h of holds) { if (v) h.now ??= h.make(); else { h.now?.restore(); h.now = null; } }
      reshow(); built?.setEnabled?.(v);
    },
    update(f) { if (on) built?.update?.(f); },
    dispose,
  };
}
