import type { LayerView } from '../kit/layer';
import { NETTING } from './court-fittings';
import { netMaterial } from './court-net';
import type { Splat } from './cover';
import type { HeroTile } from './hero';
import { HERO } from './hero-surf';
import { HeroView } from './hero-view';
import { GroundMaterial } from './material';

let gm: GroundMaterial | null = null;
let hero: HeroView | null = null;

const view: LayerView = {
  init(host) { gm = new GroundMaterial(host); hero?.unplant(); hero = new HeroView(host); return Promise.all([gm.ready, hero.mat.ready]).then(() => {}); },
  material(channel, host) {
    if (channel === NETTING) return netMaterial(host);
    if (channel.startsWith(HERO)) return (hero ??= new HeroView(host)).mat.channel;
    return (gm ??= new GroundMaterial(host)).channel;
  },
  onTile(data: Splat | HeroTile, tile, group) { if ('hero' in data) hero?.onTile(data, group, tile.tx, tile.tz); else gm?.put(data, tile.tx, tile.tz); },
  update(_env, focus) { hero?.update(focus); },
};
export default view;
