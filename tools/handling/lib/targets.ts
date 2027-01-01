// Sanitised numeric handling targets. Only value, unit, tol and confidence are kept.

export type Confidence = 'high' | 'medium' | 'low';
export type TargetValue = number | number[] | [number, number][] | Record<string, number>;

export interface Target {
  value: TargetValue;
  unit: string;
  /** Absolute +/- half-width in the target's unit. */
  tol: number;
  confidence: Confidence;
}

export interface TargetSet {
  version: string;
  params: Record<string, Target>;
}

// FNV-1a hashes of reference-title tokens that must never reach the repo.
const DENIED_TOKENS = new Set([
  'd57aaf0b', '5595f010', '5d3c6fb9', 'a8c552bf', '82c894a9', 'a0d51666', '5d661721', '6621985', '3bfa0efd',
  '13943703', '9b002767', 'fccf6ab3', 'e093e6ba', '511cbd51', 'cf3f34fb', '789f3076', '56299123', '9cfb640f',
  'c60ecf85', 'ced2c937',
]);

function fnv(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

export function hasDeniedToken(name: string): boolean {
  const words = name
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const cands = [w, w.replace(/^\d+/, ''), w.replace(/\d+$/, ''), w.replace(/s$/, '')];
    if (i + 1 < words.length) cands.push(w + words[i + 1]);
    if (cands.some((c) => c && DENIED_TOKENS.has(fnv(c)))) return true;
  }
  return false;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function cleanValue(v: unknown): TargetValue | null {
  if (isNum(v)) return v;
  if (Array.isArray(v) && v.length) {
    if (v.every(isNum)) return v.slice();
    if (v.every((p) => Array.isArray(p) && p.length === 2 && p.every(isNum))) return v.map((p): [number, number] => [p[0], p[1]]);
    return null;
  }
  if (isObj(v)) {
    const out: Record<string, number> = {};
    for (const [k, x] of Object.entries(v)) {
      if (!isNum(x) || !/^[A-Za-z0-9_]+$/.test(k) || hasDeniedToken(k)) return null;
      out[k] = x;
    }
    return Object.keys(out).length ? out : null;
  }
  return null;
}

function cleanTol(tol: unknown, value: TargetValue): number | null {
  if (isNum(tol)) return Math.abs(tol);
  // Accept a percentage string such as "10%" for scalar targets.
  if (typeof tol === 'string' && /^-?[\d.]+%$/.test(tol.trim()) && isNum(value)) return Math.abs((value * parseFloat(tol)) / 100);
  if (Array.isArray(tol) && tol.length && tol.every(isNum)) return Math.max(...tol.map(Math.abs));
  return null;
}

function cleanUnit(u: unknown): string | null {
  if (typeof u !== 'string') return null;
  const s = u.trim();
  if (s.length > 48 || !/^[A-Za-z0-9%/^\-.,[\]²° ()@+]*$/.test(s) || hasDeniedToken(s)) return null;
  return s;
}

/** Collect `{key: entry}` from `{params}`, `{targets}`, the root, or nested groups. */
function collect(node: Record<string, unknown>, prefix: string, out: [string, Record<string, unknown>][]): void {
  for (const [k, v] of Object.entries(node)) {
    if (!isObj(v) || (!prefix && (k === 'meta' || k === 'sources' || k === 'notes'))) continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if ('value' in v) out.push([key, v]);
    else collect(v, key, out);
  }
}

export interface ImportResult {
  set: TargetSet;
  skipped: { key: string; reason: string }[];
}

export function sanitiseTargets(raw: unknown): ImportResult {
  if (!isObj(raw)) throw new Error('targets file must hold a JSON object');
  let root = isObj(raw.params) ? raw.params : isObj(raw.targets) ? raw.targets : raw;
  if (root === raw) {
    // Reference measurements, control layouts and test plans are never targets.
    const { reference: _r, layouts: _l, tests: _t, ...rest } = raw;
    root = rest;
  }
  const entries: [string, Record<string, unknown>][] = [];
  collect(root, '', entries);
  const params: Record<string, Target> = {};
  const skipped: ImportResult['skipped'] = [];
  for (const [key, e] of entries) {
    const skip = (reason: string) => skipped.push({ key, reason });
    if (!/^[A-Za-z0-9_.]+$/.test(key) || hasDeniedToken(key)) {
      skip('key is not an allowed identifier');
      continue;
    }
    const value = cleanValue(e.value);
    if (value === null) {
      skip('value is not purely numeric');
      continue;
    }
    const tol = cleanTol(e.tol ?? e.tolerance, value);
    if (tol === null) {
      skip('missing or unusable tol');
      continue;
    }
    const unit = cleanUnit(e.unit ?? '');
    if (unit === null) {
      skip('unusable unit');
      continue;
    }
    const c = typeof e.confidence === 'string' ? e.confidence.toLowerCase() : '';
    const confidence: Confidence = c === 'high' || c === 'medium' ? c : 'low';
    params[key] = { value, unit, tol, confidence };
  }
  const rawVersion = isObj(raw.meta) ? raw.meta.version : raw.version;
  const version = /^v?[0-9][0-9.]*$/.test(String(rawVersion ?? '')) ? String(rawVersion) : '0';
  return { set: { version, params }, skipped };
}

export interface Override {
  /** Replacement value, or a partial map for keyed targets. */
  value: TargetValue;
  reason: string;
  confidence?: Confidence;
}

/** Apply intentional deviations. The pure research values stay in targets.json. */
export function withOverrides(set: TargetSet, overrides: Record<string, Override>): TargetSet & { overridden: Record<string, string> } {
  const params = { ...set.params };
  const overridden: Record<string, string> = {};
  for (const [key, o] of Object.entries(overrides)) {
    const t = params[key];
    if (!t) continue;
    let value = o.value;
    if (isObj(value) && isObj(t.value)) value = { ...(t.value as Record<string, number>), ...(value as Record<string, number>) };
    params[key] = { ...t, value, confidence: o.confidence ?? t.confidence };
    const was = isObj(t.value) && isObj(o.value) ? JSON.stringify(Object.fromEntries(Object.keys(o.value).map((k) => [k, (t.value as Record<string, number>)[k]]))) : JSON.stringify(t.value);
    overridden[key] = `intentional override (spec ${was}): ${o.reason}`;
  }
  return { ...set, params, overridden };
}

/** One target per line keeps diffs readable. */
export function formatTargets(set: TargetSet): string {
  const lines = Object.entries(set.params).map(([k, t]) => `    ${JSON.stringify(k)}: ${JSON.stringify(t)}`);
  return `{\n  "version": ${JSON.stringify(set.version)},\n  "params": {\n${lines.join(',\n')}\n  }\n}\n`;
}
