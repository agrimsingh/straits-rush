/** Compact event storage: interned field lists and values, numbers as thousandths. */
import { check, isObj, isStr, unzig, Writer, zig, type Reader } from './codec';

type Obj = Record<string, any>;
const SMALL = 2 ** 30;
const isVec = (v: any) => isObj(v) && Object.keys(v).length === 3 && typeof v.x === 'number' && typeof v.y === 'number' && typeof v.z === 'number';
const milli = (v: number) => Math.round(v * 1000);
const fits = (v: number) => Math.abs(v) < SMALL;

/** Per value: tag in the low two bits. 0 number, 1 interned JSON, 2 vec3. */
export function writeEvents(w: Writer, events: { tick: number; body: Obj }[]) {
  const shapes = new Map<string, number>(), vals = new Map<string, number>(), b = new Writer();
  const intern = (m: Map<string, number>, v: unknown) => { const k = JSON.stringify(v); let i = m.get(k); if (i === undefined) m.set(k, (i = m.size)); return i; };
  let t = 0;
  for (const e of events) {
    b.uint(e.tick - t); t = e.tick;
    const keys = Object.keys(e.body);
    b.uint(intern(shapes, keys));
    for (const k of keys) {
      const v = e.body[k];
      if (typeof v === 'number' && fits(v)) b.uint(zig(milli(v)) * 4);
      else if (isVec(v) && fits(v.x) && fits(v.y) && fits(v.z)) { b.uint(2); b.int(milli(v.x)); b.int(milli(v.y)); b.int(milli(v.z)); }
      else b.uint(intern(vals, v) * 4 + 1);
    }
  }
  w.uint(events.length); w.json([...shapes.keys()].map((k) => JSON.parse(k))); w.json([...vals.keys()]); w.bytes(b.done());
}

export function readEvents(r: Reader, ticks: number): { tick: number; body: Obj }[] {
  const n = r.uint(r.left), shapes = r.json<string[][]>(), raw = r.json<string[]>();
  check(Array.isArray(shapes) && shapes.every((s) => Array.isArray(s) && s.includes('type') && s.every((k) => isStr(k) && k !== '__proto__')), 'bad event shapes');
  check(Array.isArray(raw) && raw.every((v) => typeof v === 'string'), 'bad event values');
  const out: { tick: number; body: Obj }[] = [];
  let t = 0;
  for (let i = 0; i < n; i++) {
    t += r.uint(ticks - t);
    const keys = shapes[r.uint()], body: Obj = {};
    check(keys, 'bad event');
    for (const k of keys) {
      const c = r.uint(), tag = c % 4;
      if (tag === 0) body[k] = unzig(c / 4) / 1000;
      else if (tag === 2) body[k] = { x: r.int() / 1000, y: r.int() / 1000, z: r.int() / 1000 };
      else {
        check(tag === 1 && raw[(c - 1) / 4] !== undefined, 'bad event value');
        try { body[k] = JSON.parse(raw[(c - 1) / 4]); } catch { check(false, 'bad event value'); }
      }
    }
    check(isStr(body.type), 'bad event');
    out.push({ tick: t, body });
  }
  r.finish();
  return out;
}
