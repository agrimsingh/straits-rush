// Hands the modelled Pan Pacific, Conrad and Millenia Walk cluster to the shared hero runtime,
// which swaps it in for the kit buildings, keeps their collision and draws it with the stock hero material.
import { assetIO } from '../../../../core/assets-io';
import type { GameSystem, WorldContext } from '../../../../core/world-types';
import { loadCatalogue } from '../../../buildings/hero/catalogue';
import { HERO_DIR, HERO_VERSION } from '../../../buildings/hero/format';
import type { HeroEntry, HeroSite } from '../../../buildings/hero/format';
import { heroReach } from '../../../buildings/hero/plan';
import type { HeroRuntime } from '../../../buildings/hero/runtime';
import { HERO_ID, MOUNT, PACK } from './config';

interface Item { e: HeroEntry; active: boolean }
/** The runtime reads its catalogue once, so a late arrival joins its item list directly. */
interface Internals { items: Item[]; unload(it: Item): void; plan(): void }

async function install(rt: HeroRuntime, e: HeroEntry) {
  const list = await loadCatalogue(), R = rt as unknown as Internals;
  const clash = (o: HeroEntry) => o.replaces.some((id) => e.replaces.includes(id));
  for (let i = list.length - 1; i >= 0; i--) if (clash(list[i])) list.splice(i, 1);
  list.push(e);
  for (const id of e.replaces) rt.candidates.add(id);
  if (!rt.loadingStarted) return;
  await rt.start();
  if (R.items.some((it) => it.e === e)) return;
  for (const it of R.items) if (clash(it.e)) { it.active = false; R.unload(it); }
  const n = e.lods.length;
  R.items.push({ e, lods: Array(n).fill(null), loading: Array(n).fill(null), failed: Array(n).fill(false), want: -1, shown: -1, hidden: [], active: true,
    modKey: JSON.stringify(e.replaces.map(() => 0)), shadow: null, rel: null, lightKey: '', descs: [],
    origin: [Math.round((e.min[0] + e.max[0]) / 2), 0, Math.round((e.min[2] + e.max[2]) / 2)], reach: heroReach(e, rt.budget.tier), d: 0 } as Item);
  R.plan();
}

function remove(rt: HeroRuntime, e: HeroEntry) {
  const R = rt as unknown as Internals;
  void loadCatalogue().then((l) => { const i = l.indexOf(e); if (i >= 0) l.splice(i, 1); });
  for (const it of R.items) if (it.e === e) { it.active = false; R.unload(it); }
}

/** Modelled Pan Pacific, Conrad Centennial and Millenia Walk. `?sky.panpac-a=0` keeps the kit buildings. */
export default (): GameSystem => {
  let rt: HeroRuntime | null = null, entry: HeroEntry | null = null, dead = false;
  const load = async (r: HeroRuntime) => {
    const site = await assetIO.tryJson<HeroSite>(`${PACK}/site.json`);
    if (dead || site?.version !== HERO_VERSION || !site.buildings?.length) return;
    await assetIO.mount(PACK, `${HERO_DIR}${MOUNT}/`);
    if (dead) return;
    const e = (entry = site.buildings[0]);
    await install(r, e);
    if (dead) remove(r, e);
  };
  const start = (ctx: WorldContext) => {
    if (rt) return;
    rt = ctx.services.get('buildingsRuntime')?.hero ?? null;
    if (rt) void ctx.track(load(rt).catch((e) => console.warn(`[${HERO_ID}] disabled:`, String(e))));
  };
  return {
    id: `lookdev-sky-${HERO_ID}`, order: 5, inSandbox: false,
    enabled: (ctx) => ctx.params.raw.get('sky.panpac-a') !== '0',
    init: start,
    lateUpdate(_f, ctx) { if (!rt && ctx.inCity) start(ctx); },
    dispose() {
      dead = true;
      if (rt && entry) remove(rt, entry);
      rt = null; entry = null;
    },
  };
};
