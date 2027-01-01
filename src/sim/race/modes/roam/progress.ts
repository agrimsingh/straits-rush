import { isNum, isObj, loadJson, saveJson, type ModeStore } from '../storage';
import type { Grade } from './types';

export interface ErrandSave {
  found: boolean; grade: Grade | null; best: number | null; tries: number;
  /** Best times under speed scales other than 1. */
  scaled?: Record<string, number>;
}
export interface RoamSave {
  errands: Record<string, ErrandSave>; collected: string[]; credits: number;
  /** Chosen reward per slot. */
  equipped?: Record<string, string>;
}

const count = (v: unknown) => (isNum(v) && v > 0 ? v : 0);
const fresh = (): RoamSave => ({ errands: Object.create(null), collected: [], credits: 0 });

function clean(d: unknown): RoamSave {
  const out = fresh();
  if (!isObj(d)) return out;
  if (isObj(d.errands)) for (const [id, s] of Object.entries(d.errands)) {
    if (!isObj(s)) continue;
    const e: ErrandSave = { found: s.found === true, grade: s.grade === 'gold' || s.grade === 'pass' ? s.grade : null, best: isNum(s.best) && s.best >= 0 ? s.best : null, tries: Math.floor(count(s.tries)) };
    if (isObj(s.scaled)) e.scaled = Object.fromEntries(Object.entries(s.scaled).filter((q): q is [string, number] => isNum(q[1]) && q[1] >= 0));
    out.errands[id] = e;
  }
  if (Array.isArray(d.collected)) out.collected = [...new Set(d.collected.filter((c): c is string => typeof c === 'string'))];
  out.credits = count(d.credits);
  if (isObj(d.equipped)) out.equipped = Object.fromEntries(Object.entries(d.equipped).filter((q): q is [string, string] => typeof q[1] === 'string'));
  return out;
}

/** Saved discoveries, grades and collectibles, one blob per world. */
export class RoamProgress {
  data: RoamSave;
  private key: string;
  constructor(private store: ModeStore, world: string) {
    this.key = `roam|${encodeURIComponent(world)}`;
    this.data = clean(loadJson<unknown>(store, this.key));
  }
  of(id: string): ErrandSave { return (this.data.errands[id] ??= { found: false, grade: null, best: null, tries: 0 }); }
  peek(id: string): ErrandSave | undefined { return Object.hasOwn(this.data.errands, id) ? this.data.errands[id] : undefined; }
  has(id: string) { return this.data.collected.includes(id); }
  best(s: ErrandSave, scale = ''): number | null { return scale ? (s.scaled?.[scale] ?? null) : s.best; }
  setBest(s: ErrandSave, v: number, scale = '') { if (scale) (s.scaled ??= {})[scale] = v; else s.best = v; }
  save() { saveJson(this.store, this.key, this.data); }
  reset() { this.data = fresh(); this.store.remove(this.key); }
}
