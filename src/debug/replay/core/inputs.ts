/** Change-encoded, bit-exact per-tick input streams. */
import { emptyInput, type InputFrame } from '../../../sim/types';
import { check, type Reader, type Writer } from './codec';

const AXES = ['throttle', 'brake', 'steer', 'pitch'] as const;
const BUTTONS = ['drift', 'item', 'lookBack', 'respawn'] as const;
const M_BUTTONS = 16, M_OFF = 32, M_FORCED = 64;
const Q = 1024;

export interface InputChange {
  /** Tick at which this input takes effect (applied before that tick runs). */
  tick: number;
  /** null releases a forced override. */
  input: InputFrame | null;
  /** Applied through sim.forced (after AI hooks) instead of sim.inputs. */
  forced: boolean;
}
export interface InputStream { kart: number; changes: InputChange[] }

export const copyInput = (i: Partial<InputFrame>, base: InputFrame = emptyInput()): InputFrame => {
  const o = { ...base };
  for (const a of AXES) if (i[a] !== undefined) o[a] = i[a]! + 0;
  for (const b of BUTTONS) if (i[b] !== undefined) o[b] = !!i[b];
  o.itemAim = i.itemAim ?? base.itemAim ?? 0;
  return o;
};
const bits = (i: InputFrame) => (i.drift ? 1 : 0) | (i.item ? 2 : 0) | (i.lookBack ? 4 : 0) | (i.respawn ? 8 : 0) | (((i.itemAim ?? 0) + 1) << 4);
const same = (a: InputFrame, b: Partial<InputFrame>) =>
  a.throttle === b.throttle && a.brake === b.brake && a.steer === b.steer && a.pitch === b.pitch && bits(a) === bits(b as InputFrame);

/** Round axes to a 1/1024 grid in place; such values cost 1-2 bytes each. */
export function quantizeInput(i: Partial<InputFrame>) {
  for (const a of AXES) if (i[a] !== undefined) i[a] = Math.round(i[a]! * Q) / Q + 0;
  return i;
}

function writeAxis(w: Writer, v: number) {
  const q = v * Q;
  if (Number.isInteger(q) && Math.abs(q) <= 64 * Q) w.uint(((q >= 0 ? q * 2 : -q * 2 - 1) + 1));
  else { w.uint(0); w.f64(v); }
}
function readAxis(r: Reader) {
  const c = r.uint(128 * Q + 1);
  if (c === 0) { const v = r.f64(); check(Number.isFinite(v), 'non-finite input'); return v; }
  const z = c - 1;
  return (z % 2 ? -(z + 1) / 2 : z / 2) / Q;
}

export function writeInputs(w: Writer, streams: InputStream[]) {
  w.uint(streams.length);
  for (const s of streams) {
    w.uint(s.kart); w.uint(s.changes.length);
    let prev = emptyInput(), t = 0;
    for (const c of s.changes) {
      w.uint(c.tick - t); t = c.tick;
      if (!c.input) { w.u8(M_OFF); continue; }
      let m = c.forced ? M_FORCED : 0;
      AXES.forEach((a, i) => { if (c.input![a] !== prev[a]) m |= 1 << i; });
      if (bits(c.input) !== bits(prev)) m |= M_BUTTONS;
      w.u8(m);
      AXES.forEach((a, i) => { if (m & (1 << i)) writeAxis(w, c.input![a]); });
      if (m & M_BUTTONS) w.u8(bits(c.input));
      prev = c.input;
    }
  }
}

export function readInputs(r: Reader, karts: number, ticks: number): InputStream[] {
  const out: InputStream[] = [];
  for (let n = r.uint(karts); n > 0; n--) {
    const kart = r.uint(karts - 1), count = r.uint(ticks + 1), changes: InputChange[] = [];
    let cur = emptyInput(), t = 0;
    for (let i = 0; i < count; i++) {
      t += r.uint(ticks - t);
      const m = r.u8();
      if (m === M_OFF) { changes.push({ tick: t, input: null, forced: true }); continue; }
      check(m < 128 && !(m & M_OFF), 'bad input mask');
      cur = { ...cur };
      AXES.forEach((a, j) => { if (m & (1 << j)) cur[a] = readAxis(r); });
      if (m & M_BUTTONS) {
        const b = r.u8(); check(b < 48, 'bad input buttons');
        BUTTONS.forEach((k, j) => (cur[k] = !!(b & (1 << j))));
        cur.itemAim = ((b >> 4) - 1) as -1 | 0 | 1;
      }
      changes.push({ tick: t, input: cur, forced: !!(m & M_FORCED) });
    }
    out.push({ kart, changes });
  }
  return out;
}

/** Appends only when the input differs from the previous tick's. */
export function pushInput(s: InputStream, tick: number, input: InputFrame | null, forced: boolean) {
  const last = s.changes[s.changes.length - 1];
  if (!input) { if (last?.input) s.changes.push({ tick, input: null, forced: true }); return; }
  if (last?.input && last.forced === forced && same(last.input, input)) return;
  const c = copyInput(input);
  for (const a of AXES) if (!Number.isFinite(c[a])) c[a] = 0;
  if (![-1, 0, 1].includes(c.itemAim as number)) c.itemAim = 0;
  s.changes.push({ tick, input: c, forced });
}

/** The change in effect at `tick`, or undefined before the first. */
export function inputAtTick(s: InputStream, tick: number): InputChange | undefined {
  let lo = -1, hi = s.changes.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s.changes[m].tick <= tick) lo = m; else hi = m - 1; }
  return s.changes[lo];
}
