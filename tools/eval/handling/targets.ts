/** Target loading, class scaling and scoring. */
import fs from 'node:fs';
import path from 'node:path';

export type Pt = [number, number];
export interface Param {
  value: number | number[] | Pt[] | null;
  tol?: number | number[];
  /** Explicit limits; null leaves that side open. */
  min?: number | null;
  max?: number | null;
  unit?: string;
  confidence?: string;
  scale?: 'speed' | 'boost';
  note?: string;
}
export interface ClassSpec { speed?: number; boostGain?: number; yaw?: number; overrides?: Record<string, Partial<Param>>; note?: string }
export interface TargetFile { version?: string; classes?: Record<string, ClassSpec>; params: Record<string, Partial<Param>> }
export interface Band { target: number; lo: number; hi: number; confidence?: string }

/** Radius metrics follow their yaw-rate target unless a radius target is given explicitly. */
const RADIUS_OF: Record<string, string> = {
  'turn.gripRadius': 'turn.gripYawRate', 'drift.innerRadius': 'drift.innerYawRate', 'drift.softRadius': 'drift.softYawRate',
  'drift.neutralRadius': 'drift.neutralYawRate', 'drift.outerRadius': 'drift.outerYawRate',
};
const EXPERT: Record<string, string> = { 'drift.expertEntryMinSpeed': 'drift.entryMinSpeed', 'drift.expertHoldMinSpeed': 'drift.holdMinSpeed' };

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Accepts this tool's format, a bare `{ key: number | param }` map, or a research-style `{ meta, params }` file. */
export function normalizeTargets(raw: any): { file: TargetFile; imported: boolean } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('targets file must be a JSON object');
  const imported = !!raw.meta && !!raw.params;
  const src: Record<string, any> = raw.params ?? Object.fromEntries(Object.entries(raw).filter(([k]) => !['version', 'classes', 'description'].includes(k)));
  const classes: Record<string, ClassSpec> = JSON.parse(JSON.stringify(raw.classes ?? {}));
  const params: Record<string, Partial<Param>> = {};
  const setClass = (c: string, s: ClassSpec) => { classes[c] = { ...classes[c], ...s, overrides: { ...classes[c]?.overrides, ...s.overrides } }; };
  for (const [k, v0] of Object.entries(src)) {
    const v = v0 === null || isNum(v0) || Array.isArray(v0) ? { value: v0 } : v0;
    if (!v || typeof v !== 'object') throw new Error(`target '${k}' is malformed`);
    const value = 'value' in v ? v.value : v.target;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      if (k === 'speed.classMultiplier') for (const [c, m] of Object.entries(value)) if (isNum(m)) setClass(c, { speed: m });
      continue;
    }
    if (value !== undefined && value !== null && !(isNum(value) || Array.isArray(value))) {
      if (imported) continue;
      throw new Error(`target '${k}': value must be a number, a list or null`);
    }
    if (imported) {
      if (k in RADIUS_OF) continue;
      if (k === 'speed.expertBoostGainScale') { setClass('expert', { boostGain: value }); continue; }
      if (EXPERT[k]) { setClass('expert', { overrides: { [EXPERT[k]]: { value, tol: v.tol } } }); continue; }
    }
    const p: Partial<Param> = {};
    if (value !== undefined) p.value = value;
    for (const f of ['tol', 'min', 'max'] as const) if (v[f] !== undefined) (p as any)[f] = v[f];
    if (v.unit) p.unit = String(v.unit).replace('^', '');
    if (v.confidence) p.confidence = String(v.confidence);
    if (!imported) { if (v.scale) p.scale = v.scale; if (v.note) p.note = v.note; }
    params[k] = p;
  }
  return { file: { version: String(raw.version ?? raw.meta?.version ?? 'custom'), classes, params }, imported };
}

function mergeParam(a: Partial<Param> | undefined, b: Partial<Param>): Partial<Param> {
  const out = { ...a, ...b };
  const explicit = b.min !== undefined || b.max !== undefined;
  if (b.tol !== undefined && !explicit) { delete out.min; delete out.max; }
  if (!explicit && b.tol === undefined && isNum(b.value) && a && isNum(a.value)) {
    // Moving the target keeps the width of an explicit range.
    if (isNum(a.min)) out.min = a.min + b.value - a.value;
    if (isNum(a.max)) out.max = a.max + b.value - a.value;
  }
  return out;
}

