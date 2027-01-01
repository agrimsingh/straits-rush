// Lamp encoding shared by the generator, the view and tests. Pure.
import type { City } from '../kit/city';
import { signalRemaining, signalState, signalUntilGo } from '../kit/signal-timing';
import type { SignalController, SignalState } from '../kit/types';
import type { KitData } from './hero/kit';
import type { Face, Shape } from './legend';

/** Which aspect a lamp is. */
export const A_RED = 0, A_AMBER = 1, A_GREEN = 2, A_STOP = 3, A_WALK = 4, A_BEACON = 5, A_WAIT = 6, A_FAR = 7, A_STEADY = 8, A_COUNT = 9, A_SPILL = 10;
/** Glyph drawn on the lens. */
export const G_DISC = 0, G_RIGHT = 1, G_LEFT = 2, G_UP = 3, G_MAN_STOP = 4, G_MAN_WALK = 5, G_GLOBE = 6, G_BLOCK = 7, G_DIGIT = 8;

/** Linear LED colours: red, amber, signal green, warm white. */
export const LAMP_RGB: [number, number, number][] = [[1, 0.012, 0.004], [1, 0.36, 0.006], [0.0, 1, 0.5], [1, 0.8, 0.55], [0.01, 1, 0.3]];

export const STATE_CODE: Record<SignalState, number> = { red: 0, redAmber: 1, green: 2, amber: 3, walk: 4, flash: 5 };
export const BEACON_HZ = 0.9;
export const FLASH_HZ = 1.0;

/** Groups are numbered globally; slot 0 is unused so lamps without a group read 0. */
export interface Slots { base: Int32Array; count: number; list: { c: SignalController; g: number }[] }

export function slots(city: City): Slots {
  return city.memo('signals:slots', () => {
    const base = new Int32Array(city.data.signals.length), list: Slots['list'] = [];
    city.data.signals.forEach((c, i) => {
      base[i] = list.length + 1;
      for (let g = 0; g < c.groups.length; g++) list.push({ c, g });
    });
    return { base, count: list.length + 1, list };
  });
}

export function slotOf(city: City, c: number, g: number): number {
  const ctl = city.data.signals[c];
  return ctl && g >= 0 && g < ctl.groups.length ? slots(city).base[c] + g : 0;
}

/** State code per slot at time t, straight from the shared timing function. */
export function writeStates(s: Slots, t: number, out: Uint8Array | Uint8ClampedArray, stride = 4) {
  for (let i = 0; i < s.list.length; i++) {
    const { c, g } = s.list[i], st = signalState(c, g, t);
    out[(i + 1) * stride] = STATE_CODE[st];
    // pedestrian countdown in the second channel: seconds of walking left, or the last seconds of waiting
    if (c.groups[g].kind === 'pedestrian') {
      const left = Math.ceil(st === 'red' ? signalUntilGo(c, g, t) : st === 'flash' ? signalRemaining(c, g, t) : signalRemaining(c, g, t) + (c.groups[g].end - c.groups[g].start) * (1 - (c.groups[g].walkShare ?? 0.6)));
      out[(i + 1) * stride + 1] = left <= (st === 'red' ? 20 : 99) ? left : 0;
    }
  }
}

/** Blink phase shared by a crossing's beacons. */
export const blink = (t: number, hz: number, phase: number) => ((((t * hz + phase) % 1) + 1) % 1) < 0.55;

/** Whether an aspect is lit and in which colour (index into LAMP_RGB), or -1. Mirrors the lamp shader. */
export function litColour(aspect: number, state: SignalState, t = 0, phase = 0): number {
  switch (aspect) {
    case A_RED: return state === 'red' || state === 'redAmber' ? 0 : -1;
    case A_AMBER: return state === 'amber' || state === 'redAmber' ? 1 : -1;
    case A_GREEN: return state === 'green' ? 2 : -1;
    case A_STOP: return state === 'red' ? 0 : -1;
    case A_WALK: return state === 'walk' || (state === 'flash' && blink(t, FLASH_HZ, 0)) ? 4 : -1;
    case A_BEACON: return blink(t, BEACON_HZ, phase) ? 1 : -1;
    case A_WAIT: return state === 'red' ? 0 : -1;
    case A_FAR: return state === 'green' ? 2 : state === 'amber' ? 1 : 0;
    case A_STEADY: return 3;
  }
  return -1;
}

/** One custom-shaded quad. (rx, rz) is the unit axis toward the viewer's right. */
export interface Lamp { x: number; y: number; z: number; heading: number; r: number; slot: number; aspect: number; glyph: number; phase: number }

export const LAMP_STRIDE = 9;
export function packLamps(list: Lamp[]): Float32Array {
  const o = new Float32Array(list.length * LAMP_STRIDE);
  list.forEach((l, i) => o.set([l.x, l.y, l.z, l.heading, l.r, l.slot, l.aspect, l.glyph, l.phase], i * LAMP_STRIDE));
  return o;
}
export function unpackLamps(a: Float32Array): Lamp[] {
  const o: Lamp[] = [];
  for (let i = 0; i < a.length; i += LAMP_STRIDE) o.push({ x: a[i], y: a[i + 1], z: a[i + 2], heading: a[i + 3], r: a[i + 4], slot: a[i + 5], aspect: a[i + 6], glyph: a[i + 7], phase: a[i + 8] });
  return o;
}
/** Data handed from gen to the view. */
export interface TileFaces { lamps: Float32Array; faces?: FaceOut[]; kit?: KitData }
/** A sign face centred at (x, y, z), `w` wide and `t` tall. `g` is night brightness. */
export interface FaceOut { face: Face; x: number; y: number; z: number; h: number; w: number; t: number; s: Shape; g: number; /** detailed face with rounded outline and weathering; 1 is close-range resolution, 2 the citywide one */ hero?: 1 | 2; /** street light falling on the face: strength and side */ lit?: [number, number] }
