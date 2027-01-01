import type { Livery } from './catalog';

const KEY = 'vehicles.rewardLivery';
const SLOTS = ['primary', 'secondary', 'trim'] as const;
type Roam = { loadout?: () => { livery?: Partial<Livery> } | null };

function clean(l: unknown): Partial<Livery> {
  const out: Partial<Livery> = {};
  for (const k of SLOTS) { const c = (l as any)?.[k]; if (typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c)) out[k] = c; }
  return out;
}

/** Keeps the player's kart in the colours of equipped rewards, remembered between free-roam sessions. */
export class RewardPaint {
  private worn: Partial<Livery> = {};
  private wait = 0;
  constructor(private base: Livery, private roam: Roam | undefined, private paint: (l: Livery) => void) {
    try { this.worn = clean(JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}')); } catch { /* storage unavailable */ }
    if (!this.poll() && Object.keys(this.worn).length) paint({ ...base, ...this.worn });
  }
  update(dt: number) { if (this.roam?.loadout && (this.wait -= dt) <= 0) { this.wait = 0.5; this.poll(); } }
  private poll(): boolean {
    const l = this.roam?.loadout?.();
    if (!l) return false;
    const next = clean(l.livery);
    if (SLOTS.every((k) => next[k] === this.worn[k])) return false;
    this.worn = next;
    try { globalThis.localStorage?.setItem(KEY, JSON.stringify(next)); } catch { /* storage unavailable */ }
    this.paint({ ...this.base, ...next });
    return true;
  }
}
