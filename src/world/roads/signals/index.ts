import type { LayerView } from '../kit/layer';
import { HeroBatch } from './hero/batch';
import { LampBatch } from './lamp-batch';
import type { TileFaces } from './lamps';
import { SignBatch } from './sign-batch';

let lamps: LampBatch | null = null, signs: SignBatch | null = null, hero: HeroBatch | null = null;

const view: LayerView = {
  init(host) { lamps = new LampBatch(host); signs = new SignBatch(host); hero = new HeroBatch(host); },
  onTile(data: TileFaces, tile, group) {
    const a = data.lamps.length ? lamps?.add(data.lamps) : undefined;
    const b = data.faces?.length ? signs?.add(data.faces, tile.lod) : undefined;
    const c = data.kit ? hero?.add(data.kit) : undefined;
    group.addEventListener('removed', () => { a?.(); b?.(); c?.(); });
  },
  update(env, focus) { lamps?.update(env.time, env.night); signs?.update(env.night); hero?.update(focus); },
};
export default view;
