// Straits View rebuilt from a run description, to check the core. `?bakedcore=1&without=lookdev-stretch-straitsview`.
import type { Arrow, Run } from './index';

const ahead: Arrow[] = ['sl', 's', 's'], turn: Arrow[] = ['sr', 'r', 'r'];

const straits: Run = {
  id: 'straitsview-check', track: 'skyline-glide', s0: 3890, s1: 4150,
  kerbs: [
    { s0: 3928, s1: 4094, side: 1, depth: 7, back: 'paving' },
    { s0: 3928, s1: 4045, side: -1, depth: 5, back: 'grass' },
  ],
  beds: [
    { s0: 3930, s1: 4062, side: 1, height: 0.85, depth: 2.2, spare: 1.2 },
    { s0: 3930, s1: 4062, side: 1, kind: 'broad', height: 0.7, offset: 2.5, depth: 1.2 },
    { s0: 3930, s1: 4062, side: -1, height: 0.95, depth: 2.2 },
    { s0: 3930, s1: 4062, side: -1, kind: 'broad', height: 0.7, offset: 2.5, depth: 1.2 },
  ],
  rows: [
    { s0: 3932, s1: 4062, side: 1 },
    { s0: 4066, s1: 4100, side: 1, offset: 5.2, lean: 3 },
    { s0: 3934, s1: 3978, side: -1, offset: 5, spacing: 10, height: [16, 18], width: 11.6, clear: 9.5, lean: 4, fit: false },
    { s0: 3981, s1: 4048, side: -1, offset: 2.6, bayOffset: 5.5, height: [13.5, 15.5], width: [9.6, 11], lean: 3.6, bayLean: 4, fit: false },
    { s0: 4050, s1: 4084, side: -1, offset: 5.5, height: [17, 19], width: [9.6, 11], clear: 10, lean: 4, fit: false },
    { s0: 4090, s1: 4112, side: -1, offset: 9, spacing: 11, height: [16, 18], width: 10, clear: 9, lean: 2, fit: false },
    { s0: 4012, s1: 4046, side: -1, offset: [6, 18], spacing: 9, height: [14, 16], width: 11, clear: 6.5, lean: 3, fit: false },
  ],
  road: {
    fade: [0, 14],
    lanes: [{ s0: 3932, s1: 4003, lanes: 3 }, { s0: 4019, s1: 4099, lanes: 3, approach: 4059 }],
    markings: [
      { kind: 'arrows', s: 3941, arrows: ahead }, { kind: 'arrows', s: 3978, arrows: ahead },
      ...[4023, 4039, 4054, 4071, 4085].map((s) => ({ kind: 'arrows' as const, s, arrows: turn })),
      { kind: 'stop', s: 4099 },
      { kind: 'crossing', s: 3930 },
      ...[3908.5, 3912.3, 3916.1].map((s) => ({ kind: 'line' as const, s, dash: [9, 3] as [number, number] })),
      { kind: 'line', s: 3905, color: 'yellow' },
      { kind: 'box', s0: 4003, s1: 4019 },
      { kind: 'rubber', s0: 4080, s1: 4155, d: -5 },
      { kind: 'world', s0: 4105, s1: 4151, o: [9.8, 407.1], dir: [-0.8415, -0.5402], pitch: 3.55, count: 4, from: [0, 0, 0, 25] },
    ],
  },
  crowds: {
    own: [{ s0: 3924, s1: 4062 }],
    bays: [{ s0: 3934, s1: 3946, side: 1 }, { s0: 3968, s1: 3984, side: 1 }, { s0: 3986, s1: 3998, side: -1 }, { s0: 4018, s1: 4030, side: 1 }, { s0: 4048, s1: 4060, side: 1 }],
  },
  dressing: {
    barriers: [
      { s0: 3890, s1: 3928, side: 'both' }, { s0: 4062, s1: 4090, side: 1 }, { s0: 4062, s1: 4150, side: -1 },
      { s0: 4090, s1: 4150, side: 1, style: 'heavy' }, { s0: 4045, s1: 4062, side: -1, style: 'heavy' },
    ],
    rumble: [{ s0: 4094, s1: 4146, side: -1 }],
    signs: [
      ...[4102, 4114, 4126, 4138].map((s) => ({ s, side: 1 as const, kind: 'chev-r' as const, back: 26 })),
      { s: 4001, side: -1, kind: 'chev-r', offset: 1.6, width: 2.6, height: 0.62 },
      { s: 3940, side: 1, kind: '150' }, { s: 3990, side: 1, kind: '100' }, { s: 4040, side: 1, kind: '50' },
    ],
    flags: [4070, 4092, 4114, 4136].map((s, i) => ({ s, side: -1 as const, i })),
    lamps: ([[3896, 1], [3936, 1], [3966, 1], [3983, -1], [4012, 1], [4042, 1], [4094, -1], [4134, 1]] as const).map(([s, side]) => ({ s, side })),
  },
  clear: { trees: [{ s0: 3928, s1: 4112, reach: 14 }], understory: [{ s0: 3928, s1: 4062, reach: 6 }] },
  cuts: [{ s0: 4044, s1: 4062, side: -1, reach: 1.5, layers: ['feature'] }],
};

export default straits;
