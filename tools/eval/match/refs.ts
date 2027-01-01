// Reading and filtering the reference library index.
import fs from 'node:fs';
import path from 'node:path';
import { angleDiff, hasPose, refXZ } from './pose';

export const DEFAULT_REFS = '.cache/studio/internal/refs';

export interface RefRecord {
  id: string; file: string; subject: string; district?: string | null;
  lat?: number | null; lon?: number | null; x?: number | null; z?: number | null;
  bearingDeg?: number | null; eyeHeightM?: number | null; fovDeg?: number | null; pitchDeg?: number | null; rollDeg?: number | null;
  kind?: string; timeOfDay?: string | null; date?: string | null; poseConfidence?: string;
  source?: string; url?: string | null; author?: string | null; license?: string; licenseUrl?: string; attribution?: string;
  title?: string; tags?: string[]; poseNotes?: string; width?: number; height?: number;
  /** Index file the record came from (added on load). */
  batch?: string;
  [extra: string]: any;
}

const exists = (p: string) => { try { return fs.existsSync(p); } catch { return false; } };
export const looksHoldout = (p: string) => p.split(/[\\/]/).some((s) => /holdout|hold-out|held-out/i.test(s));

/** Resolve the library root. A holdout library is only reachable through an explicit --refs. */
export function resolveRoot(flag?: string, env: NodeJS.ProcessEnv = process.env): string {
  const root = path.resolve(flag || env.EVAL_REFS || DEFAULT_REFS);
  if (!flag) {
    const banned = () => new Error(`${root} looks like a holdout library; open it only with an explicit --refs path`);
    if (looksHoldout(root)) throw banned();
    if (exists(root) && looksHoldout(fs.realpathSync(root))) throw banned();
  }
  if (!exists(path.join(root, 'index'))) throw new Error(`no reference index at ${path.join(root, 'index')}; pass --refs DIR or set EVAL_REFS`);
  return root;
}

const rank = (r: RefRecord) => (r.poseConfidence === 'exact' ? 0 : r.poseConfidence === 'approx' ? 1 : 2);

/** All records from index/*.jsonl. On duplicate ids the better-posed record wins, then the first file. */
export function loadRefs(root: string, warn: (m: string) => void = () => {}, retryMs = 0): RefRecord[] {
  const dir = path.join(root, 'index'), out = new Map<string, RefRecord>();
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.jsonl') && !n.startsWith('.')).sort()) {
    const read = () => {
      let bad = 0; const recs: RefRecord[] = [];
      for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n')) {
        if (!line.trim()) continue;
        try { const r = JSON.parse(line); if (r && typeof r.id === 'string' && typeof r.file === 'string') recs.push(r); else bad++; } catch { bad++; }
      }
      return { bad, recs };
    };
    let got = read();
    // Another writer may be midway through rewriting this file.
    if (got.bad && retryMs) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, retryMs); got = read(); }
    const { bad } = got;
    for (const r of got.recs) {
      const rec = { ...r, subject: String(r.subject ?? ''), tags: Array.isArray(r.tags) ? r.tags : [], batch: f.slice(0, -6) };
      const prev = out.get(r.id);
      if (!prev || rank(rec) < rank(prev)) out.set(r.id, rec);
    }
    if (bad) warn(`${f}: skipped ${bad} malformed line(s)`);
  }
  return [...out.values()];
}

/** Absolute image path, refusing records that point outside the library. */
export function refPath(root: string, r: RefRecord): string {
  const base = path.resolve(root), p = path.resolve(base, r.file);
  if (!p.startsWith(base + path.sep)) throw new Error(`${r.id}: file '${r.file}' is outside the reference library`);
  if (exists(p) && looksHoldout(fs.realpathSync(p)) && !looksHoldout(fs.realpathSync(base))) throw new Error(`${r.id}: file '${r.file}' links into a holdout library`);
  return p;
}

export const isInternal = (r: RefRecord) => (r.tags ?? []).includes('internal-only');
export const groupOf = (r: RefRecord) => r.file.split('/')[0];

