// Facts about Marina Meadows from the canopy survey, mapped footways and 2023 street photos.
export type XZ = [number, number];
export type TreeKind = 'rain' | 'avenue' | 'street' | 'young' | 'blossom';

/** Metres along the main route of skyline-glide. */
export const RANGE = { s0: 970, s1: 1310 };

/** Square of ground the stretch covers. */
export const AREA = { x0: 60, z0: 560, size: 290 };

/**
 * [x, z, kind, height, crown diameter]. Crowns found in the canopy survey stand where it puts them.
 * Filled verge positions are kept only on Marina Way, Bayfront Avenue and Central Boulevard, where photos show continuous rows.
 * The lone rain tree in the field stands under the circuit; it is moved to the nearest crown of its cluster clear of the track.
 */
export const TREES: [number, number, TreeKind, number, number][] = [
  [64.9, 710.9, 'young', 10.1, 5.5], [69.9, 703.4, 'young', 10.1, 5.5], [76.3, 693.2, 'young', 10.1, 5.5], [81.1, 685.5, 'blossom', 9.3, 5.5],
  [86.1, 678.1, 'young', 9.3, 5.5], [91, 699, 'rain', 12, 16], [92.7, 668, 'young', 9.7, 5.5], [97, 709, 'street', 13.6, 7.7],
  [97.5, 660.3, 'young', 9.3, 5.5], [102.3, 652.7, 'young', 8.9, 5.5], [108.8, 807.7, 'rain', 10.4, 14.1], [112.3, 637.5, 'young', 8.9, 5.5],
  [113, 797, 'street', 13.2, 8.4], [117.4, 629.9, 'young', 8.9, 5.5], [122.5, 622.5, 'blossom', 9.3, 5.5], [127.4, 614.9, 'young', 8.9, 5.5],
  [131, 578.2, 'young', 9.3, 5.5], [134.5, 605.1, 'young', 8.9, 5.5], [136.2, 570.7, 'young', 9.7, 5.5], [138.5, 597.7, 'young', 10.1, 5.5],
  [143.6, 590.2, 'blossom', 8.5, 5.5], [148.6, 582.6, 'young', 8.5, 5.5], [153.6, 575.1, 'young', 8.5, 5.5], [158.4, 567.4, 'young', 9.7, 5.5],
  [197, 833.4, 'street', 11.7, 8.2], [202, 825.9, 'street', 11.6, 8.3], [206.9, 818.3, 'street', 11.9, 8.7], [215.2, 805.8, 'street', 14.7, 18.4],
  [216.5, 835.7, 'avenue', 13, 11], [223.2, 565.6, 'street', 6.8, 5.1], [223.2, 825.7, 'avenue', 13.5, 11], [229.9, 815.6, 'avenue', 15.5, 11.4],
  [233.3, 572.1, 'rain', 8.7, 12.5], [233.8, 778.3, 'street', 11.8, 8.3], [238.2, 803.1, 'avenue', 14, 12.2], [242.7, 766.1, 'street', 10.8, 13.4],
  [245, 793.1, 'avenue', 15.3, 11.4], [247.2, 819.6, 'street', 11.4, 8.2], [247.3, 754.9, 'street', 10.5, 7.5], [251.6, 783, 'avenue', 15.2, 11],
  [252.1, 812.1, 'street', 11.7, 8.2], [252.2, 747.3, 'street', 10.5, 7.5], [256.3, 587.2, 'rain', 10.4, 14.3], [256.8, 804.3, 'street', 14.1, 9.5],
  [257.1, 739.7, 'street', 10.5, 7.5], [258.1, 772.9, 'avenue', 12.5, 11], [261.6, 796.7, 'street', 12.2, 7.7], [261.8, 731.9, 'street', 10.5, 7.5],
  [263, 603, 'street', 5.9, 5.2], [263.1, 765.2, 'avenue', 12.5, 11], [266.5, 789.1, 'street', 11.6, 8.3], [266.6, 724.3, 'street', 10.6, 8.8],
  [267.9, 757.5, 'avenue', 12.5, 11], [269.1, 595.1, 'rain', 11.2, 14.8], [271, 607, 'street', 7.4, 3], [271.4, 781.6, 'street', 12.9, 9.8],
  [272.9, 750, 'avenue', 12.5, 11], [273.2, 714.2, 'street', 10.5, 7.5], [276.3, 774.1, 'street', 11.7, 8.2], [277.2, 570.1, 'rain', 10.4, 14],
  [277.9, 742.4, 'avenue', 12.5, 11], [278.2, 706.6, 'street', 10.5, 7.5], [279, 611, 'street', 8.8, 7.8], [281.4, 766.7, 'street', 10.6, 9.3],
  [281.6, 603.4, 'rain', 8.5, 11.7], [282.6, 734.7, 'avenue', 12.5, 11], [286.2, 759, 'street', 10.5, 7.5], [287, 726.8, 'avenue', 12.5, 11],
  [287.3, 576.5, 'street', 11.6, 8.1], [288, 691.5, 'street', 10.5, 7.5], [291, 615, 'street', 10.1, 7.8], [291, 751.4, 'street', 10.5, 7.5],
  [291.6, 719, 'avenue', 12.5, 11], [293, 683.9, 'street', 10.8, 7.5], [296.1, 744, 'street', 10.5, 7.5], [296.5, 711.4, 'avenue', 12.5, 11],
  [297.9, 676.3, 'street', 10.5, 7.5], [299, 623, 'street', 9.2, 7.7], [300, 584.7, 'rain', 11.3, 16.8], [301.4, 703.8, 'avenue', 12.5, 11],
  [302.9, 668.8, 'street', 10.5, 7.5], [306.3, 696.2, 'avenue', 12.5, 11], [307, 631, 'rain', 9.1, 11.4], [307.8, 661.1, 'street', 10.5, 7.5],
  [309.5, 621.2, 'rain', 11.1, 15.7], [311.1, 688.6, 'avenue', 12.5, 11], [312.6, 592.9, 'rain', 8.4, 10.8], [312.6, 653.5, 'street', 10.5, 7.5],
  [315, 635, 'rain', 10.2, 11.5], [316.1, 681, 'avenue', 12.5, 11], [317.5, 645.9, 'street', 10.7, 7.5], [319.8, 627.4, 'rain', 8.4, 10.9],
  [321.5, 673.8, 'avenue', 12.5, 11], [322.5, 638.4, 'street', 10.5, 7.5], [322.7, 599.4, 'rain', 9.7, 13.3], [327.1, 666.6, 'avenue', 12.5, 11],
  [332.1, 659.1, 'avenue', 12.5, 12.1], [333, 633.8, 'avenue', 12.5, 11], [335.4, 607.4, 'rain', 10.5, 14.7], [337.1, 680.5, 'street', 10.5, 7.5],
  [338.6, 648.9, 'avenue', 12.5, 11], [342, 672.8, 'street', 11.2, 9.7], [343.6, 641.4, 'avenue', 12.5, 11], [197, 725, 'rain', 14, 22],
];

