import { defineHeroDriver } from '../../hero/herodriver';

export default defineHeroDriver({
  id: 'nadia',
  number: 12,
  label: 'NADIA',
  sponsor: 'STRAITS',
  build: { girth: 0.98, shoulders: 0.97, chest: 1, waist: 0.94, hips: 1.04, limbs: 0.98, bust: 0.6, muscle: 0.25, neck: 0.92, looseness: 0.4 },
  suit: {
    base: '#1c8a50', panel: '#d6d4cc', trim: '#2a2f33', dark: '#33383c', stitch: '#c9c7bf', print: '#d8d6ce',
    pattern: 'verticals', fabric: 'woven', harness: 'diagonal', harnessColor: '#2d3236', collar: 'stand', collarColor: '#2d3236', belt: true,
  },
  gloves: { base: '#2b2f33', panel: '#1c7f4b', trim: '#c8c6be', twoFinger: true },
  boots: { base: '#187a46', panel: '#cfc9bf', trim: '#2a2f33' },
  helmet: {
    shape: 'angular', angularity: 1, base: '#1b8c52', panel: '#d8d6ce', trim: '#262b2f', pattern: 'waterline', metallic: 0.35,
    visor: '#3f9a6c', mirror: 0.95, iridescence: 0.35, spoiler: 'wing', carbonSpoiler: true, vents: 2, brow: true,
  },
}, {
  // Measured, economical movement.
  style: { energy: 1, tempo: 1.05, headTurn: 0.9, idle: 0.8, gestures: { select: 'visorTap', win: 'smallFistPump', cheer: 'fistPump', hit: 'headShake', throw: 'overarm', throwBack: 'lookBack', trick: 'trickLean', boost: 'tuck', lose: 'slump' } },
}, { asset: 'vehicles/hero/herodriver/nadia-r3.bin' });
