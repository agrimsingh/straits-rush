import { defineHeroDriver } from '../../hero/herodriver';

export default defineHeroDriver({
  id: 'shufen',
  number: 9,
  sponsor: 'KILAT',
  build: { girth: 1.02, shoulders: 1.06, chest: 1.03, waist: 0.95, hips: 1, limbs: 1.06, bust: 0.45, muscle: 0.9, looseness: 0.25 },
  suit: {
    base: '#c6931c', panel: '#33363b', trim: '#d8d4c8', dark: '#2e3136', stitch: '#8a8a86', print: '#2e3136',
    pattern: 'chevron', fabric: 'perforated', collar: 'roll', collarColor: '#cfcbc2', belt: false,
  },
  gloves: { base: '#2b2d31', panel: '#b98a1c', trim: '#cfcbc2' },
  boots: { base: '#31343a', panel: '#c6931c', trim: '#cfcbc2' },
  helmet: {
    shape: 'low', base: '#cf9a1a', panel: '#2f3237', trim: '#d8d4c8', pattern: 'chevron', metallic: 0.1,
    visor: '#24272c', mirror: 0.25, iridescence: 0.1, spoiler: 'lip', spoilerColor: '#2f3237', ridge: true, vents: 3, scuffs: 0.8,
  },
}, {
  style: { energy: 1.1, tempo: 1.1, hunch: 0.06, gestures: { select: 'shoulderRoll', win: 'doubleFistPump', hit: 'wheelSlap', cheer: 'fistRaise', lose: 'wheelSlump', trick: 'trickSpread' } },
}, { asset: 'vehicles/hero/herodriver/shufen-r1.bin', tune: { raceLeather: true, lean: 0.06, round: 0.02, headPitch: 0.12, headDrop: 0.012, saturation: 0.92 } });
