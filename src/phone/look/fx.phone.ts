import type * as THREE from 'three';
import type { Vec3 } from '../../core/math';
import type { GameSystem } from '../../core/world-types';
import { PHONE_ORDER } from '../core/services';
import { RaceFx, type BurstOpts } from './fx/raceFx';
import { makeNoise } from './noise';
import { lookOf } from './service';

export default function phoneFxSystem(): GameSystem {
  let fx: RaceFx | null = null, noise: THREE.Texture | null = null, off: (() => void) | null = null;
  const clear = () => { off?.(); off = null; fx?.dispose(); fx = null; noise?.dispose(); noise = null; };
  return {
    id: 'phone-fx',
    slot: 'fx',
    order: PHONE_ORDER.fx,
    inSandbox: false,
    enabled: (ctx) => !!lookOf(ctx) && ctx.params.raw.get('fx') !== '0',
    init(ctx) {
      if (!ctx.services.get('fx')) ctx.services.provide('fx', { burst: (n: string, p: Vec3, o?: BurstOpts) => fx?.burst(n, p, o) });
    },
    onRaceStart(race, ctx) {
      clear();
      const look = lookOf(ctx)!;
      noise = makeNoise(64);
      fx = new RaceFx(race, ctx, noise, look.uniforms.uTime);
      fx.setLook(look.look);
      fx.glowMask = () => look.glowMask;
      off = look.onChange(() => fx?.setLook(look.look));
    },
    lateUpdate(f) { fx?.update(f.dt); },
    onRaceEnd: clear,
    dispose: clear,
  };
}
