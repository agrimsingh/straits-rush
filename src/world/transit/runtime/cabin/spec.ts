/** What differs between baked stock types. New types carry this in their glb; the C951's predates that and lives here. */
import { DOORS, type CarLayout } from '../../kit/stock';
import type { Seat } from '../../kit/train';

type V3 = [number, number, number];
type V4 = [number, number, number, number];

export interface CabinPart {
  name: string;
  /** Once per car, at each gangway end, or at each cab end. End modules are modelled at +z. */
  at: 'car' | 'end' | 'cab';
  /** cab: cars with a cab. middle: the others. inner: the two central cars. outer: the rest. */
  cars?: 'cab' | 'middle' | 'inner' | 'outer';
}

export interface CabinSpec {
  parts: CabinPart[];
  /** Car modules are modelled with the cab toward +z and turned round in the front half. */
  halves?: boolean;
  /** Colour scheme per car: cycling front to rear, or counting in from either end. */
  scheme: 'cycle' | 'inward';
  /** z of the centre poles in each car. */
  poles: number[];
  /** Passenger places per module: x, z, heading, seated. Absent keeps the procedural ones. */
  seats?: Record<string, V4[]>;
  /** How far from the centre line kept standing places at the car ends may be. */
  endStand?: number;
  colours: { seat: number[]; reserved?: number[]; grip?: number[] };
  lamp: { x: number; y: number; w: number; pitch: number; len: number; colour: V3 };
  /** Proxy box for reflections, narrower at seat height. */
  box: { x: number; y: number; z: number; seatX: number; seatY: number };
  /** Ceiling grille band: inner x, outer x, lowest y. */
  vent: V3;
  /** Door codes per side on the artwork sheet. */
  codes: number;
  /** Where the baked floor of a cab end stops; 0 when it meets the procedural one. */
  cabFloor: number;
  /** The driver's cab is behind a baked bulkhead. */
  closedCab?: boolean;
  numbers: string[];
  tune: {
    /** Light gain, reflection gain, glass reflection, contrast of the baked light. */
    gain: V4;
    /** White balance and lift of the ceiling. */
    tint: V4;
    endLift: number;
    /** Box of a recessed locker in the space of its module (x, y and z ranges), then its least light. */
    locker?: [number, number, number, number, number, number, number];
    /** Roughness, lamp glint, room reflection and planar mirror share of the floor. */
    floor?: V4;
    /** Roughness, reflection gain and lamp glint of the seats. */
    seat?: V3;
    /** Reflectance and opacity of the glass, each in the light and against the dark. */
    glass?: V4;
  };
  /** Cars drawn in full and in reduced detail. Absent follows the train's own choice. */
  lod?: { near: number; far: number };
  /** Selects the finishes written for later types. */
  legacy?: boolean;
}

export const C951_SPEC: CabinSpec = {
  parts: [
    { name: 'core', at: 'car' }, { name: 'glass', at: 'car' }, { name: 'end', at: 'end' }, { name: 'glass_end', at: 'end' },
    { name: 'perch', at: 'end', cars: 'cab' }, { name: 'chair', at: 'end', cars: 'middle' }, { name: 'cab', at: 'cab' },
  ],
  scheme: 'cycle',
  // only the two inner doorways of each car have a centre pole
  poles: [DOORS[1], DOORS[2]],
  // clear of the perches at the car ends
  endStand: 0.75,
  colours: { seat: [0xd0a050, 0xa6b874, 0x88aacb] },
  lamp: { x: 0.9, y: 2.26, w: 0.04, pitch: 1.425, len: 1.18, colour: [1.0, 0.97, 0.93] },
  box: { x: 1.52, y: 2.27, z: 14.0, seatX: 1.2, seatY: 0.92 },
  vent: [0.455, 0.705, 2.26],
  codes: 12,
  cabFloor: 10.65,
  numbers: ['90061', '90062', '90063'],
  tune: { gain: [1.08, 1.4, 1.15, 1.3], tint: [0.98, 1.0, 1.03, 0.5], endLift: 0.9 },
  legacy: true,
};

