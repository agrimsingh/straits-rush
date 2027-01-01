import * as THREE from 'three';
import type { FrameInfo, RaceSession, WorldContext } from '../../../../core/world-types';
import { budgetTier } from '../../../../perf/budgets';
import type { Track } from '../../../../sim/track';
import { resident, tierPlan } from '../pack/plan';
import { liveTextures, releaseTextures } from '../pack/runtime';
import { LAYERS, layerDef, photo, type BodySet, type LayerId, type Manifest, type PhotoLight, type PhotoSource, type Stretch } from './api';
import { CrowdSwap, Hiding } from './hide';
import { buildLayer, type Host, type Live } from './layer';
import { Route } from './route';
import { packSource, stretchOf } from './source';

export interface PhotoRuntime { update(f: FrameInfo): void; dispose(): void }
type Entry = Awaited<ReturnType<PhotoSource['list']>>[number];
interface World { ctx: WorldContext; race: RaceSession; track: Track; source: PhotoSource; crowd: CrowdSwap; enabled: boolean }

const hourGap = (a: number, b: number) => { const d = Math.abs(a - b) % 24; return Math.min(d, 24 - d); };

/** One candidate per layer: the pack's pick, then the first by name. */
function choose(list: Entry[]): Map<LayerId, string> {
  const out = new Map<LayerId, string>();
  for (const l of LAYERS) {
    const mine = list.filter((e) => e.layer === l).sort((a, b) => a.name.localeCompare(b.name));
    const e = mine.find((q) => q.pick) ?? mine[0];
    if (e) out.set(l, e.name);
  }
  return out;
}

class Site {
  host: Host | null = null;
  live = new Map<LayerId, Live>();
  errors: Record<string, string> = {};
  off = new Set<LayerId>();
  job: Promise<void> | null = null;
  resident = false;
  private pts: number[] = [];
  private gen = 0;
  private hours = new Map<LayerId, number>();

  constructor(readonly stretch: Stretch, readonly picks: Map<LayerId, string>, private W: World) {
    for (let s = stretch.s0; s <= stretch.s1 + 24; s += 25) { const p = W.track.pointAt(0, Math.min(s, stretch.s1), 0); this.pts.push(p.x, p.z); }
  }
  distance(x: number, z: number) {
    let d = Infinity;
    for (let i = 0; i < this.pts.length; i += 2) d = Math.min(d, Math.hypot(this.pts[i] - x, this.pts[i + 1] - z));
    return Math.max(0, d - 12);
  }
  inHour(h = this.stretch.hour) { return hourGap(this.W.ctx.env.timeOfDay, h) <= (this.stretch.tolerance ?? 0.75); }

  load() {
    if (this.job) return this.job;
    this.resident = true;
    const gen = ++this.gen, W = this.W;
    return (this.job = (async () => {
      const route = new Route(W.track, this.stretch.s0, this.stretch.s1);
      const root = new THREE.Group(); root.name = `lookdev-photo:${this.stretch.id}`; root.userData.perfLayer = 'lookdev'; root.userData.photo = true;
      W.race.root.add(root);
      const host: Host = (this.host = { ctx: W.ctx, race: W.race, track: W.track, route, stretch: this.stretch, source: W.source, hiding: new Hiding(W.ctx, W.race, route, W.crowd), crowd: W.crowd, root });
      const one = async (l: LayerId, light: PhotoLight | null) => {
        const name = this.picks.get(l); if (!name) return;
        try {
          const def = layerDef(l, name);
          if (!def) throw new Error('no builder');
          const found = await W.source.manifest(this.stretch.id, l, name);
          const m: Manifest = { v: 1, encoding: 'albedo', ...def.manifest, ...found, layer: l, name, stretch: this.stretch.id };
          const live = await buildLayer(host, m, def, light);
          if (gen !== this.gen) { live.dispose(); return; }
          this.hours.set(l, m.baked?.hour ?? this.stretch.hour);
          this.live.set(l, live); delete this.errors[l];
          live.setEnabled(this.wants(l));
        } catch (e) { this.errors[l] = `${name}: ${(e as Error)?.message ?? e}`; console.warn(`[lookdev-photo] ${this.stretch.id}/${l}/${name} skipped:`, e); }
      };
      // Layers built alongside the crowd need to know where its people will stand.
      const who = this.picks.get('crowd');
      if (who) {
        const found = await W.source.manifest(this.stretch.id, 'crowd', who).catch(() => null);
        if (gen !== this.gen) return;
        host.placed = (found?.instances ?? []).flatMap((set) => (set.kind === 'body' ? (set as BodySet).items ?? [] : []).map((i) => ({ p: i.p, yaw: i.yaw ?? 0, energy: 1 })));
      }
      await one('light', null);
      if (gen !== this.gen) return;
      const light = this.live.get('light')?.light ?? null;
      await Promise.all(LAYERS.filter((l) => l !== 'light').map((l) => one(l, light)));
    })());
  }
  private wants(l: LayerId) { return this.W.enabled && !this.off.has(l) && this.inHour(this.hours.get(l)); }
  sync() { for (const [l, v] of this.live) v.setEnabled(this.wants(l)); }

