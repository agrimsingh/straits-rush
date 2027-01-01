// Alternative hedge kit for dense foliage: continuous photographic beds with deep shade inside.
import { Vector3 } from 'three';
import { fieldInput } from '../../../../render/lighting/step/night-field/api';
import { denseHolds } from '../gate';
import { uploadPaced } from '../stream';
import type { DenseBuild } from '../types';
import { canOffload } from '../work';
import { FORMS, seat } from './geo';
import { LampIndex } from './lamps';
import { DAY, LAMPS, NIGHT, loadKit, setKitLook, type KitAssets, type KitLamps, type KitLook } from './material';
import { VergeRenderer } from './renderer';
import { CLUMP_PACK, applyClumpLook, clumpLook } from '../clumps/look';

export const forms = [...Object.keys(FORMS), 'none'];

/** Textures are shared by every placement. */
const shared = new Map<string, { a: Promise<KitAssets>; n: number }>();

export const build: DenseBuild = async (p) => {
  const { ctx } = p, half = p.level === 0, look = clumpLook(ctx.params.raw.get('beds'), p.track), key = p.dir + (half ? ':half' : '') + (look ? ':clumps' : '');
  let S = shared.get(key);
  // Without its pack the clump kit gives way to the earlier beds.
  const load = () => !look ? loadKit(p.dir, half) : loadKit(p.dir, half, CLUMP_PACK).then((a) => { Object.assign(a.clumps!, look.kit); return a; }, () => loadKit(p.dir, half));
  if (!S) shared.set(key, (S = { a: load(), n: 0 }));
  const slot = S;
  slot.n++;
  let assets: KitAssets;
  try { assets = await slot.a; } catch (e) { shared.delete(key); throw e; }

  const live = !!p.stream && !denseHolds(ctx.params);
  const sent = live ? uploadPaced(ctx.renderer, assets.tex) : null;
  const R = new VergeRenderer(assets);
  R.setLevel(p.level, p.budget?.tris);
  if (look && assets.clumps) applyClumpLook(R.uniforms, look);
  type Made = (x: number, z: number) => number;
  const madeNow = () => ctx.services?.get<{ madeGround?: Made }>('trackside')?.madeGround;
  let made = madeNow();
  const place = () => { const m = made; R.set(m ? p.beds.map((b) => seat(b, m)) : p.beds, m); };
  if (live) {
    const m = made, rest = () => p.stream.breathe();
    await rest();
    const beds = m ? p.beds.map((b) => seat(b, m)) : p.beds;
    await rest();
    await R.setSliced(beds, m, rest);
    R.offload = canOffload();
  } else place();
  // Garden path lamps aim away from the beds, so their spill is added here. The track's lamps and ground may arrive later.
  let seen = -1;
  const lamps = () => {
    const m = madeNow();
    if (m && m !== made) { made = m; place(); }
    if (seen === fieldInput.version) return;
    seen = fieldInput.version;
    const r = fieldInput.route;
    R.setLamps(new LampIndex(r?.garden ? [...r.fixtures, ...[...fieldInput.extra].flat()] : []));
  };
  lamps();
  const lod = ctx.params.raw.get('hedgelod');
  if (lod !== null) R.forceLod = Number(lod);

  const at = new Vector3(), dir = new Vector3(), last = new Vector3(1e9, 0, 0);
  if (R.offload) {
    R.sunny = ctx.env.night < 0.6;
    R.setBudget(p.stream.scale());
    await R.prepare(ctx.camera.getWorldPosition(at));
    lamps();
  }
  await sent;
  const W = window as unknown as Record<string, unknown>;
  const dbg = { root: R.root, stats: () => R.stats(), tune: (day: Partial<KitLook>, night: Partial<KitLook> = {}, lamps: Partial<KitLamps> = {}) => setKitLook(R.uniforms, { ...DAY, ...day }, { ...NIGHT, ...night }, { ...LAMPS, ...lamps }) };
  W.__denseHedges = dbg;
  return {
    object: R.root,
    update(camera) {
      lamps();
      R.setBudget(p.stream?.scale() ?? 1);
      const sunny = ctx.env.night < 0.6;
      if (sunny !== R.sunny) { R.sunny = sunny; R.invalidate(); }
      at.setFromMatrixPosition(camera.matrixWorld); camera.getWorldDirection(dir);
      // After a jump, and in fixed captures, finish at once.
      const jump = at.distanceToSquared(last) > 40 * 40;
      last.copy(at);
      // With a worker the coarse levels are ready, so even after a jump the fine ones follow from there.
      R.update(at, (jump && !R.offload) || ctx.params.manual ? Infinity : 2, p.stream?.omni() ? undefined : dir);
    },
    async settle() { lamps(); R.update(at, Infinity, p.stream?.omni() ? undefined : dir); },
    stats: () => R.stats(),
    dispose() {
      R.dispose();
      if (W.__denseHedges === dbg) delete W.__denseHedges;
      if (--slot.n === 0) { shared.delete(key); assets.tex.dispose(); }
    },
  };
};