export const LEAF_PARTS = ['leaf0', 'leaf1', 'glass_leaf'];
export const specParts = (s: CabinSpec) => [...s.parts.map((p) => p.name), ...LEAF_PARTS, ...(s.lod ? ['core_far'] : [])];

/** Whether data read from an asset is complete enough to build from. */
export function validSpec(s: CabinSpec | undefined): s is CabinSpec {
  return !!s && Array.isArray(s.parts) && s.parts.some((p) => p.name === 'core') && s.parts.some((p) => p.name === 'glass')
    && Array.isArray(s.poles) && s.colours?.seat?.length === 3 && !!s.lamp && !!s.box && s.vent?.length === 3 && !!s.tune?.gain && !!s.tune.tint && s.codes > 0;
}

export type Placement = { car: number; turn: boolean };

function applies(p: CabinPart, layout: CarLayout[], i: number) {
  const inner = Math.min(i, layout.length - 1 - i) >= 2;
  switch (p.cars) {
    case undefined: return true;
    case 'cab': return !!layout[i].cab;
    case 'middle': return !layout[i].cab;
    case 'inner': return inner;
    case 'outer': return !inner;
    default: { const never: never = p.cars; return !!never && false; }
  }
}

/** Which modules make up each car. */
export function cabinLayout(layout: CarLayout[], s: CabinSpec = C951_SPEC): Record<string, Placement[]> {
  const out: Record<string, Placement[]> = Object.fromEntries(s.parts.map((p) => [p.name, []]));
  layout.forEach((c, car) => {
    const list = s.parts.filter((p) => applies(p, layout, car));
    for (const p of list) if (p.at === 'car') out[p.name].push({ car, turn: !!s.halves && car < layout.length / 2 - 0.5 });
    for (const e of [-1, 1]) for (const p of list) if (p.at === (c.cab === e ? 'cab' : 'end')) out[p.name].push({ car, turn: e < 0 });
  });
  return out;
}

export const cabinPoles = (layout: CarLayout[], s: CabinSpec = C951_SPEC) => layout.flatMap((c) => s.poles.map((z) => c.z + z));

/** Passenger places of the whole train, or null to keep the procedural ones `kept`. */
export function cabinSeats(layout: CarLayout[], s: CabinSpec, kept: Seat[] = []): Seat[] | null {
  if (!s.seats) {
    const lim = s.endStand;
    if (!lim) return null;
    return kept.map((q) => {
      const z = q.z - layout.reduce((a, c) => (Math.abs(c.z - q.z) < Math.abs(a - q.z) ? c.z : a), layout[0].z);
      return !q.seat && Math.abs(z) > 9.5 && Math.abs(q.x) > lim ? { ...q, x: Math.sign(q.x) * lim } : q;
    });
  }
  const out: Seat[] = [];
  for (const [k, list] of Object.entries(cabinLayout(layout, s))) for (const { car, turn } of list) for (const [x, z, h, sit] of s.seats[k] ?? []) {
    const d = turn ? -1 : 1;
    out.push({ x: x * d, z: layout[car].z + z * d, h: turn ? h + Math.PI : h, seat: !!sit });
  }
  return out;
}

/**
 * Detail of each car: 2 full, 1 reduced, 0 procedural. `near` is the train's detail range,
 * above 30 only while the camera rides aboard.
 */
export function cabinDetail(zs: number[], camZ: number, near: number, lod: { near: number; far: number }): number[] {
  const aboard = near > 30, full = aboard ? lod.near : Math.min(1, lod.near), far = aboard ? lod.far : near > 20 ? 1 : 0;
  const reach = aboard ? Infinity : near + 12;
  const order = zs.map((_, i) => i).filter((i) => Math.abs(zs[i] - camZ) < reach).sort((a, b) => Math.abs(zs[a] - camZ) - Math.abs(zs[b] - camZ));
  const out = zs.map(() => 0);
  order.forEach((i, k) => { out[i] = k < full ? 2 : k < full + far ? 1 : 0; });
  return out;
}
