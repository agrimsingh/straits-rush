import type { CrowdBuffer } from '../../../world/crowds/shared/contract';

export interface FigureInfo { id: string; kind: 'stand' | 'sit'; senior: boolean; sex: string; calm: string; hot: string; n: number; v: number; top?: number[]; /** Shared by the seated and standing entries of one individual. */ person?: string; /** Grandstand figure. */ stands?: boolean; /** Pixels per metre when it differs from the atlas. */ ppm?: number; /** Forward reach and height of forearms on a rail. */ reach?: number[] }

/** Optional control points for other spectator layers. */
export const trialHooks: {
  /** Calm (0) to hot (1) weight for this person, or undefined to keep the built-in choice. */
  hot?: (buf: CrowdBuffer, slot: number, figure: FigureInfo, time: number, dt: number) => number | undefined;
  /** True leaves this person to the wrapped renderer. */
  skip?: (buf: CrowdBuffer, slot: number) => boolean;
} = {};
