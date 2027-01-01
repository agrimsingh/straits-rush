import type { Plan } from './build';
import { lawn } from './lawn';
import { park } from './park';
import { barge } from './river';

export const PLANS: Record<string, Plan> = {
  'skyline-glide': { glow: null, dress: { 'lawn-cut': lawn } },
  'river-run': { glow: null, dress: { 'barge-cut': barge } },
  'chinatown-sprint': { glow: { tint: [1.0, 0.9, 0.78], gain: 0.8 }, fill: 0.2, dress: { 'park-cut': park } },
};