  unload() {
    this.gen++; this.resident = false; this.job = null;
    for (const v of [...this.live.values()].reverse()) v.dispose();
    this.live.clear(); this.host?.root.removeFromParent(); this.host = null;
  }
}

export async function startPhoto(ctx: WorldContext, race: RaceSession, track: Track): Promise<PhotoRuntime | null> {
  const id = race.track.def.id, source = packSource();
  const entries: Entry[] = await source.list(id);
  for (const d of photo.layers.values()) for (const sid of d.stretches ?? []) {
    const stretch = stretchOf(sid, d.manifest);
    if (stretch?.track === id && !d.name.endsWith('*') && !entries.some((e) => e.stretch.id === sid && e.layer === d.layer && e.name === d.name)) entries.push({ stretch, layer: d.layer, name: d.name });
  }
  if (!entries.length) return null;
  const W: World = { ctx, race, track, source, crowd: new CrowdSwap(ctx), enabled: true };
  const sites = [...new Set(entries.map((e) => e.stretch.id))].map((sid) => { const mine = entries.filter((e) => e.stretch.id === sid); return new Site(mine[0].stretch, choose(mine), W); });
  const tier = tierPlan(budgetTier(ctx.quality));
  const step = (x: number, z: number) => {
    const jobs: Promise<void>[] = [], tex = liveTextures();
    for (const s of sites) {
      const want = resident(tex?.tier ?? tier, s.distance(x, z), s.resident, tex?.share ?? 1) && (s.inHour() || (s.resident && [...s.live.values()].some((l) => l.on)));
      if (want && !s.resident) jobs.push(ctx.track(s.load()));
      else if (!want && s.resident) s.unload();
      s.sync();
    }
    return jobs;
  };
  const api = {
    state: () => ({
      enabled: W.enabled, crowd: W.crowd.total(), crowdShown: W.crowd.shown(), crowdHidden: W.crowd.hidden,
      stretches: sites.map((s) => ({
        id: s.stretch.id, resident: s.resident, inHour: s.inHour(), picks: Object.fromEntries(s.picks), errors: s.errors,
        layers: Object.fromEntries([...s.live].map(([l, v]) => [l, { name: v.name, on: v.on, encoding: v.manifest.encoding, ...v.stats }])),
      })),
    }),
    sites,
    get crowd() { return W.crowd.total(); },
    setEnabled(on: boolean) { W.enabled = on; sites.forEach((s) => s.sync()); },
    setLayer(l: LayerId, on: boolean) { for (const s of sites) { if (on) s.off.delete(l); else s.off.add(l); s.sync(); } },
    async ready() { await Promise.all(sites.map((s) => s.job)); },
  };
  const win = window as unknown as { __photo?: unknown };
  win.__photo = api;
  const p = race.pose(race.focus).pos;
  await Promise.all(step(p.x, p.z));
  let n = 0;
  return {
    update(f) {
      if (n++ % 2 === 0) { step(ctx.camera.position.x, ctx.camera.position.z); W.crowd.tick(); }
      for (const s of sites) if (s.host) { s.host.hiding.update(); for (const l of s.live.values()) l.update(f); }
      liveTextures()?.update();
    },
    dispose() {
      sites.forEach((s) => s.unload()); W.crowd.dispose(); releaseTextures();
      if (win.__photo === api) delete win.__photo;
    },
  };
}
