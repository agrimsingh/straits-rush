// Proving Ground course descriptions. Edit segments or append attachments here; builder.ts lists what
// attachments exist. buildGreybox({ extra: [...] }) layers more on top without editing this file.
import type { Attachment, CourseSpec, SegmentSpec } from './builder';

/** The original handling-only loop. `buildGreybox({ course: STAGE_A_COURSE })` still builds it. */

export const STAGE_A_COURSE: CourseSpec = {
  name: 'Proving Ground',
  origin: { x: 160, z: 170, heading: 0 },
  startLine: 100,
  halfWidth: 9,
  shoulder: 5,
  wallHeight: 2.5,
  baseY: 1,
  ease: 8,
  segments: [
    { id: 'straight', len: 296, close: true, halfWidth: 10, shoulder: 4 },
    { id: 't1', turn: 100, radius: 45, shoulder: [3, 7], shoulderSurface: 'sand' },
    { id: 'climb', len: 105 },
    { id: 'esses-l', turn: 65, radius: 35, shoulder: 4, shoulderSurface: 'dirt' },
    { id: 'esses-r', turn: -70, radius: 35, shoulder: 4, shoulderSurface: 'dirt' },
    { id: 'jump', len: 100, halfWidth: 10, shoulder: 3 },
    { id: 'carousel', turn: 185, radius: 32, halfWidth: 11, shoulder: [3, 4] },
    { id: 'plateau', len: 130, shoulder: 4 },
    { id: 'hairpin', turn: -160, radius: 25, halfWidth: 11, shoulder: [5, 3], shoulderSurface: 'sand' },
    { id: 'chute', len: 50, halfWidth: 8, shoulder: 1, shoulderSurface: 'dirt' },
    { id: 'kink', turn: -40, radius: 36, halfWidth: 8, shoulder: [3, 4] },
    { id: 'bypass', len: 20, halfWidth: 8, shoulder: [3, 4] },
    { id: 'meadow', turn: 130, radius: 34, halfWidth: 8, shoulder: [3, 5] },
    { id: 'bridge', len: 140, shoulder: 3, halfWidth: 10 },
    { id: 'link', turn: 50, radius: 50, shoulder: 4 },
    { id: 'home', len: 127, close: true, halfWidth: 10, shoulder: [8, 6], shoulderSurface: 'dirt' },
    { id: 'banked', turn: 100, radius: 46, bank: 14, halfWidth: 10, shoulder: [2, 3] },
  ],
  elevation: [
    { at: ['straight', -30], y: 20 },
    { at: ['climb', 'end'], y: 26 },
    { at: ['jump', 10], y: 28 },
    { at: ['jump', 'end'], y: 28 },
    { at: ['plateau', 40], y: 30 },
    { at: ['plateau', 100], y: 25.5 },
    { at: ['hairpin', 'end'], y: 24 },
    { at: ['chute', 'end'], y: 25 },
    { at: ['bridge', 88], y: 25 },
    { at: ['bridge', 105], y: 20.5 },
    { at: ['straight', 5], y: 20 },
  ],
  attachments: [
    { type: 'feature', id: 'start', kind: 'start', label: 'Start straight', from: ['straight', 100], to: ['straight', 'end'], approach: 6, offset: 4, speed: 0 },
    { type: 'coins', at: ['straight', 185], count: 5, offset: -2 },
    { type: 'coins', at: ['straight', -60], count: 4, offset: [2, 4] },
    { type: 'feature', id: 'sweeper', kind: 'corner', label: 'Opening sweeper', from: ['t1', 0], to: ['t1', 'end'] },
    { type: 'coins', at: ['t1', 32], count: 4, offset: [3, 5] },

    { type: 'hump', from: ['climb', 5], to: ['climb', 100], height: 2.4 },
    { type: 'feature', id: 'crest', kind: 'crest', label: 'Blind crest', from: ['climb', 5], to: ['climb', 100], approach: 35 },
    { type: 'coins', at: ['climb', 46], count: 4, offset: -3 },

    { type: 'feature', id: 'esses', kind: 'esses', label: 'Esses', from: ['esses-l', 0], to: ['esses-r', 'end'], approach: 40 },

    { type: 'kicker', id: 'kicker', label: 'Kicker ramp', at: ['jump', 30], width: 10, length: 10, height: 1.6, launch: 8.5, approach: 30 },

    { type: 'feature', id: 'carousel', kind: 'corner', label: 'Long carousel', from: ['carousel', 0], to: ['carousel', 'end'], approach: 40 },
    { type: 'coins', at: ['carousel', 45], count: 4, offset: 6 },

    { type: 'gap', id: 'ledge', label: 'Ledge drop', at: ['plateau', 55], drop: 4.5, lip: [1.2, 12] },

    { type: 'feature', id: 'hairpin', kind: 'hairpin', label: 'Tight hairpin', from: ['hairpin', 0], to: ['hairpin', 'end'], approach: 30 },

    { type: 'feature', id: 'chute', kind: 'walls', label: 'Walled chute', from: ['chute', 8], to: ['chute', 42], approach: 12 },
    { type: 'coins', at: ['chute', 18], count: 4, offset: [0, 2], spacing: 4 },

    { type: 'shortcut', id: 'shortcut', label: 'Meadow shortcut', from: ['kink', 5], to: ['bridge', 30], halfWidth: 6, surface: 'grass', paved: 12, coins: 4 },

    { type: 'gap', id: 'gap', label: 'Gap jump', at: ['bridge', 90], drop: 4.5, lip: [1.5, 14], gap: 8, launch: 8, flare: 3 },

    { type: 'feature', id: 'offroad', kind: 'offroad', label: 'Dirt run-off', from: ['home', 10], to: ['home', 45], approach: 25, offset: 8 },
    { type: 'open', from: ['home', 55], to: ['home', -15], sides: 'both', shoulder: 0 },
    { type: 'feature', id: 'open-edge', kind: 'gap', label: 'Open causeway (fall zone)', from: ['home', 55], to: ['home', -15], approach: 15, offset: -5 },
    { type: 'coins', at: ['home', 75], count: 3, offset: -7 },

    { type: 'feature', id: 'banked', kind: 'banked', label: 'Banked final corner', from: ['banked', 0], to: ['banked', 'end'] },
  ],
};

