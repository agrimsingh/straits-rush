import { KEY_META, type KeyMeta } from './meta';

export type Scalar = number | boolean | string;
type Node = Record<string | number, unknown>;
export type Path = (string | number)[];
export type Slot = 'A' | 'B';

export interface Control {
  /** Dotted id, e.g. `drift.chargeThresholds.1`. */
  id: string;
  path: Path;
  /** Top-level section. */
  section: string;
  /** Nested groups between the section and the leaf, dot-joined. */
  group: string;
  label: string;
  kind: 'number' | 'boolean' | 'flag' | 'string';
  def: Scalar;
  min: number;
  max: number;
  step: number;
  unit: string;
  help: string;
  haystack: string;
}

export interface KeyValueStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export interface ImportResult {
  applied: number;
  unknown: string[];
  invalid: string[];
  error?: string;
}

export const STORAGE_KEY = 'greybox-tuner.v1';

const isObj = (v: unknown): v is Node => typeof v === 'object' && v !== null;
const isScalar = (v: unknown): v is Scalar => typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string';
const has = (o: Node, k: string | number) => Object.prototype.hasOwnProperty.call(o, k);
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function niceCeil(v: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
}

function decimals(v: number): number {
  const s = String(v);
  const e = /e-(\d+)$/.exec(s);
  if (e) return Number(e[1]) + (s.split('e')[0].split('.')[1]?.length ?? 0);
  return Math.min(8, s.split('.')[1]?.length ?? 0);
}

const COUNT_NAME = /(Count$|Steps$|Samples$|^maxTicks|count$|^num[A-Z]|Level$|rivals|laps|^max$|coinLoss|wallLoss|recoverLoss)/;

export function inferRange(def: number, key: string): { min: number; max: number; step: number; unit: string } {
  const a = Math.abs(def);
  const isInt = Number.isInteger(def) && COUNT_NAME.test(key);
  let min: number;
  let max: number;
  let unit = '';
  if (/(DegPerSec|DegS)$/.test(key)) unit = '°/s';
  else if (/Deg$/.test(key)) unit = '°';
  else if (/Ms$/.test(key)) unit = 'ms';
  else if (/(Time|Duration|Durations|Seconds|Window|Grace|Interval)$/.test(key)) unit = 's';
  else if (/(Mult|Scale|Factor)$/.test(key)) unit = '×';
  else if (/Hz$/.test(key)) unit = 'Hz';

  if (a === 0) [min, max] = [-1, 1];
  else if (/Mult$/.test(key) && def >= 0.8 && def <= 2) [min, max] = [Math.min(0.8, def), Math.max(2, niceCeil(def * 1.5))];
  else if (def > 0 && a < 1 && /(Frac|frac|Weight|Influence|Chance|Prob|deadzone|Deadzone|Threshold)$|^deadzone$/.test(key)) [min, max] = [0, 1];
  else {
    max = niceCeil(a * 3);
    min = def < 0 ? -max : 0;
    if (isInt && max < 10) max = 10;
  }
  if (isInt) return { min, max, step: 1, unit };
  let step = niceCeil((max - min) / 400);
  const d = decimals(def);
  // Keep the default reachable on the slider grid when that stays reasonable.
  if (d <= decimals(step) + 1) step = Math.min(step, Math.pow(10, -d));
  return { min: round(min), max: round(max), step: round(step), unit };
}

const round = (v: number, d = 10) => Number(v.toFixed(d));

export function snap(v: number, c: Pick<Control, 'step'>): number {
  return round(v, Math.min(8, decimals(c.step) + 1));
}

function isFlagKey(key: string, def: number): boolean {
  return (def === 0 || def === 1) && /^(enabled|enable|on|active)$|(Enabled|Enable)$/.test(key);
}

