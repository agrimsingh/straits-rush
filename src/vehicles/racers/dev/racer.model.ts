import { defineHeroDriver } from '../../hero/herodriver';

export default defineHeroDriver({
  id: 'dev',
  number: 28,
  build: { girth: 0.9, shoulders: 1, waist: 0.98, hips: 0.95, limbs: 0.96, muscle: 0.3, looseness: 0.35 },
  suit: {
    base: '#a92a70', panel: '#2d2a33', trim: '#cfa040', dark: '#352c38', stitch: '#d48aae', print: '#d8ccb4',
    pattern: 'retro', fabric: 'woven', jacket: '#d2c6ad', jacketTrim: '#c0903a', hardware: '#c9a45a', collar: 'high', belt: false, knees: false,
  },
  gloves: { base: '#2e2a2c', panel: '#9c2a6a', trim: '#cfa040' },
  boots: { base: '#34302f', panel: '#a92a70', trim: '#cfa040' },
  helmet: {
    shape: 'retro', base: '#b22c78', panel: '#d8ccb2', trim: '#d2a040', pattern: 'pinstripes', metallic: 0.5,
    visor: '#d8a440', mirror: 1, iridescence: 0.3, spoiler: 'none', pods: true, vents: 1,
  },
}, {
  style: { energy: 1.2, tempo: 1.15, headTurn: 1.1, idle: 1.3, gestures: { select: 'pointCollar', win: 'bow', hit: 'disbelief', cheer: 'wave', boost: 'whoop', trick: 'trickLean', throw: 'underarm', lose: 'shrug' } },
}, { asset: 'vehicles/hero/herodriver/dev-r1.bin', tune: { layered: true, saturation: 0.85 } });