/** Covered walkways between Marina Way and the station exits. `geo` names the ones the city also draws. */
export const WALKS: { geo?: string; pts: XZ[] }[] = [
  { pts: [[61.4, 734.7], [64.2, 730.5], [112.6, 655], [164.8, 645.7]] },
  { geo: 'w435024009:0', pts: [[164.8, 645.7], [166.8, 658.4]] },
  { geo: 'w435024009:1', pts: [[164.8, 645.7], [162.4, 632.3], [141.4, 618.7]] },
  { geo: 'w435024009:2', pts: [[141.4, 618.7], [158.3, 584.1], [184.1, 543.1]] },
  { geo: 'w1091965918:0', pts: [[151.7, 648.1], [168.7, 735.1], [182.6, 732.6], [217.4, 756.4]] },
];

/** Centreline of Marina Way heading north, across the joins of its mapped edges. */
export const MARINA_WAY: XZ[] = [[52.22, 721.54], [98.6, 647.62], [124.62, 602.69], [129.84, 593.73], [169.07, 534.98]];

/** Marina One frontage on the drop-off lane: runs along the tower faces, heading north. */
export const FRONTAGE: [XZ, XZ][] = [[[84.9, 644.2], [96.1, 625.2]], [[72.2, 664.9], [83.2, 646.3]], [[60, 685], [72.2, 664.9]], [[49, 704], [60, 685]]];

/** Road hump across Marina Way. */
export const HUMPS: [XZ, XZ][] = [[[94.4, 640.9], [103.6, 646.3]]];

/** Marina Bay MRT Exit 2 canopy and deck, in its own rotated frame. */
const EXIT = { x: 215.95, z: 777.44, h: -0.5785, rect: [-15, -25, 12, 25] };
export function inExit(x: number, z: number, pad = 0) {
  const c = Math.cos(EXIT.h), s = Math.sin(EXIT.h), dx = x - EXIT.x, dz = z - EXIT.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c, r = EXIT.rect;
  return lx > r[0] - pad && lx < r[2] + pad && lz > r[1] - pad && lz < r[3] + pad;
}

/** Low beige enclosures on the lawn, [x, z, width, depth]. The mapped pair lies under the circuit, so they sit just clear of it. */
export const ENCLOSURES: [number, number, number, number][] = [[122, 641, 2.4, 7], [121, 668, 2.4, 6]];
