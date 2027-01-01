import * as THREE from 'three';
import type { GameSystem } from '../../../../core/world-types';
import type { Pipeline } from '../../../../render/lighting/pipeline';
import { env, type RenderSystem } from '../../../../render/lighting/shared';
import { trackOf } from '../../../../sim/track';
import type { RoadTex } from '../../../trackside/roadtex';
import type { Trackside } from '../../../trackside/types';
import { S1, TRACK, enabled } from '../../stretches/raffles/plan';
import { weight } from '../fixtures/gate';
import { Grade, type PostLike } from '../fixtures/grade';
import { LOOKS, UNIFORMS, pack, patch, withGrain, type Look } from './road';

const SYSTEM = 'lookdev-trial-night-raffles';
const KIT = 'trackside-scan-road';
const GRADE = { ev: -0.9, contrast: 1.08, bloom: 0.8 };

/** Shared floodlit road light and worn asphalt on the Raffles Avenue stretch. `?nightraffles=0` turns it off. */
export default (): GameSystem => {
  const u: Record<string, THREE.IUniform> = { nfOn: { value: 1 } };
  for (const n of UNIFORMS) u[n] = { value: new THREE.Vector4() };
  const stats = { on: false, missed: [] as string[], grain: false };
  let kit: Trackside | undefined, undo: (() => void)[] = [], attached = false, frames = 0, share = 0;
  const set = (l: Partial<Look> | string | null) => {
    u.nfOn!.value = l ? 1 : 0;
    share = 0;
    if (!l) return;
    const k = { ...Object.values(LOOKS)[0]!, ...(typeof l === 'string' ? LOOKS[l] : l) };
    pack(k).forEach((v, i) => (u[UNIFORMS[i]!]!.value as THREE.Vector4).set(...v));
    share = k.grade;
  };
  const attach = (o: THREE.Object3D, m: THREE.Material) => {
    // The clumping rides in a spare layer of the baked road texture, which every wrapper binds.
    // That layer's wrapper must be on the material, or the shader lacks the sampler.
    const rt = (window as unknown as { __roadtex?: RoadTex }).__roadtex;
    rt?.scan(o);
    const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
    const tex = rt?.u.rtTex;
    const host = tex?.value as THREE.DataArrayTexture | null | undefined;
    const grain = host ? withGrain(host) : null;
    if (tex && grain) tex.value = grain;
    const layer = host && grain ? host.image.depth : null;
    let live = true;
    const mine: THREE.Material['onBeforeCompile'] = (s, r) => {
      prev.call(m, s, r);
      Object.assign(s.uniforms, u);
      if (!live) return;
      const out = patch(s.fragmentShader, layer);
      stats.missed = out.missed; stats.grain = layer !== null; stats.on = !out.missed.length;
      s.fragmentShader = out.src;
    };
    m.onBeforeCompile = mine;
    m.customProgramCacheKey = () => `${key.call(m)}|${live ? SYSTEM : ''}`;
    m.needsUpdate = true;
    attached = true;
    undo.push(() => {
      live = false; if (tex && grain && tex.value === grain) tex.value = host!; grain?.dispose();
      if (m.onBeforeCompile === mine) { m.onBeforeCompile = prev; m.customProgramCacheKey = key; }
      m.needsUpdate = true;
    });
  };
  const find = () => {
    if (!kit || attached) return;
    for (const o of kit.layers.road ?? []) {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m?.name === KIT && m.customProgramCacheKey().includes('raffles:')) { attach(o, m); return; }
    }
  };
  const stop = () => { for (const f of undo.splice(0)) f(); attached = false; kit = undefined; stats.on = false; };
  return {
    id: SYSTEM, order: 96, inSandbox: false,
    async onRaceStart(race, ctx) {
      stop();
      const q = ctx.params.raw.get('nightraffles');
      if (race.track.def.id !== TRACK || q === '0' || !enabled(ctx)) return;
      set(q && LOOKS[q] ? q : {});
      kit = ctx.services.get('trackside') as Trackside | undefined; frames = 0;
      (window as unknown as Record<string, unknown>).__nightRaffles = { stats, set, looks: LOOKS };
      const pipe = ctx.services.get<{ pipeline: Pipeline }>('render')?.pipeline, t = trackOf(race.track);
      if (pipe && t) {
        const grade = new Grade(pipe.post as unknown as PostLike | null), L = t.data.paths[0]!.length;
        const first: RenderSystem = { name: SYSTEM + ':yield', init() {}, update() {}, preRender() { grade.yield(); } };
        const sys: RenderSystem = {
          name: SYSTEM, init() {}, update() {},
          preRender(c) {
            if (share <= 0) return;
            const P = c.camera.position, l = t.locateOn(0, P.x, P.y, P.z, S1 / 2);
            grade.apply(share * weight({ s0: 0, s1: S1 - 40 }, l.s > L / 2 ? l.s - L : l.s, l.outside) * THREE.MathUtils.smoothstep(env.night, 0.5, 1), GRADE);
          },
        };
        pipe.systems.unshift(first); pipe.systems.push(sys);
        undo.push(() => { grade.release(); for (const x of [first, sys]) { const i = pipe.systems.indexOf(x); if (i >= 0) pipe.systems.splice(i, 1); } });
      }
      find();
      if (!attached && kit?.ready) await ctx.track(kit.ready.then(() => new Promise<void>((r) => setTimeout(r, 0))).then(find));
    },
    lateUpdate() { if (kit && !attached && frames++ % 10 === 0) find(); },
    onRaceEnd: stop,
    dispose: stop,
  };
};