const seg = (id: string, o: Partial<SegmentSpec> = {}): SegmentSpec => ({ ...STAGE_A_COURSE.segments.find((s) => s.id === id)!, ...o });

// Side channel right of the road between two facing rideable walls 8 m apart. The outer wall leans
// into the line of the entry ramp.
const RIDE = 60, LANE = -15, OUT = LANE - 4, MOUTH = OUT - 6;

const STAGE_B: Attachment[] = [
  { type: 'widen', from: ['ride', 30], to: ['ride', 185], shoulderR: -MOUTH - 10, shoulderL: 2, shoulderSurface: 'kerb' },
  { type: 'kicker', id: 'wall-ramp', quiet: true, at: ['ride', RIDE], offset: OUT - 1.5, width: 6, length: 6, height: 1.2, launch: 8 },
  { type: 'wall', id: 'wall-ride', label: 'Wall ride', rideable: true, height: 8, from: ['ride', RIDE + 4], to: ['ride', RIDE + 62], offset: [[0, MOUTH], [20, OUT], [58, OUT]], approach: 42, approachOffset: -9 },
  // Closes the pocket behind the outer wall.
  { type: 'wall', id: 'wall-ride-back', height: 8, from: ['ride', RIDE + 62], to: ['ride', RIDE + 72], offset: [[0, OUT], [10, MOUTH]] },
  { type: 'wall', id: 'wall-ride-inner', rideable: true, height: 8, from: ['ride', RIDE + 26], to: ['ride', RIDE + 96], offset: LANE + 4 },

  { type: 'pad', id: 'boost-1', at: ['ride', 40], offset: 2, width: 6 },
  { type: 'pad', id: 'boost-2', at: ['carousel', -12], offset: -4, width: 5 },
  { type: 'pad', id: 'boost-3', at: ['plateau', 15], offset: 3, width: 5 },
  { type: 'pad', id: 'boost-4', at: ['glide', 8], width: 8, length: 6 },
  { type: 'pad', id: 'boost-5', at: ['sweep', 185], offset: -3, width: 5 },

  // The floor continues beyond a short void so shallow and steep glide models both land.
  { type: 'glide', id: 'glide', label: 'Glide crossing', at: ['glide', 55], drop: 12, gap: 45, lip: [1, 12], launch: 5, flare: 7, runout: 210 },
  { type: 'coins', at: ['glide', 230], count: 4, offset: 0 },

  { type: 'rail', id: 'rails', label: 'Twin rails', from: ['sweep', 20], to: ['sweep', 140], offset: 9.5, height: 1.4, entry: 0.2, exit: 0.8 },
  { type: 'rail', from: ['sweep', 20], to: ['sweep', 140], offset: 15.5, height: 1.4, entry: 0.2, exit: 0.8 },

  { type: 'water', id: 'water', label: 'Canal', from: ['canal', 50], to: ['canal', -110], depth: 2, slope: 35 },
  { type: 'pad', id: 'boost', label: 'Boost pads', at: ['canal', -20], width: 6 },
  { type: 'coins', at: ['canal', 120], count: 4, offset: -3 },
];

