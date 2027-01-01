/**
 * Roadside hedges and flower beds of pre-composed clumps on the daytime street routes. The dense host draws
 * them and hides the stock understory they replace. The beds are laid around the spectators and leave them be.
 */
import * as THREE from 'three';
import { AssetPack, assetIO, isNotFound } from '../../../../core/assets-io';
import type { RaceSession, WorldContext } from '../../../../core/world-types';
import { colorArray, prepare, uploadLayers } from '../../gpumem';
import { leanMemory } from '../../gpumem/flags';
import type { VegDriver } from '../../runtime/driver';
import { denseHolds } from '../gate';
import { DAY, LAMPS, NIGHT, setKitLook, type KitAssets, type KitLook } from '../hedges/material';
import { DENSE_DIR, DenseHost, type DenseReport } from '../host';
import { runnerFor } from '../index';
import { readLayout, type LayoutInput } from '../layout';
import { routeOf } from '../route';
import { nextFrame, uploadPaced } from '../stream';
import type { DenseBuild } from '../types';
import { offload } from '../work';
import { covers, type VergeBed, type VergeKit, type VergeManifest } from './lay';
import { VERGE_PACK, vergeHook, type Look } from './look';
import { COARSE, GRID, planTrim } from './trim';
import { VergeView, type Trimmed } from './view';

export interface Verges { stats(): DenseReport; setActive(on: boolean): void; tune(day: Partial<KitLook>): void; dispose(): void }

const DIR = `${DENSE_DIR}verges/`;

interface Loaded { assets: KitAssets; kit: VergeKit; layout: ReturnType<typeof readLayout>; trim: Trimmed | null; extra: THREE.Texture[] }

/** Only the cells these beds draw, or null to load the whole atlas. */
async function trimmed(kit: VergeKit, beds: VergeBed[], color: ArrayBuffer, mask: ArrayBuffer, dense: boolean) {
  const plan = planTrim(kit, beds, dense ? undefined : Infinity);
  if (!plan || !plan.count[0]) return null;
  const r = await prepare({ type: 'verges', color, mask, plan });
  const tex = colorArray(r.a, plan.count[0]), half = colorArray(r.b!, Math.max(1, plan.count[1])), coarse = colorArray(r.c!, plan.layers, 1);
  const step: [number, number] = [GRID / plan.size[0], GRID / plan.size[1]];
  const bytes = [...r.a, ...r.b!, ...r.c!].reduce((n, l) => n + l.data.byteLength, 0);
  const assets: KitAssets = { man: kit.man, tex: tex as unknown as THREE.DataArrayTexture, bytes };
  return { assets, trim: { plan, moved: [{ map: tex, coarse, from: COARSE, step, other: half }, { map: half, coarse, from: COARSE, step }] }, extra: [half, coarse] };
}

async function load(track: string, lean: 'all' | 'cells' | null, given?: LayoutInput): Promise<Loaded | null> {
  let buf: ArrayBuffer;
  try { buf = await assetIO.read(VERGE_PACK); } catch (e) { if (isNotFound(e)) return null; throw e; }
  const pack = await AssetPack.fromBuffer(buf, DIR);
  const man = JSON.parse(await pack.text('kit.json')) as VergeManifest;
  const layout = JSON.parse(await pack.text(`${track}.json`)) as LayoutInput;
  const [w, h] = man.size;
  const [color, mask, bin] = await Promise.all([pack.read('color.webp'), pack.read('mask.webp'), pack.read('clumps.bin')]);
  const kit: VergeKit = { man, bin }, stock = readLayout(given ?? layout, track), read = given ? stock : vergeHook.relay?.(stock) ?? stock;
  read.beds = read.beds.filter((b) => covers(kit, b as VergeBed));
  if (lean && read.beds.length && typeof Worker !== 'undefined') {
    try {
      const t = await trimmed(kit, read.beds as VergeBed[], color, mask, lean === 'all');
      if (t) return { ...t, kit, layout: read };
    } catch (e) { console.debug('[verges] using the whole atlas', e); }
  }
  const px = await offload({ type: 'layers', color, mask, w, h: h * man.layers });
  const tex = new THREE.DataArrayTexture(px, w, h, man.layers);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
  const assets: KitAssets = { man, tex, bytes: Math.round(w * h * man.layers * 4 * 1.33) };
  return { assets, kit, layout: read, trim: null, extra: [] };
}

export async function startVerges(ctx: WorldContext, race: RaceSession, veg: VegDriver, look: Look, alive: () => boolean, given?: LayoutInput): Promise<Verges | null> {
  const track = race.track.def.id;
  // Upper tiers draw more pixels and keep every level of the cells they use.
  const got = await load(track, !leanMemory(ctx.params.raw) ? null : ctx.quality.level < 2 ? 'all' : 'cells', given);
  if (!got) return null;
  const { assets, kit, layout, trim, extra } = got, free = () => { assets.tex.dispose(); extra.forEach((t) => t.dispose()); };
  if (!alive()) { free(); return null; }
  let view: VergeView | null = null;
  const day = { ...DAY, ...look.day };
  const build: DenseBuild = async (p) => {
    const live = !denseHolds(ctx.params);
    let sent: Promise<void> | null = null;
    if (live && trim) sent = (async () => { for (const t of [assets.tex, ...extra]) await uploadLayers(ctx.renderer, t as unknown as THREE.CompressedArrayTexture, nextFrame); })();
    else if (live) sent = uploadPaced(ctx.renderer, assets.tex);
    const R = (view = new VergeView(assets, kit, p.beds as VergeBed[], p.level, look.grow, trim));
    if (!given) vergeHook.live?.((keep) => R.relay((p.beds as VergeBed[]).filter((b) => keep(b.id))));
    setKitLook(R.uniforms, day, NIGHT, LAMPS);
    if (live) await R.prepare(() => p.stream.breathe());
    await sent;
    const at = new THREE.Vector3(), dir = new THREE.Vector3();
    return {
      object: R.root,
      update(camera) {
        R.setBudget(p.stream?.scale() ?? 1);
        const sunny = ctx.env.night < 0.6;
        if (sunny !== R.sunny) { R.sunny = sunny; R.invalidate(); }
        at.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(dir);
        R.update(at, ctx.params.manual ? Infinity : 3, p.stream?.omni() ? undefined : dir);
      },
      async settle() { R.update(at, Infinity, p.stream?.omni() ? undefined : dir); },
      stats: () => R.stats(),
      dispose() { R.dispose(); },
    };
  };
  const runner = runnerFor(veg);
  const host = new DenseHost(ctx, veg, layout, { parts: ['hedges'], modules: { hedges: { build } }, autoClear: true, clearAll: layout.clear.length > 0, route: routeOf(race.track), unlisted: true });
  runner.adopt(host);
  await host.load();
  if (!host.count || !alive()) { runner.release(host); free(); return null; }

  return {
    stats: () => host.stats(),
    setActive(on) { if (on !== host.active) host.setActive(on); },
    tune(d) { if (view) setKitLook((view as VergeView).uniforms, { ...day, ...d }, NIGHT, LAMPS); },
    dispose() { runner.release(host); free(); },
  };
}
