import type { View } from './atlas';
import type { Mesh } from './kit';
import type { Hull, Wheel } from './hull';

export type Rect = [number, number, number, number];
/** Depth in from each end covered by alternate markings. */
export const ALT_REACH = 0.95;

export interface Cabin {
  /** 0 car, 1 bus, 2 van */
  kind: number;
  halfW: number;
  /** z of dashboard, front seatbacks, rear seatbacks, cabin end. */
  dash: number; seat: number; rear: number; end: number;
  belt: number; roof: number;
  /** Car: privacy tint behind the B pillar. Bus: seat pitch. */
  extra?: number;
  /** Bus: floor of the upper deck (0 = none) and of the lower deck. */
  deck2?: number; floor?: number;
}

export interface Views {
  /** Strip views: u = s along the flank and continues around nose and tail; v = y. */
  side: View; left: View;
  both(fn: (v: View) => void): void;
  /** The same strips in end coordinates: u runs around the half perimeter from that end's centreline. */
  front: View; rear: View;
  /** Top projection: u = s, v = |x|. */
  top: View;
  /** End-view u of a flank point d metres in from that end. */
  fu(d: number): number;
}

/** Unwrapping of the half perimeter: flank points keep sigma = s; ends extend past 0 and L. */
export class Wrap {
  cx: number; arc: number; off: number;
  constructor(readonly L: number, hw: number, readonly r: number) {
    this.cx = hw - r; this.arc = (r * Math.PI) / 2; this.off = r - (this.cx + this.arc);
  }
}
export interface ModelDef {
  id: string;
  L: number; W: number; H: number;
  wheels: Wheel[];
  twoWheeler?: boolean;
  hull?: Hull;
  ppm?: number;
  asym?: boolean;
  /** Corner radius used to unwrap the body, and depth of the unwrapped zone. */
  wrapR?: number;
  /** s range of the top view; normal.y above which the top view is used (tub, cabin). */
  topRange?: [number, number];
  topCut?: number; cabCut?: number;
  band?: [number, number];
  cabin?: Cabin;
  /** Dark trim shown as grille, in front end coordinates. */
  grille?: Rect; grilleStyle?: number;
  /** Vent in rear end coordinates. */
  vent?: Rect;
  /** Dark trim below this height is matte; above, gloss black. */
  matte?: number;
  pivot?: number;
  /** Doorways on the left flank in (s, y); they open with `doors`. */
  doorways?: Rect[];
  lampGain?: number;
  /** Flank character line: [height at nose, rise per metre, strength]. */
  crease?: Rect;
  /** Tilts the top projection of an upright rear window: u = s + (H - y) * backShear. */
  backShear?: number;
  /** Rear lamp layout: [height below which red lenses are unlit reflectors, centre u and half width of the brake zone]; a negative half width centres the zone on a height. */
  tailZone?: [number, number, number];
  /** Heights of the head and tail lamps for distant light points. */
  lampY?: [number, number];
  /** Lettering painted into the body: [plane (0 mirrored bonnet, 1 rear, 2 flanks, 3 front, 4 right, 5 left), centre u, centre v, width, height, style]. */
  lettering?: [number, number, number, number, number, number][];
  /** Extra night brightness of thin tail lamps, for the base and alternate markings. */
  tailBoost?: [number, number];
  /** Paint range used in place of the class's own. */
  livery?: 'lorry';
  /** Share of instances showing the `extra` geometry group; the rest show `alt`. */
  variants?: number;
  /** Boxes standing in for separate bodywork on the distant level: centre, size, group. */
  cargo?: [number, number, number, number, number, number, number][];
  /** Centres of the right head and tail lamps, for the base and alternate markings. */
  lampAt?: [[number, number, number], [number, number, number]][];
  /** Lit centre and radii of each lamp in end coordinates: head, tail, then the alternate pair. */
  lampCore?: Rect[];
  /** The spare paint channels hold signed shut-line fields; 2 also draws police stripes in the shader. */
  fineSeams?: number;
  /** Window in the back wall of a short cab: [s of the wall, half width, bottom, top]. */
  backPane?: Rect;
  /** z and top height of a taxi roof sign. */
  roofFit?: [number, number];
  /** Second set of front and rear markings, chosen per instance. */
  alt?: { top?: number; grille?: Rect; grilleStyle?: number; tailZone?: [number, number, number]; lamps(v: Views): void };
  /** Openings modelled on the near level, for the base and alternate markings. */
  cuts?: [number[][], number[][]];
  /** Door shut lines along s and the height of the lower body edge. */
  panels?: [number, number, number, number];
  /** Windscreen and rear screen: [s at base, y at base, s at header, y at header]. */
  screens?: [Rect, Rect];
  /** Half width of the windscreen at its base. */
  screenW?: number;
  paint?(v: Views): void;
  build(m: Mesh, lod: number): void;
}