export function credit(r: RefRecord): string {
  if (r.attribution) return String(r.attribution);
  const title = r.title ? `"${String(r.title).replace(/\.(jpe?g|png|webp|tiff?)$/i, '')}" ` : '';
  return `${title}by ${r.author || 'unknown'}, ${r.license || 'license unknown'}${r.source ? `, via ${r.source}` : ''}`;
}

/** Short form that keeps author and licence visible when space is tight. */
export const shortCredit = (r: RefRecord) => `${r.license || 'license unknown'} · ${r.author || 'unknown'}${r.source ? ` · ${r.source}` : ''}`;

export interface RefFilter {
  id?: string[]; subject?: string[]; district?: string[]; kind?: string[]; confidence?: string[];
  tod?: string[]; source?: string[]; group?: string[]; batch?: string[]; tag?: string[];
  posed?: boolean; text?: string; near?: [number, number]; radius?: number; lookingAt?: [number, number];
  internal?: boolean;
}

const glob = (pat: string) => new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i');
const matcher = (vals?: string[]) => {
  if (!vals?.length) return () => true;
  const res = vals.map(glob);
  return (s: unknown) => res.some((re) => re.test(s == null ? 'none' : String(s)));
};

export function filterRefs(recs: RefRecord[], f: RefFilter): RefRecord[] {
  const m = { id: matcher(f.id), subject: matcher(f.subject), district: matcher(f.district), kind: matcher(f.kind), conf: matcher(f.confidence),
    tod: matcher(f.tod), source: matcher(f.source), group: matcher(f.group), batch: matcher(f.batch) };
  const tags = (f.tag ?? []).map(glob), text = f.text?.toLowerCase();
  const subj = (r: RefRecord) => m.subject(r.subject) || (r.tags ?? []).some((t) => t.startsWith('also-') && m.subject(t.slice(5)));
  const dist = new Map<RefRecord, number>();
  const res = recs.filter((r) => {
    if (!(m.id(r.id) && subj(r) && m.district(r.district) && m.kind(r.kind) && m.conf(r.poseConfidence ?? 'none') && m.tod(r.timeOfDay) && m.source(r.source) && m.group(groupOf(r)) && m.batch(r.batch))) return false;
    if (!tags.every((t) => (r.tags ?? []).some((x) => t.test(x)))) return false;
    if (f.posed !== undefined && hasPose(r) !== f.posed) return false;
    if (f.internal === false && isInternal(r)) return false;
    if (text && ![r.id, r.subject, r.title ?? '', ...(r.tags ?? [])].join(' ').toLowerCase().includes(text)) return false;
    const at = f.near ?? f.lookingAt;
    if (at) {
      const p = refXZ(r); if (!p) return false;
      const dx = at[0] - p[0], dz = at[1] - p[1], d = Math.hypot(dx, dz);
      if (d > (f.radius ?? (f.near ? 300 : Infinity))) return false;
      if (f.lookingAt && (!hasPose(r) || Math.abs(angleDiff((Math.atan2(dx, -dz) * 180) / Math.PI, r.bearingDeg!)) > r.fovDeg! / 2)) return false;
      dist.set(r, d);
    }
    return true;
  });
  const secondary = (r: RefRecord) => (f.subject?.length && !m.subject(r.subject) ? 1 : 0);
  return res.sort((a, b) => (dist.get(a) ?? 0) - (dist.get(b) ?? 0) || rank(a) - rank(b) || secondary(a) - secondary(b) || a.subject.localeCompare(b.subject) || a.id.localeCompare(b.id));
}

/** Keeps at most `n` records, taking turns across subjects so one subject doesn't fill the sample. */
export function spread(recs: RefRecord[], n: number): RefRecord[] {
  if (recs.length <= n) return recs;
  const by = new Map<string, RefRecord[]>();
  for (const r of recs) by.set(r.subject, [...(by.get(r.subject) ?? []), r]);
  const out: RefRecord[] = [];
  for (let i = 0; out.length < n; i++) for (const l of by.values()) if (l[i] && out.length < n) out.push(l[i]);
  return out;
}
