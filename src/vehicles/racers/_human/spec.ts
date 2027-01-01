/** Public description of a race-suited human. Everything is optional except `id`. */

export type SuitPattern = 'verticals' | 'chevron' | 'yoke' | 'sash' | 'blocks' | 'plain' | 'retro';
export type SuitFabric = 'woven' | 'leather' | 'perforated' | 'quilted';
export type HelmetShape = 'angular' | 'classic' | 'low' | 'retro';
export type HelmetPattern = 'waterline' | 'centreStripe' | 'pinstripes' | 'swoosh' | 'chevron' | 'twoTone' | 'plain';

export interface HumanSpec {
  id: string;
  /** Printed on the back and helmet; defaults to the catalog number. */
  number?: number;
  /** Short name printed on the suit and helmet. */
  label?: string;
  /** Invented sponsor word printed on the chest and brow. */
  sponsor?: string;
  build?: {
    /** Overall girth; light 0.9, medium 1, heavy 1.15. */
    girth?: number;
    /** Multipliers around 1. */
    shoulders?: number; chest?: number; waist?: number; hips?: number; limbs?: number; neck?: number;
    /** 0..1 shaping. */
    bust?: number; muscle?: number; belly?: number;
    /** How loose the suit sits, 0..1. */
    looseness?: number;
  };
  suit?: {
    base?: string; panel?: string; trim?: string;
    /** Dark stretch panels at the flanks, cuffs and underarms. */
    dark?: string;
    stitch?: string;
    /** Print colour on the base colour. */
    print?: string;
    pattern?: SuitPattern;
    fabric?: SuitFabric;
    /** Sleeves in the panel colour. */
    sleeves?: 'base' | 'panel' | 'split';
    knees?: boolean;
    belt?: boolean;
    harness?: 'none' | 'diagonal' | 'twin' | 'cross';
    harnessColor?: string;
    hardware?: string;
    collar?: 'stand' | 'high' | 'roll';
    collarColor?: string;
    /** Cropped jacket worn over the suit, in this colour. */
    jacket?: string;
    jacketTrim?: string;
  };
  /** `twoFinger`: pointing gestures extend index and middle finger together. */
  gloves?: { base?: string; panel?: string; trim?: string; twoFinger?: boolean };
  boots?: { base?: string; panel?: string; trim?: string; sole?: string };
  helmet?: {
    shape?: HelmetShape;
    scale?: number;
    /** Multipliers around 1. */
    width?: number; length?: number; height?: number;
    /** Chin bar projection, around 1. */
    chin?: number;
    /** 0 round .. 1 faceted planes. */
    angularity?: number;
    base?: string; panel?: string; trim?: string;
    pattern?: HelmetPattern;
    /** Paint: gloss 1 by default. */
    metallic?: number;
    matte?: boolean;
    visor?: string;
    /** 0 clear-smoked .. 1 mirror. */
    mirror?: number;
    iridescence?: number;
    spoiler?: 'none' | 'lip' | 'wing' | 'split';
    spoilerColor?: string;
    carbonSpoiler?: boolean;
    ridge?: boolean;
    /** Oversized round pivot housings on both sides. */
    pods?: boolean;
    /** 0..1 rubber marks low on the shell. */
    scuffs?: number;
    vents?: 0 | 1 | 2 | 3;
    /** Strip across the top of the visor carrying `sponsor`. */
    brow?: boolean;
  };
  seed?: number;
  /** Lighter mesh and a 512 atlas, for background racers. */
  lite?: boolean;
}
