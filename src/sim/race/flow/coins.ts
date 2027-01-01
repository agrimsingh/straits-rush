// Track coins. Personal coins are available to every racer; shared coins go to whoever arrives first.
import { COIN_GONE, SIM_DT, type KartSession, type KartState } from '../kart';
import FLOW from './tuning.json';
import type { Race } from '../types';

export type CoinMode = 'personal' | 'shared';
const C = FLOW.coins;

type Coins = KartSession['coins'];

/** Every racer gets every coin, so rich courses keep an even selection of whole lines up to a per-race budget. */
function thin(race: Race, coins: Coins): Coins {
  const budget = C.budget, total = coins.length * race.laps;
  if (total <= budget) return coins;
  const lines: Coins[] = [];
  for (const c of coins) {
    const l = lines[lines.length - 1], p = l?.[l.length - 1];
    if (p && Math.hypot(p.x - c.x, p.z - c.z) < C.lineGap) l.push(c); else lines.push([c]);
  }
  const keep = budget / total, out: Coins = [];
  let seen = 0;
  for (const l of lines) {
    if (out.length < (seen + l.length / 2) * keep) out.push(...l);
    seen += l.length;
  }
  return out;
}

export class CoinField {
  /** Seconds until each [racer][coin] returns; null when shared. */
  private own: Float64Array[] | null = null;
  private order: number[];
  /** Racer whose coins `session.coins[].respawn` and the mirrored entities show. */
  viewer = 0;

  constructor(private race: Race, mode: CoinMode, viewer: number, private give: (k: KartState) => void) {
    const s = race.session;
    if (mode === 'personal' && s.coinRespawn && race.mode !== 'clock_run' && s.coins.length) {
      s.coins = thin(race, s.coins);
      this.own = race.racers.map(() => new Float64Array(s.coins.length));
      this.viewer = viewer;
    }
    this.order = s.coins.map((_, i) => i).sort((a, b) => s.coins[a].x - s.coins[b].x);
  }

  get personal() { return this.own !== null; }

  /** Whether this racer can take the coin now. */
  available(racer: number, coin: number): boolean {
    return (this.own ? this.own[racer][coin] : this.race.session.coins[coin].respawn) <= 0;
  }

  show(racer: number) {
    if (!this.own?.[racer]) return;
    this.viewer = racer;
    this.publish();
  }

  private publish() {
    const cs = this.race.session.coins, o = this.own![this.viewer];
    for (let i = 0; i < cs.length; i++) cs[i].respawn = o[i];
  }

  step() {
    const { race } = this, s = race.session, cs = s.coins, rad = s.t.coins.radius, r2 = rad * rad;
    if (!this.own) {
      for (let i = 0; i < cs.length; i++) {
        const coin = cs[i];
        if (coin.respawn > 0) { if (coin.respawn < COIN_GONE) coin.respawn = Math.max(0, coin.respawn - SIM_DT); continue; }
        for (let j = 0; j < s.karts.length; j++) {
          const k = s.karts[j], dx = k.pos.x - coin.x;
          if (dx > rad || dx < -rad) continue;
          const dz = k.pos.z - coin.z;
          if (dz > rad || dz < -rad) continue;
          const dy = k.pos.y + 0.6 - coin.y;
          if (dx * dx + dy * dy + dz * dz > r2 || k.mode === 'recover' || k.mode === 'knocked' || race.racers[k.id].out) continue;
          coin.respawn = s.coinRespawn ? s.t.coins.respawn : COIN_GONE;
          this.give(k);
          break;
        }
      }
      return;
    }
    const ord = this.order;
    // The viewer goes last so effects that guess the collector from the latest event pick the viewer.
    for (let q = 1; q <= s.karts.length; q++) {
      const j = (this.viewer + q) % s.karts.length, o = this.own[j], k = s.karts[j];
      for (let i = 0; i < o.length; i++) if (o[i] > 0) o[i] = Math.max(0, o[i] - SIM_DT);
      if (k.mode === 'recover' || k.mode === 'knocked' || race.racers[j].out) continue;
      const x0 = k.pos.x - rad, x1 = k.pos.x + rad;
      let lo = 0, hi = ord.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (cs[ord[mid]].x < x0) lo = mid + 1; else hi = mid; }
      for (let n = lo; n < ord.length; n++) {
        const i = ord[n], coin = cs[i];
        if (coin.x > x1) break;
        if (o[i] > 0) continue;
        const dx = k.pos.x - coin.x, dy = k.pos.y + 0.6 - coin.y, dz = k.pos.z - coin.z;
        if (dx * dx + dy * dy + dz * dz > r2) continue;
        o[i] = s.t.coins.respawn;
        this.give(k);
      }
    }
    this.publish();
  }
}