/** Expand any tuning tree into leaf controls. */
export function buildControls(defaults: object, meta: Record<string, KeyMeta> = KEY_META): Control[] {
  const out: Control[] = [];
  const walk = (node: Node, path: Path) => {
    const keys: (string | number)[] = Array.isArray(node) ? node.map((_, i) => i) : Object.keys(node);
    for (const k of keys) {
      const v = node[k];
      const p = [...path, k];
      if (isObj(v)) {
        walk(v, p);
        continue;
      }
      if (!isScalar(v)) continue;
      // Named key owning this leaf (the array's name for array elements).
      let n = p.length - 1;
      while (n > 0 && typeof p[n] === 'number') n--;
      const key = String(p[n]);
      const owner = p.slice(0, n + 1).join('.');
      const id = p.join('.');
      const mt: KeyMeta = meta[id] ?? meta[owner] ?? {};
      const idx = p.slice(n + 1).map((i) => `[${i}]`).join('');
      const c: Control = {
        id, path: p,
        section: p.length > 1 ? String(p[0]) : '(root)',
        group: p.slice(1, n).join('.'),
        label: key + idx,
        kind: typeof v === 'number' ? 'number' : typeof v === 'boolean' ? 'boolean' : 'string',
        def: v, min: 0, max: 1, step: 1,
        unit: mt.unit ?? '', help: mt.help ?? '',
        haystack: `${id} ${mt.help ?? ''}`.toLowerCase(),
      };
      if (typeof v === 'number') {
        if (mt.flag ?? isFlagKey(key, v)) c.kind = 'flag';
        else {
          const r = inferRange(v, key);
          c.min = Math.min(mt.min ?? r.min, v);
          c.max = Math.max(mt.max ?? r.max, v);
          c.step = mt.step ?? (mt.min !== undefined && mt.max !== undefined ? round(Math.min(niceCeil((c.max - c.min) / 400), Math.pow(10, -Math.min(decimals(v), 3)))) : r.step);
          c.unit = mt.unit ?? r.unit;
        }
      }
      out.push(c);
    }
  };
  walk(defaults as Node, []);
  return out;
}

export function matches(c: Control, query: string): boolean {
  const q = query.trim().toLowerCase();
  return !q || q.split(/\s+/).every((w) => c.haystack.includes(w));
}

/** JSON in the style of tuning.json: two-space indent, short scalar arrays on one line. */
export function formatJson(v: unknown, indent = ''): string {
  if (!isObj(v)) return JSON.stringify(v);
  const inner = indent + '  ';
  if (Array.isArray(v)) {
    if (!v.length) return '[]';
    if (v.every(isScalar)) return `[${v.map((x) => JSON.stringify(x)).join(', ')}]`;
    return `[\n${(v as unknown[]).map((x) => inner + formatJson(x, inner)).join(',\n')}\n${indent}]`;
  }
  const keys = Object.keys(v);
  if (!keys.length) return '{}';
  return `{\n${keys.map((k) => `${inner}${JSON.stringify(k)}: ${formatJson(v[k], inner)}`).join(',\n')}\n${indent}}`;
}

type Values = Record<string, Scalar>;

interface Saved {
  active: Slot;
  /** Only values that differ from the defaults, with the default they were made against. */
  slots: Record<Slot, Record<string, [Scalar, Scalar]>>;
}

export class TunerModel {
  readonly controls: Control[];
  active: Slot = 'A';
  private readonly byId = new Map<string, Control>();
  private readonly live: Node;
  private readonly defaults: Node;
  private slots: Record<Slot, Values>;
  private readonly listeners = new Set<(ids: string[]) => void>();

  constructor(live: object, defaults: object, private readonly store: KeyValueStore | null = null) {
    this.live = live as Node;
    this.defaults = clone(defaults) as Node;
    this.controls = buildControls(this.defaults);
    for (const c of this.controls) this.byId.set(c.id, c);
    const now = this.snapshot();
    this.slots = { A: now, B: { ...now } };
  }

  /** Restore saved edits. Returns how many differ from the defaults. */
  load(): number {
    try {
      const raw = this.store?.getItem(STORAGE_KEY);
      if (!raw) return 0;
      const saved = JSON.parse(raw) as Saved;
      if (!isObj(saved) || !isObj(saved.slots)) return 0;
      for (const s of ['A', 'B'] as const) {
        const vals = this.defaultValues();
        const diff = saved.slots[s];
        if (isObj(diff)) {
          for (const id of Object.keys(diff)) {
            const c = this.byId.get(id);
            const e = diff[id];
            // Drop edits made against a default that has since changed in the repo.
            if (c && Array.isArray(e) && e[1] === c.def && this.valid(c, e[0])) vals[id] = e[0];
          }
        }
        this.slots[s] = vals;
      }
      this.active = saved.active === 'B' ? 'B' : 'A';
      this.write(this.slots[this.active], false);
      return this.modifiedCount();
    } catch {
      return 0;
    }
  }

  save(): void {
    if (!this.store) return;
    this.slots[this.active] = this.snapshot();
    const diff = (v: Values) => {
      const d: Record<string, [Scalar, Scalar]> = {};
      for (const c of this.controls) if (v[c.id] !== c.def) d[c.id] = [v[c.id], c.def];
      return d;
    };
    const saved: Saved = { active: this.active, slots: { A: diff(this.slots.A), B: diff(this.slots.B) } };
    try {
      const empty = this.active === 'A' && !Object.keys(saved.slots.A).length && !Object.keys(saved.slots.B).length;
      if (empty) this.store.removeItem(STORAGE_KEY);
      else this.store.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      // Storage full or blocked: keep tuning in memory.
    }
  }

