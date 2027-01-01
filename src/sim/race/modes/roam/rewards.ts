// Cosmetic unlocks earned in free roam. Nothing here changes how a kart drives.
import { hashSeed } from '../../rng';
import type { DistrictTotal } from './types';

export type RewardKind = 'livery' | 'paint' | 'horn' | 'trim';
export type RewardNeed =
  | { type: 'credits'; credits: number }
  | { type: 'district'; district: string }
  | { type: 'golds'; golds: number }
  | { type: 'cards'; cards: number };

export interface RewardDef {
  id: string;
  name: string;
  kind: RewardKind;
  need: RewardNeed;
  /** Colours in the shape vehicle liveries use. */
  livery?: { primary?: string; secondary?: string; trim?: string };
  /** Horn voice. */
  horn?: string;
}
export interface Reward extends RewardDef { unlocked: boolean; have: number; want: number }

const PAINTS: [string, string, string][] = [
  ['Kopi Roast', '#6b3f24', '#f1dcb8'], ['Pandan', '#4f9d5d', '#e8f3d6'], ['Chilli Crab', '#d8432b', '#ffd166'],
  ['Peranakan Teal', '#1f9e9a', '#f7c6d0'], ['Orchid', '#9b4dca', '#f3e5ff'], ['Monsoon', '#34507a', '#b8d4f0'],
  ['Mango', '#f5a623', '#fff1c9'], ['Bandung', '#e86a92', '#fff0f5'], ['Jade', '#0f7b62', '#d9b45b'], ['Harbour', '#1c6fb8', '#f4f4f0'],
];
const HORNS: [string, string][] = [['Ice Cream Chime', 'chime'], ['Bumboat Toot', 'toot'], ['Trishaw Bell', 'bell'], ['Night Bus Honk', 'honk']];

const SHOP: RewardDef[] = [
  { id: 'livery_kaya', name: 'Kaya Toast', kind: 'livery', need: { type: 'credits', credits: 300 }, livery: { primary: '#c98a3c', secondary: '#7a8f3a', trim: '#fff4dc' } },
  { id: 'livery_tiger', name: 'Tiger Stripe', kind: 'livery', need: { type: 'credits', credits: 800 }, livery: { primary: '#f07f1a', secondary: '#1d1d1f', trim: '#ffffff' } },
  { id: 'livery_neon', name: 'Neon Quay', kind: 'livery', need: { type: 'credits', credits: 1500 }, livery: { primary: '#1b1f3b', secondary: '#ff3fa4', trim: '#3ff2ff' } },
  { id: 'livery_lantern', name: 'Lantern Festival', kind: 'livery', need: { type: 'credits', credits: 2500 }, livery: { primary: '#b3202a', secondary: '#f2b632', trim: '#2a1a12' } },
  { id: 'livery_league', name: 'Straits League', kind: 'livery', need: { type: 'credits', credits: 4000 }, livery: { primary: '#f4f6f8', secondary: '#0e8f6e', trim: '#ffb21e' } },
];
const TRIMS: [string, string, number][] = [['Brass Trim', '#c9a227', 3], ['Chrome Trim', '#d8dee6', 8], ['Coral Trim', '#ff6f61', 15], ['Aurora Trim', '#5ef2c2', 25]];

/** The catalogue for one world's districts. */
export function rewardList(districts: Pick<DistrictTotal, 'id' | 'name' | 'errands' | 'collectibles'>[]): RewardDef[] {
  const out = [...SHOP];
  const live = districts.filter((d) => d.errands > 0).sort((a, b) => (a.id < b.id ? -1 : 1));
  const total = live.reduce((a, d) => a + d.errands, 0);
  live.forEach((d, i) => {
    const h = hashSeed(d.id), need: RewardNeed = { type: 'district', district: d.id };
    if (i % 3 === 2) { const [n, horn] = HORNS[Math.floor(i / 3) % HORNS.length]; out.push({ id: `horn_${d.id}`, name: `${n} (${d.name})`, kind: 'horn', need, horn }); }
    else { const [n, primary, secondary] = PAINTS[(h + i) % PAINTS.length]; out.push({ id: `paint_${d.id}`, name: `${n} (${d.name})`, kind: 'paint', need, livery: { primary, secondary } }); }
  });
  TRIMS.forEach(([name, trim, g], i) => {
    const golds = total >= 25 ? g : Math.max(1, Math.round((g / 25) * total * 0.8));
    if (total && !out.some((r) => r.need.type === 'golds' && r.need.golds === golds)) out.push({ id: `trim_${i}`, name, kind: 'trim', need: { type: 'golds', golds }, livery: { trim } });
  });
  const cards = districts.reduce((a, d) => a + d.collectibles, 0);
  if (cards) out.push({ id: 'livery_postcards', name: 'Postcard Collector', kind: 'livery', need: { type: 'cards', cards }, livery: { primary: '#f3e9d2', secondary: '#c8553d', trim: '#2d6a8a' } });
  return out;
}

export function rewardsFor(districts: DistrictTotal[], credits: number): Reward[] {
  const golds = districts.reduce((a, d) => a + d.gold, 0), cards = districts.reduce((a, d) => a + d.collected, 0);
  return rewardList(districts).map((r) => {
    const n = r.need;
    let have: number, want: number;
    switch (n.type) {
      case 'credits': have = credits; want = n.credits; break;
      case 'golds': have = golds; want = n.golds; break;
      case 'cards': have = cards; want = n.cards; break;
      case 'district': { const d = districts.find((x) => x.id === n.district)!; have = d.passed; want = d.errands; break; }
      default: { const x: never = n; throw new Error(`unknown need ${x}`); }
    }
    return { ...r, have: Math.min(have, want), want, unlocked: have >= want };
  });
}