/** Overlay `over` on `base`. With `onlyKnown`, keys the base doesn't measure are dropped. */
export function mergeTargets(base: TargetFile, over: TargetFile, onlyKnown = false): TargetFile {
  const out: TargetFile = JSON.parse(JSON.stringify(base));
  out.version = over.version;
  out.classes ??= {};
  for (const [k, p] of Object.entries(over.params)) {
    if (onlyKnown && !(k in out.params)) continue;
    out.params[k] = mergeParam(out.params[k], p);
  }
  for (const [c, spec] of Object.entries(over.classes ?? {})) {
    const prev = out.classes[c] ?? {};
    out.classes[c] = { ...prev, ...spec, overrides: { ...prev.overrides, ...spec.overrides } };
  }
  return out;
}

const read = (file: string) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new Error(`cannot read targets ${file}: ${(e as Error).message}`); } };

export function loadTargets(defaultFile: string, override?: string): { file: TargetFile; source: string } {
  const base = normalizeTargets(read(defaultFile)).file;
  if (!override) return { file: base, source: 'built-in' };
  const o = normalizeTargets(read(override));
  return { file: mergeTargets(base, o.file, o.imported), source: path.basename(override) };
}

/** Targets resolved for one speed class. */
export class Targets {
  readonly speedScale: number;
  readonly boostGain: number;
  readonly yawScale: number;
  readonly known: boolean;
  private over: Record<string, Partial<Param>>;

  constructor(readonly file: TargetFile, readonly cls = 'standard', readonly tolScale = 1) {
    const c = file.classes?.[cls];
    this.known = !!c;
    this.speedScale = c?.speed ?? 1; this.boostGain = c?.boostGain ?? 1; this.yawScale = c?.yaw ?? 1;
    this.over = c?.overrides ?? {};
  }

  private p(key: string) { const b = this.file.params[key]; return this.over[key] ? mergeParam(b, this.over[key]) : b; }

  band(key: string, i = 0): Band | null {
    const p = this.p(key);
    if (!p) {
      const y = RADIUS_OF[key] ? this.band(RADIUS_OF[key]) : null, v = y && this.band('speed.top');
      if (!y || !v) return null;
      const r = (deg: number) => v.target / ((deg * Math.PI) / 180);
      return { target: r(y.target), lo: Number.isFinite(y.hi) ? r(y.hi) : 0, hi: y.lo > 0 ? r(y.lo) : Infinity, confidence: y.confidence };
    }
    let value = Array.isArray(p.value) ? p.value[i] : p.value;
    if (!isNum(value)) return null;
    const tol = (Array.isArray(p.tol) ? p.tol[i] : p.tol) ?? Math.abs(value) * 0.1;
    let lo = p.min === null ? -Infinity : p.min ?? value - tol;
    let hi = p.max === null ? Infinity : p.max ?? value + tol;
    if (this.over[key]?.value === undefined) {
      if (p.scale === 'boost') { const mid = 1 + (value - 1) * this.boostGain; lo += mid - value; hi += mid - value; value = mid; }
      else {
        const f = p.scale === 'speed' ? this.speedScale : key in RADIUS_OF ? this.speedScale / this.yawScale : this.yawFor(key);
        value *= f; lo *= f; hi *= f;
      }
    }
    return { target: value, lo: value - (value - lo) * this.tolScale, hi: value + (hi - value) * this.tolScale, confidence: p.confidence };
  }

  private yawFor(key: string) { return /^(turn|drift)\..*Yaw/.test(key) ? this.yawScale : 1; }
  val(key: string, def: number, i = 0) { return this.band(key, i)?.target ?? def; }

  curve(key: string): { pts: Pt[]; tol: number; confidence?: string } | null {
    const p = this.p(key);
    if (!p || !Array.isArray(p.value) || !Array.isArray(p.value[0]) || (p.value[0] as number[]).length !== 2) return null;
    const f = this.yawFor(key);
    return { pts: (p.value as Pt[]).map(([x, y]) => [x, y * f]), tol: (isNum(p.tol) ? p.tol : 0.1) * this.tolScale * f, confidence: p.confidence };
  }
}
