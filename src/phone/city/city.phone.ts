/** The baked city around each race on phones. */
import * as THREE from 'three';
import { contextLoss } from '../../core/contextLoss';
import type { GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import { PHONE_ORDER } from '../core/services';
import { phoneTexture, releasePhoneTexture, type PhoneTexOptions } from '../tex';
import { CITY_TEXTURES as T, CITY_TRACKS, cityFile, groundFile, lightFile, streamCity } from './format';
import { fallbackLook, updateFallback, type CityTextures, type LookUniforms } from './materials';
import { CityScene } from './scene';

export const hasCity = (id: string) => (CITY_TRACKS as readonly string[]).includes(id);

export default function citySystem(): GameSystem {
  let scene: CityScene | null = null, held: string[] = [], gen = 0, own: LookUniforms | null = null;

  const clear = (ctx: WorldContext) => {
    gen++;
    scene?.dispose(); scene = null;
    for (const p of held) releasePhoneTexture(ctx, p);
    held = [];
  };
  const sync = (ctx: WorldContext) => {
    if (own) updateFallback(own, ctx.env, (ctx.scene.background as THREE.Color | null)?.isColor ? (ctx.scene.background as THREE.Color) : null);
  };

  return {
    id: 'phone-city',
    order: PHONE_ORDER.city,
    enabled: (ctx) => ctx.params.raw.get('phonecity') !== '0',
    init(ctx) {
      const api = { stats: () => { scene?.update(ctx.camera.position, ctx.camera); return scene?.measure(ctx.camera) ?? null; }, get scene() { return scene; } };
      ctx.services.provide('phoneCity', api);
      (globalThis as { __phoneCity?: unknown }).__phoneCity = api;
    },
    async onRaceStart(race: RaceSession, ctx: WorldContext) {
      clear(ctx);
      const id = race.track.def.id;
      if (!hasCity(id)) return;
      const my = gen, file = cityFile(id);
      const list: [keyof CityTextures, string, PhoneTexOptions & { anisotropy?: number }][] = [
        ['facade', T.facade, { anisotropy: 4 }], ['mask', T.mask, { srgb: false }], ['trees', T.trees, {}],
        ['detail', T.detail, { srgb: false, repeat: true }], ['far', T.far, {}], ['near', groundFile(id), { anisotropy: 4 }], ['light', lightFile(id), { srgb: false }],
      ];
      const mine: string[] = [];
      const [b, ...t] = await Promise.allSettled([
        ctx.assets.binary(file),
        ...list.map(async ([, p, o]) => { const x = await phoneTexture(ctx, p, o); mine.push(p); return x; }),
      ] as [Promise<ArrayBuffer>, ...Promise<THREE.Texture>[]]);
      const bad = [b, ...t].find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined;
      if (my !== gen || bad) {
        if (b.status === 'fulfilled') ctx.assets.release(file);
        for (const p of mine) releasePhoneTexture(ctx, p);
        if (my === gen) console.warn('[phone-city] unavailable', bad?.reason);
        return;
      }
      const val = <V,>(r: PromiseSettledResult<V>) => (r as PromiseFulfilledResult<V>).value;
      const tx = Object.fromEntries(list.map(([k], i) => [k, val(t[i])])) as unknown as CityTextures;
      held = mine;
      const look = ctx.services.get('phoneLook');
      own = look ? null : fallbackLook();
      sync(ctx);
      const release = contextLoss.canRelease;
      let made: CityScene | null = null;
      try {
        await streamCity(val(b), (header) => { made = new CityScene({ header, body: new Uint8Array(0) }, look?.uniforms ?? own!, tx, release); }, (c, body) => {
          if (my !== gen) throw new Error('race ended');
          made!.push(c, body);
        });
      } catch (err) {
        (made as CityScene | null)?.dispose();
        if (my === gen) { console.warn('[phone-city] unavailable', err); clear(ctx); }
        return;
      } finally { ctx.assets.release(file); }
      if (my !== gen) { (made as CityScene | null)?.dispose(); return; }
      scene = made!;
      scene.update(ctx.camera.position, ctx.camera);
      ctx.cityRoot.add(scene.root);
    },
    lateUpdate(f, ctx) {
      if (!scene) return;
      if (own) { own.uTime.value = f.time; sync(ctx); }
      scene.update(ctx.camera.position, ctx.camera);
    },
    onRaceEnd(_r, ctx) { clear(ctx); },
    dispose(ctx) { clear(ctx); },
  };
}
