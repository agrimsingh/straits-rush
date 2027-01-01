/** Hands the scattered stands of marina-night to the packed grandstand crowd. */
import type { RaceSession, WorldContext } from '../../../core/world-types';
import type { CrowdSim } from '../../../world/crowds/sim/crowd';
import { standsHooks, type StandCrowd, type StandsExtra, type StandsHost } from '../stands/hooks';
import { benches } from './benches';
import { seatAll } from './seat';

/** Bit of a spectator's kind that marks a seat. */
const SEATED = 1;
type Fans = CrowdSim['fans'];

export function loadLayer(ctx: WorldContext, race: RaceSession, dev: boolean) {
  let host: StandsHost | null = null, fans: Fans | null = null, taken: { from: number; mask: Uint8Array }[] = [], key = '';

  const extra: StandsExtra = {
    crowds(C, mix) {
      const out: (StandCrowd & { set: string })[] = [];
      taken = []; info.people = 0;
      if (!fans) return out;
      for (const B of benches) {
        const S = fans.sets.get(B.set);
        if (!S?.n) continue;
        const mask = new Uint8Array(S.n);
        for (let i = 0; i < S.n; i++) mask[i] = S.kind[i]! & SEATED;
        taken.push({ from: S.uid[0]!, mask });
        const mid = (B.s0 + B.s1) / 2;
        const list = seatAll(B, C, mix,
          (x, y, z) => race.track.project({ x, y, z }, mid).s,
          (s) => { const g = race.track.sampleAt(s - 25).center; return [g.x, g.z]; });
        for (const c of list) {
          info.people += c.people.length;
          out.push({ id: c.id, set: B.set, covered: c.covered, s0: c.s, s1: c.s, people: c.people, shown: () => S.visible && S.count > 0 });
        }
      }
      return out;
    },
    hides(uid) {
      for (const t of taken) if (t.mask[uid - t.from]) return true;
      return false;
    },
  };

  const sync = () => {
    const h = standsHooks.host ?? null, c = (globalThis as { __crowds?: { host?: { ctx: WorldContext; sim: CrowdSim } } }).__crowds?.host;
    fans = c && c.ctx === ctx ? c.sim.fans : null;
    let k = '';
    if (info.on && h && fans) for (const B of benches) { const S = fans.sets.get(B.set); if (S?.n) k += `${S.uid[0]},`; }
    if (h === host && k === key) return;
    const had = h === host && !!key;
    host = h; key = k;
    if (!k) { taken = []; info.people = 0; }
    if (k || had) host?.extend(k ? extra : null);
  };

  const info = {
    on: true, people: 0,
    set(on: boolean) { info.on = on; sync(); },
  };
  const W = globalThis as { __racenight?: unknown };
  if (dev) W.__racenight = info;
  sync();
  return {
    sync,
    dispose() {
      if (host && standsHooks.host === host && key) host.extend(null);
      host = null; fans = null; taken = []; key = '';
      if (W.__racenight === info) delete W.__racenight;
    },
  };
}
