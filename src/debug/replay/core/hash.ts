/** Bit-exact digest of the contract-level sim state, for desync detection. */
import type { SimApi } from '../../../sim/sim';
import type { SimEntity } from '../../../sim/types';

export const HASH_VERSION = 2;
/** Entities derived from saves or background work (echoes, pacers, mode markers) vary between runs. */
export const isTransient = (e: SimEntity) => !!e.data?.modes || !!e.data?.transient || e.type === 'echo' || e.type === 'pacer' || e.type === 'ghost';

const f = new Float64Array(1), u = new Uint32Array(f.buffer);
let h = 0;
const mix = (v: number) => { h = Math.imul(h ^ v, 0x9e3779b1); h ^= h >>> 15; };
const num = (v: number | null | undefined) => {
  f[0] = typeof v === 'number' ? v + 0 : -1e308; // `+ 0` folds -0 into 0
  if (Number.isNaN(f[0])) { mix(0x7ff80000); return; }
  mix(u[0]); mix(u[1]);
};
const str = (s: string | null | undefined) => { if (s) for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i)); mix(0x1f); };

/**
 * Covers motion, race flow, RNG and entities. Private `ext`/`data` bags are left out on purpose:
 * any divergence there that matters reaches these fields.
 */
export function hashSim(sim: SimApi, version = HASH_VERSION): number {
  h = 0x2545f491;
  num(sim.tick);
  for (const v of sim.rng.getState()) mix(v | 0);
  const st = sim.status;
  str(st.phase); num(st.clock); num(st.countdown);
  for (const o of st.order ?? []) mix(o);
  for (const k of sim.karts) {
    num(k.pos.x); num(k.pos.y); num(k.pos.z); num(k.vel.x); num(k.vel.y); num(k.vel.z);
    num(k.heading); num(k.speed); num(k.yawRate); str(k.mode);
    num(k.drift?.charge); num(k.drift?.level); num(k.boost?.time); num(k.slipstream);
    num(k.coins); num(k.s); num(k.respawnTime);
    num(k.progress?.distance); num(k.progress?.lap); num(k.progress?.place); num(k.progress?.finishTime);
    for (const it of k.items ?? []) { str(it?.id); num(it?.count); }
    for (const e of k.effects ?? []) { str(e.kind); num(e.time); }
  }
  if (version < 2) {
    mix(sim.entities.length);
    for (const e of sim.entities) { mix(e.id * 2 + (e.active ? 1 : 0)); num(e.pos.x); num(e.pos.y); num(e.pos.z); }
  } else {
    // Ids are left out because skipped entities shift the numbering of later ones.
    let n = 0;
    for (const e of sim.entities) {
      if (isTransient(e)) continue;
      n++; mix(e.type.length * 64 + (e.owner + 1) * 2 + (e.active ? 1 : 0)); num(e.pos.x); num(e.pos.y); num(e.pos.z);
    }
    mix(n);
  }
  mix(h >>> 16); mix((h * 7) | 1);
  return h >>> 0;
}
export const hex = (v: number) => (v >>> 0).toString(16).padStart(8, '0');
