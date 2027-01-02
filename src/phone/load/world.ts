/** Loads, on demand, the world data that boot skipped. */
import { phoneSkippedWorld } from '../mode';
import { loadWorld, world, type WorldData } from '../../sim/world';
import { PHONE_BUILD } from './deferred';

const done = new Set<string>();
let queue: Promise<void> = Promise.resolve();
const report = (id: string, e: unknown) => console.error(`[world] ${id}`, e);

/** All skipped entries when `ids` is omitted. Each entry loads once. */
export function loadSkippedWorld(ids?: readonly string[]): Promise<void> {
  const want = (id: string) => !done.has(id) && (!ids || ids.includes(id));
  return (queue = queue.then(async () => {
    await loadWorld();
    const list: WorldData[] = world.entries.filter((e) => phoneSkippedWorld.has(e.id) && want(e.id));
    const late = Object.keys(PHONE_BUILD.world).filter(want);
    const mods = await Promise.all(late.map((id) => PHONE_BUILD.world[id]().catch((e) => { report(id, e); done.add(id); return { default: undefined }; })));
    for (const m of mods) for (const e of [m.default ?? []].flat()) {
      if (world.entries.some((x) => x.id === e.id)) continue;
      world.entries.push(e); list.push(e);
    }
    world.entries.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const e of list.sort((a, b) => (a.order ?? 0) - (b.order ?? 0))) {
      done.add(e.id);
      try { await e.load?.(world); } catch (err) { report(e.id, err); continue; }
      if (e.bounds) world.extendBounds(e.bounds);
      world.addMasks(e.id, { masks: e.masks, collisions: e.colliders });
      if (e.meta) world.meta.set(e.id, e.meta);
    }
  }).catch((e) => report('late', e)));
}