/**
 * The default Proving Ground. Stage A sections keep their geometry; a wall-ride straight is spliced in
 * after the first corner and a glide, rail and canal loop is added after the gap jump.
 */
export const COURSE: CourseSpec = {
  ...STAGE_A_COURSE,
  segments: [
    ...STAGE_A_COURSE.segments.slice(0, 2).map((s) => (s.id === 'straight' ? seg('straight', { len: 322.8, close: false }) : s)),
    { id: 'ride', len: 200, halfWidth: 10, shoulder: 3 },
    ...STAGE_A_COURSE.segments.slice(2, 14),
    { id: 'overlook', turn: -50, radius: 45, shoulder: 4 },
    { id: 'glide', len: 310, halfWidth: 10, shoulder: 3 },
    { id: 'sweep', turn: 190, radius: 75, halfWidth: 10, shoulder: [9, 4], shoulderSurface: 'kerb' },
    { id: 'canal', len: 290, close: true, halfWidth: 10, shoulder: 3 },
    { id: 'link', turn: -90, radius: 50, shoulder: 4 },
    seg('home', { len: 128 }),
    seg('banked'),
  ],
  // Stage A heights raised 12 m to pay for the glide.
  elevation: [
    { at: ['straight', -30], y: 20 },
    { at: ['ride', 0], y: 24 },
    { at: ['ride', 'end'], y: 30, linear: true },
    { at: ['jump', 10], y: 40 },
    { at: ['jump', 'end'], y: 40 },
    { at: ['plateau', 40], y: 42 },
    { at: ['plateau', 100], y: 37.5 },
    { at: ['hairpin', 'end'], y: 36 },
    { at: ['chute', 'end'], y: 37 },
    { at: ['bridge', 88], y: 37 },
    { at: ['bridge', 105], y: 32.5 },
    { at: ['glide', 280], y: 20.5 },
    { at: ['home', 0], y: 20.3 },
    { at: ['straight', 5], y: 20 },
  ],
  attachments: [
    // The causeway leg is longer here; keep the open stretch its original length.
    ...STAGE_A_COURSE.attachments.map((a): Attachment => ((a.type === 'open' || (a.type === 'feature' && a.id === 'open-edge')) ? { ...a, to: ['home', 115] } : a)),
    ...STAGE_B,
  ],
};
