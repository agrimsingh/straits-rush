import type { HumanSpec } from './spec';

const LIGHT = '#b8bcc0', DARK = '#262c32', BEACON = '#d99a24';

/** Neutral league-reserve kit shared by the grid fillers. */
export function reserveKit(id: string, dark: boolean, build: HumanSpec['build']): HumanSpec {
  const [base, panel] = dark ? [DARK, LIGHT] : [LIGHT, DARK];
  return {
    id, lite: true, build, sponsor: 'LEAGUE',
    suit: { base, panel, trim: BEACON, dark: '#3a3f44', stitch: dark ? '#454b51' : '#9a9fa4', print: dark ? LIGHT : DARK, pattern: 'yoke', collarColor: DARK },
    gloves: { base: '#2a2e32', panel: '#7d8288', trim: BEACON },
    boots: { base: '#2a2e32', panel: LIGHT, trim: BEACON },
    helmet: { shape: 'classic', base, panel, trim: BEACON, pattern: 'centreStripe', visor: '#30363e', mirror: 0.4, metallic: 0, spoiler: 'none', vents: 1, brow: false },
  };
}
