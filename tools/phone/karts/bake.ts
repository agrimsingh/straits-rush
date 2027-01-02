/** Bakes every kart, driver, item and the recovery tug into compact phone models. */
import { KARTS, RACERS } from '../../../src/vehicles/core/catalog';
import { Atlas } from './atlas';
import { Capturer } from './capture';
import { main, makeEnv, makeRenderer, save, saveUrl } from './common';
import { bakeDriver } from './drivers';
import { bakeItems } from './items';
import { bakeKart, bakeNumbers } from './karts';
import { ready, type Packer } from './mesh';
import { bakeSkip } from './skip';

main(async () => {
  await ready();
  const only = new URLSearchParams(location.search).get('only')?.split(',');
  const want = (k: string) => !only || only.includes(k);
  const r = makeRenderer(), env = makeEnv(r), cap = new Capturer(r), atlas = new Atlas();
  const both = async (n: string, [a, b]: [Packer, Packer]) => { await save(`${n}.bin`, await a.bytes()); await save(`${n}-hi.bin`, await b.bytes()); };
  await bakeNumbers(env, cap, atlas);
  for (const k of KARTS) if (want('karts') || want(k.id)) await both(`k-${k.id}`, await bakeKart(env, cap, atlas, k.id));
  if (want('items')) await save('items.bin', await (await bakeItems(env, cap, atlas)).bytes());
  for (const d of RACERS) if (want('drivers') || want(d.id)) await both(`d-${d.id}`, await bakeDriver(env, cap, atlas, d.id));
  if (want('skip')) await save('skip.bin', await bakeSkip(cap, atlas).bytes());
  console.log(`atlas free: ${Math.round((atlas.free / 4194304) * 100)}%`);
  await saveUrl('atlas.png', atlas.url());
});