  onChange(fn: (ids: string[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  find(id: string): Control | undefined {
    return this.byId.get(id);
  }

  private parent(c: Control): Node {
    let n = this.live;
    for (let i = 0; i < c.path.length - 1; i++) n = n[c.path[i]] as Node;
    return n;
  }

  get(id: string): Scalar {
    const c = this.byId.get(id);
    if (!c) throw new Error(`Unknown tuning key ${id}`);
    return this.parent(c)[c.path[c.path.length - 1]] as Scalar;
  }

  private put(c: Control, v: Scalar): void {
    this.parent(c)[c.path[c.path.length - 1]] = v;
  }

  private valid(c: Control, v: unknown): v is Scalar {
    return typeof v === typeof c.def && (typeof v !== 'number' || Number.isFinite(v));
  }

  set(id: string, v: Scalar): boolean {
    const c = this.byId.get(id);
    if (!c || !this.valid(c, v)) return false;
    this.write({ [id]: v });
    return true;
  }

  isModified(id: string): boolean {
    return this.get(id) !== this.byId.get(id)!.def;
  }

  modifiedCount(section?: string): number {
    let n = 0;
    for (const c of this.controls) if ((!section || c.section === section) && this.get(c.id) !== c.def) n++;
    return n;
  }

  reset(id: string): void {
    const c = this.byId.get(id);
    if (c) this.write({ [id]: c.def });
  }

  resetAll(section?: string): void {
    this.write(this.defaultValues(section));
  }

  private defaultValues(section?: string): Values {
    const v: Values = {};
    for (const c of this.controls) if (!section || c.section === section) v[c.id] = c.def;
    return v;
  }

  private snapshot(): Values {
    const v: Values = {};
    for (const c of this.controls) v[c.id] = this.get(c.id);
    return v;
  }

  private write(vals: Values, persist = true): void {
    const ids: string[] = [];
    for (const id of Object.keys(vals)) {
      const c = this.byId.get(id)!;
      if (this.get(id) !== vals[id]) {
        this.put(c, vals[id]);
        ids.push(id);
      }
    }
    if (persist) this.save();
    for (const l of this.listeners) l(ids);
  }

  // ---- A/B

  get other(): Slot {
    return this.active === 'A' ? 'B' : 'A';
  }

  select(slot: Slot): void {
    if (slot === this.active) return;
    this.slots[this.active] = this.snapshot();
    this.active = slot;
    this.write(this.slots[slot]);
  }

  copyToOther(): void {
    this.slots[this.other] = this.snapshot();
    this.write({});
  }

  otherValue(id: string): Scalar {
    return this.slots[this.other][id];
  }

  diffCount(): number {
    return this.controls.filter((c) => this.get(c.id) !== this.otherValue(c.id)).length;
  }

  // ---- JSON

  exportJson(): string {
    return formatJson(this.live) + '\n';
  }

  /** Merge known keys. With `replace`, keys missing from the text return to their defaults. */
  importJson(text: string, replace = false): ImportResult {
    const res: ImportResult = { applied: 0, unknown: [], invalid: [] };
    let src: unknown;
    try {
      src = JSON.parse(text);
    } catch (e) {
      res.error = (e as Error).message;
      return res;
    }
    if (!isObj(src) || Array.isArray(src)) {
      res.error = 'Expected a JSON object';
      return res;
    }
    const vals: Values = replace ? this.defaultValues() : {};
    let accepted = 0;
    const walk = (s: Node, d: Node, path: Path) => {
      for (const k of Object.keys(s)) {
        const id = [...path, k].join('.');
        if (!has(d, k)) {
          res.unknown.push(id);
          continue;
        }
        const dv = d[k];
        const sv = s[k];
        if (isObj(dv)) {
          // Tier tables are indexed positionally, so keep their length.
          if (!isObj(sv) || Array.isArray(sv) !== Array.isArray(dv) || (Array.isArray(dv) && (sv as unknown as unknown[]).length !== dv.length)) {
            res.invalid.push(id);
            continue;
          }
          walk(sv, dv, [...path, k]);
          continue;
        }
        const c = this.byId.get(id);
        if (!c) continue;
        if (!this.valid(c, sv)) res.invalid.push(id);
        else {
          vals[id] = sv;
          accepted++;
        }
      }
    };
    walk(src, this.defaults, []);
    if (!accepted) {
      res.error = 'No known tuning keys found';
      return res;
    }
    for (const id of Object.keys(vals)) if (this.get(id) !== vals[id]) res.applied++;
    this.write(vals);
    return res;
  }
}
