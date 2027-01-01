// In-world barriers along the playable edge. `?edgevis=0` turns them off.
import type { GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import type { EdgeShape } from '../../sim/race/edge/types';
import { trackOf } from '../../sim/track/adapter';
import type { Trackside } from '../trackside/types';
import { raceShots, roamShots } from './cameras';
import { Footprints } from './footprint';
import { viewOptions } from './host';
import { layoutEdge } from './layout';
import { citySite, type Site } from './site';
import { edgeSource, type EdgeSource } from './source';
import { EdgeView } from './view';

declare module '../../core/world-types' { interface ServiceMap { edgeView: EdgeView } }

let race: RaceSession | null = null, src: EdgeSource | null = null, site: Site | null = null;
let view: EdgeView | null = null, shown: EdgeShape | null = null, version = -1, kit: Trackside | undefined;

function drop(ctx: WorldContext) {
  if (!view) return;
  if (ctx.services.get('edgeView') === view) ctx.services.provide('edgeView', undefined as unknown as EdgeView);
  view.dispose(); view = null; shown = null;
}

function sync(ctx: WorldContext, force = false) {
  if (!race || !src || !site) return;
  const shape = src.read(), k = ctx.services.get('trackside');
  if (!force && shape === shown && shape.version === version && k === kit) return;
  drop(ctx);
  shown = shape; version = shape.version; kit = k;
  if (!shape.spans.length) return;
  const track = shape.mode === 'race' ? trackOf(race.track) : undefined;
  const layout = layoutEdge(shape, site, track ? { track, cover: k?.edgeCover, spectators: k?.spectators } : undefined);
  if (!layout.items.length) return;
  view = new EdgeView(layout, viewOptions(ctx));
  view.shots = track ? raceShots(layout, track, ctx.env.timeOfDay) : roamShots(layout, site);
  const fp = new Footprints(layout.spots);
  if (track) view.occupies = (x, y, z) => fp.has(x, y, z); else view.veil = (x, y, z, l) => fp.vehicle(x, y, z, l);
  view.group.userData.surface = true;
  race.root.add(view.group);
  ctx.services.provide('edgeView', view);
  view.update(ctx.camera.position, 0);
}

const system: GameSystem = {
  id: 'edgevis', order: 60, inSandbox: false,
  enabled: (ctx) => ctx.params.raw.get('edgevis') !== '0',
  onRaceStart(r, ctx) {
    drop(ctx); shown = null;
    if (!r.track.def.inCity) { race = null; return; }
    race = r; src = edgeSource(r.sim); site = citySite(ctx.world);
    sync(ctx, true);
  },
  lateUpdate(f, ctx) {
    if (!race) return;
    if (f.frame % 30 === 0) sync(ctx);
    if (view) { view.group.visible = ctx.surfaceVisible !== false; view.update(ctx.camera.position, f.time); }
  },
  onQuality(_q, ctx) { sync(ctx, true); },
  onRaceEnd(_r, ctx) { drop(ctx); race = null; src = null; site = null; shown = null; kit = undefined; },
  dispose(ctx) { drop(ctx); race = null; },
};
export default system;
