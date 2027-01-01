// The single seam between the stage and kart visuals.
import { createCoinField, createKartFx, createKartView, TIER_COLORS, type CoinField, type KartFx, type KartView } from '../kartfx';

export type { CoinField, KartFx, KartView };

export interface KartVisuals {
  createKartView(variant: number): KartView;
  createKartFx(): KartFx;
  createCoinField(): CoinField;
  /** Colours of the three drift charge tiers, mirrored in the HUD. */
  tierColours?: readonly number[];
}

let visuals: KartVisuals = {
  createKartView: (v) => createKartView(v),
  createKartFx: () => createKartFx(),
  createCoinField: () => createCoinField(),
  tierColours: TIER_COLORS,
};

export function getKartVisuals(): KartVisuals {
  return visuals;
}

/** Lets a host supply its own kart visuals for stages mounted afterwards. */
export function setKartVisuals(v: KartVisuals): void {
  visuals = v;
}
