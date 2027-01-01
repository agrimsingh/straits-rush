// Planning and writing a blind A/B package.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { writeOut } from '../lib/args';
import { encodeAudio, encodeImage, encodeVideo, extOf, fitImage, imageSheet, kindOf, probe, readImage, requireFfmpeg, videoSheet, type Fit, type Kind, type Probe, type Size, type VideoTarget } from './media';

export type Side = 'one' | 'two';
export type Coin = () => boolean;
export const cryptoCoin: Coin = () => crypto.randomInt(2) === 1;

export interface KeyPair { id: string; name: string; kind: Kind; A: Side; B: Side; sources: { one: string; two: string; ref?: string } }
export interface Key { tool: 'ab'; version: 1; packId: string; created: string; mode: 'per-pair' | 'consistent'; labels: Record<Side, string>; dirs: Record<Side, string>; out: string; pairs: KeyPair[] }
export interface ManifestPair { id: string; kind: Kind; A: string; B: string; ref?: string; sheet?: string; size?: string; label?: string }
export interface Manifest { packId: string; pairs: ManifestPair[] }

export interface PackOpts {
  one: string; two: string; out: string; key: string; ref?: string;
  names?: [string, string]; consistent?: boolean; sheet?: boolean; vertical?: boolean; sheetOnly?: boolean;
  size?: Size; maxPx?: number; fit?: Fit; format?: 'png' | 'jpg'; crf?: number; trim?: boolean; mute?: boolean;
  keepNames?: boolean; keepOrder?: boolean; include?: string; exclude?: string; strict?: boolean; force?: boolean;
  skipOther?: boolean; redact?: string[]; title?: string; coin?: Coin;
}

export interface Planned { name: string; kind: Kind; one: string; two: string; ref?: string; p1: Probe; p2: Probe; pr?: Probe; warnings: string[] }
export interface Plan { pairs: Planned[]; warnings: string[] }

/** Absolute path with symlinks resolved as far as it exists. */
function real(p: string): string {
  p = path.resolve(p);
  if (fs.existsSync(p)) return fs.realpathSync(p);
  const d = path.dirname(p);
  return d === p ? p : path.join(real(d), path.basename(p));
}
export function inside(child: string, parent: string): boolean {
  const test = (c: string, p: string) => { const r = path.relative(p, c); return r === '' || (r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r)); };
  const fold = (s: string) => (process.platform === 'linux' ? s : s.toLowerCase());
  return test(fold(path.resolve(child)), fold(path.resolve(parent))) || test(fold(real(child)), fold(real(parent)));
}

export function checkPaths(o: Pick<PackOpts, 'one' | 'two' | 'out' | 'key' | 'ref'>) {
  if (inside(o.key, o.out)) throw new Error(`refusing to write the key inside --out (${o.key}); keep it somewhere the critic won't look`);
  for (const d of [o.one, o.two, o.ref].filter(Boolean) as string[]) {
    if (!fs.existsSync(d) || !fs.statSync(d).isDirectory()) throw new Error(`not a directory: ${d}`);
    if (inside(o.out, d) || inside(d, o.out)) throw new Error(`--out and input ${d} must not contain each other`);
  }
  if (real(o.one) === real(o.two)) throw new Error('--one and --two are the same directory');
}

function walk(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.')).flatMap((e) => {
    const p = path.join(dir, e.name), st = e.isSymbolicLink() ? fs.statSync(p) : e;
    return st.isDirectory() ? (e.isSymbolicLink() ? [] : walk(p, base)) : st.isFile() ? [path.relative(base, p).split(path.sep).join('/')] : [];
  }).sort();
}

const stem = (f: string) => f.slice(0, f.length - path.extname(f).length);
const globRe = (g: string) => new RegExp('^' + g.split(',').map((s) => s.trim().replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*').replace(/\?/g, '.')).map((s) => `(${s})`).join('|') + '$', 'i');

/** Pairs files by relative path; media with the same stem but another extension also pair. */
export function pairFiles(a: string[], b: string[]) {
  const left = new Set(a), right = new Set(b), pairs: [string, string][] = [];
  for (const f of a) if (right.has(f)) { pairs.push([f, f]); left.delete(f); right.delete(f); }
  const loose = (f: string) => (['image', 'video', 'audio'].includes(kindOf(f)) ? `${kindOf(f)}:${stem(f)}` : null);
  const idx = new Map<string, string[]>();
  for (const f of right) { const k = loose(f); if (k) idx.set(k, [...(idx.get(k) ?? []), f]); }
  for (const f of [...left]) {
    const k = loose(f), m = k && idx.get(k);
    if (m && m.length === 1) { pairs.push([f, m[0]]); left.delete(f); right.delete(m[0]); idx.delete(k!); }
  }
  return { pairs: pairs.sort((x, y) => x[0].localeCompare(y[0], 'en', { numeric: true })), onlyOne: [...left], onlyTwo: [...right] };
}

const fmtSize = (s: { width?: number; height?: number }) => `${s.width}x${s.height}`;
/** Words that tend to reveal which candidate a file came from. */
function tells(o: PackOpts): string[] {
  const words = new Set<string>((o.names ?? []).map((n) => n.toLowerCase()));
  const [d1, d2] = [o.one, o.two].map((d) => path.resolve(d).split(path.sep));
  for (const s of [...d1.filter((x) => !d2.includes(x)), ...d2.filter((x) => !d1.includes(x))]) words.add(s.toLowerCase());
  return [...words].filter((w) => w.length > 2);
}
const GENERIC_TELL = /(^|[^a-z])(before|after|old|new|baseline|candidate|wip|improved|fixed)([^a-z]|$)/i;

export function plan(o: PackOpts): Plan {
  checkPaths(o);
  const inc = o.include ? globRe(o.include) : null, exc = o.exclude ? globRe(o.exclude) : null;
  const pick = (d: string) => walk(d).filter((f) => (!inc || inc.test(f)) && !(exc && exc.test(f)) && !(o.skipOther && ['text', 'other'].includes(kindOf(f))));
  const { pairs, onlyOne, onlyTwo } = pairFiles(pick(o.one), pick(o.two));
  const warnings = [...onlyOne.map((f) => `unpaired (only in --one): ${f}`), ...onlyTwo.map((f) => `unpaired (only in --two): ${f}`)];
  const refs = o.ref ? walk(o.ref) : [];
  const extra = tells(o), used = new Set<string>();
  const out: Planned[] = pairs.map(([f1, f2]) => {
    const kind = kindOf(f1), one = path.resolve(o.one, f1), two = path.resolve(o.two, f2);
    const rf = refs.find((r) => r === f1 && kindOf(r) === kind) ?? refs.find((r) => stem(r) === stem(f1) && kindOf(r) === kind);
    const P: Planned = { name: f1 === f2 ? f1 : stem(f1), kind, one, two, p1: probe(one), p2: probe(two), warnings: [] };
    if (rf) { used.add(rf); P.ref = path.resolve(o.ref!, rf); P.pr = probe(P.ref); }
    else if (o.ref) P.warnings.push('no matching file in --ref');
    const { p1, p2 } = P, w = P.warnings;
    for (const p of [p1, p2, P.pr]) if (p?.error) w.push(p.error);
    if (f1 !== f2) w.push(`different source formats (${extOf(f1)} vs ${extOf(f2)}); both will be re-encoded alike, but earlier compression may show`);
    if (p1.width && p2.width && fmtSize(p1) !== fmtSize(p2)) {
      const skew = Math.abs(p1.width / p1.height! / (p2.width / p2.height!) - 1);
      w.push(`mismatched size ${fmtSize(p1)} vs ${fmtSize(p2)}${skew >= 0.01 ? `; aspects differ, so '${o.fit ?? 'pad'}' will be applied` : '; equalised'}`);
    }
    if ((kind === 'video' || kind === 'audio') && p1.duration && p2.duration && Math.abs(p1.duration - p2.duration) > 0.1)
      w.push(`mismatched duration ${p1.duration.toFixed(2)}s vs ${p2.duration.toFixed(2)}s${o.trim ? '; trimmed to the shorter' : ' (use --trim to equalise)'}`);
    if (kind === 'video') {
      if (p1.fps && p2.fps && Math.abs(p1.fps - p2.fps) > 0.01) w.push(`mismatched frame rate ${p1.fps} vs ${p2.fps}; equalised`);
      if (!o.mute && p1.audio !== undefined && p2.audio !== undefined && p1.audio !== p2.audio) w.push('only one clip has audio; dropping audio from both');
    }
    if (kind === 'text') {
      w.push('text content is copied as is; check that it does not identify its source');
      const body = (fs.readFileSync(one, 'utf8') + '\n' + fs.readFileSync(two, 'utf8')).toLowerCase();
      const hit = extra.filter((t) => body.includes(t));
      for (const d of [o.one, o.two]) if (body.includes(path.resolve(d).toLowerCase())) hit.push(path.resolve(d));
      if (hit.length) w.push(`content mentions ${[...new Set(hit)].join(', ')} (use --redact)`);
    }
    if (kind === 'other') w.push(`'.${extOf(f1)}' files are copied unchanged; embedded metadata is not stripped`);
    if (p1.bytes === p2.bytes && fs.readFileSync(one).equals(fs.readFileSync(two))) w.push('both files are identical');
    if (o.keepNames && (GENERIC_TELL.test(f1) || extra.some((t) => f1.toLowerCase().includes(t)))) w.push('kept filename may hint at a side');
    return P;
  });
  const unused = refs.filter((r) => !used.has(r));
  if (unused.length) warnings.push(`${unused.length} unused --ref file(s): ${unused.slice(0, 3).join(', ')}${unused.length > 3 ? ', ...' : ''}`);
  const outName = path.basename(path.resolve(o.out));
  if (extra.some((t) => outName.toLowerCase().includes(t))) warnings.push(`output folder name '${outName}' may hint at a side`);
  return { pairs: out, warnings: [...warnings, ...out.flatMap((p) => p.warnings.map((w) => `${p.name}: ${w}`))] };
}

export function targetSize(a: Probe, b: Probe, o: Pick<PackOpts, 'size' | 'maxPx'>): Size {
  if (o.size) return o.size;
  if (!a.width || !b.width) throw new Error('could not read media size');
  const s = a.width * a.height! <= b.width * b.height! ? a : b, k = o.maxPx ? Math.min(1, o.maxPx / Math.max(s.width!, s.height!)) : 1;
  return { width: Math.max(1, Math.round(s.width! * k)), height: Math.max(1, Math.round(s.height! * k)) };
}

export function shuffle<T>(xs: T[], rand: (n: number) => number = (n) => crypto.randomInt(n)): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** Assigns sides. `flip` true puts "two" in slot A. */
export function assign(items: Planned[], consistent: boolean, coin: Coin = cryptoCoin): KeyPair[] {
  const shared = consistent ? coin() : false, width = Math.max(2, String(items.length).length);
  return items.map((p, i) => {
    const flip = consistent ? shared : coin();
    return { id: String(i + 1).padStart(width, '0'), name: p.name, kind: p.kind, A: flip ? 'two' : 'one', B: flip ? 'one' : 'two', sources: { one: p.one, two: p.two, ...(p.ref ? { ref: p.ref } : {}) } };
  });
}

const imageExt = (p: Planned, o: PackOpts): 'png' | 'jpg' => o.format ?? ([p.one, p.two].some((f) => extOf(f) === 'png') ? 'png' : 'jpg');

export function pack(o: PackOpts): { key: Key; manifest: Manifest; warnings: string[] } {
  const pl = plan(o);
  if (!pl.pairs.length) throw new Error(`no file pairs found between ${o.one} and ${o.two}${o.skipOther ? ' (only media is packed; --include-other adds other files)' : ''}${pl.warnings.length ? `\n  ${pl.warnings.slice(0, 8).join('\n  ')}` : ''}`);
  if (o.strict && pl.warnings.length) throw new Error(`--strict: ${pl.warnings.length} warning(s)\n  ${pl.warnings.join('\n  ')}`);
  const outDir = path.resolve(o.out), keyFile = path.resolve(o.key);
  const occupied = fs.existsSync(outDir) && fs.readdirSync(outDir).some((f) => !f.startsWith('.'));
  if (!o.force && occupied) throw new Error(`${o.out} is not empty (use --force to replace an earlier package)`);
  if (!o.force && fs.existsSync(keyFile)) throw new Error(`${o.key} already exists (use --force to replace it)`);
  if (occupied) { let prev: any; try { prev = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8')); } catch { /* checked below */ } if (!prev?.packId) throw new Error(`${o.out} holds other files; refusing to clear it`); }
  if (pl.pairs.some((p) => p.kind === 'video' || p.kind === 'audio')) requireFfmpeg();

  const items = o.keepOrder ? pl.pairs : shuffle(pl.pairs), byName = new Map(pl.pairs.map((p) => [p.one, p]));
  const kp = assign(items, !!o.consistent, o.coin);
  const withSheet = !!(o.sheet || o.sheetOnly), fit = o.fit ?? 'pad', packId = crypto.randomBytes(4).toString('hex');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-ab-'));
  const redacts = [path.resolve(o.one), path.resolve(o.two), ...(o.redact ?? [])].sort((x, y) => y.length - x.length);
  try {
    const manifest: Manifest = { packId, pairs: [] };
    for (const k of kp) {
      const p = byName.get(k.sources.one)!, dir = `pair-${k.id}`;
      const src = (s: 'A' | 'B' | 'ref') => (s === 'ref' ? p.ref! : k.sources[k[s]]);
      const slots: ('A' | 'B' | 'ref')[] = p.ref ? ['A', 'B', 'ref'] : ['A', 'B'];
      fs.mkdirSync(path.join(tmp, dir), { recursive: true });
      const at = (f: string) => path.join(tmp, dir, f);
      const m: ManifestPair = { id: k.id, kind: p.kind, A: '', B: '' };
      if (o.keepNames) m.label = p.name;
      const put = (s: 'A' | 'B' | 'ref', ext: string) => { m[s] = `${dir}/${s}.${ext}`; return at(`${s}.${ext}`); };
      const order: ('A' | 'B' | 'ref')[] = p.ref ? ['ref', 'A', 'B'] : ['A', 'B'], names = order.map((s) => s.toUpperCase());
      switch (p.kind) {
        case 'image': {
          const size = targetSize(p.p1, p.p2, o), ext = imageExt(p, o);
          const imgs = Object.fromEntries(slots.map((s) => [s, fitImage(readImage(src(s)), size, fit, ext === 'jpg')]));
          for (const s of slots) fs.writeFileSync(put(s, ext), encodeImage(imgs[s], ext));
          m.size = fmtSize(size);
          if (withSheet) { fs.writeFileSync(at(`sheet.${ext}`), encodeImage(imageSheet(order.map((s) => imgs[s]), names, !!o.vertical), ext)); m.sheet = `${dir}/sheet.${ext}`; }
          break;
        }
        case 'video': {
          const s0 = targetSize(p.p1, p.p2, o), even = (n: number) => Math.max(2, n - (n & 1));
          const all = [p.p1, p.p2, ...(p.pr ? [p.pr] : [])], durs = all.map((x) => x.duration ?? 0).filter(Boolean);
          const t: VideoTarget = { width: even(s0.width), height: even(s0.height), fps: Math.min(p.p1.fps ?? 30, p.p2.fps ?? 30), fit, crf: o.crf ?? 18,
            audio: !o.mute && all.every((x) => x.audio), duration: o.trim && durs.length ? Math.min(...durs) : undefined };
          for (const s of slots) encodeVideo(src(s), put(s, 'mp4'), t);
          m.size = fmtSize(t);
          if (withSheet) { videoSheet(order.map((s) => at(`${s}.mp4`)), names, at('sheet.mp4'), { ...t, duration: (o.trim ? Math.min : Math.max)(...(durs.length ? durs : [5])) }, !!o.vertical); m.sheet = `${dir}/sheet.mp4`; }
          break;
        }
        case 'audio': {
          const durs = [p.p1, p.p2, p.pr].map((x) => x?.duration ?? 0).filter(Boolean);
          for (const s of slots) encodeAudio(src(s), put(s, 'wav'), o.trim && durs.length ? Math.min(...durs) : undefined);
          break;
        }
        case 'text':
          for (const s of slots) {
            let body = fs.readFileSync(src(s), 'utf8');
            for (const r of redacts) if (r) body = body.replace(new RegExp(r.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[redacted]');
            fs.writeFileSync(put(s, extOf(p.one)), body);
          }
          break;
        case 'other':
          for (const s of slots) fs.writeFileSync(put(s, extOf(p.one) || 'bin'), fs.readFileSync(src(s)));
          break;
        default: { const never: never = p.kind; throw new Error(`unknown kind ${String(never)}`); }
      }
      if (o.sheetOnly && m.sheet) {
        for (const s of slots) fs.rmSync(path.join(tmp, m[s]!));
        m.A = m.B = m.sheet; if (m.ref) m.ref = m.sheet;
      }
      manifest.pairs.push(m);
    }
    writeOut(path.join(tmp, 'manifest.json'), manifest);
    writeOut(path.join(tmp, 'review.md'), reviewForm(manifest, o.title, o.consistent));
    const key: Key = { tool: 'ab', version: 1, packId, created: new Date().toISOString(), mode: o.consistent ? 'consistent' : 'per-pair',
      labels: { one: o.names?.[0] ?? 'one', two: o.names?.[1] ?? 'two' }, dirs: { one: path.resolve(o.one), two: path.resolve(o.two) }, out: outDir, pairs: kp };
    if (occupied) for (const f of fs.readdirSync(outDir)) fs.rmSync(path.join(outDir, f), { recursive: true, force: true });
    writeOut(keyFile, key);
    // Stamp every file alike so write times reveal nothing.
    const now = new Date();
    for (const f of walk(tmp)) { const d = path.join(outDir, f); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, fs.readFileSync(path.join(tmp, f))); try { fs.utimesSync(d, now, now); } catch { /* some mounts refuse */ } }
    return { key, manifest, warnings: pl.warnings };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export function reviewForm(m: Manifest, title?: string, consistent = false): string {
  const named = m.pairs.some((p) => p.label);
  const link = (p: ManifestPair) => (p.sheet === p.A ? `[sheet](${p.sheet})` : [p.ref && `[ref](${p.ref})`, `[A](${p.A})`, `[B](${p.B})`, p.sheet && `[sheet](${p.sheet})`].filter(Boolean).join(' '));
  return [`# ${title ?? 'Blind review'}`, '', `pack: ${m.packId}`, '',
    'For each pair, write A, B or tie in the Choice column. Which version appears as A or B was decided at random.', '',
    `| Pair |${named ? ' Name |' : ''} Files | Choice | Notes |`, `| --- |${named ? ' --- |' : ''} --- | --- | --- |`,
    ...m.pairs.map((p) => `| ${p.id} |${named ? ` ${p.label} |` : ''} ${link(p)} |  |  |`), '',
    ...(consistent && m.pairs.length > 1 ? ['A is the same version in every pair, so you may also give one overall choice:', '', 'winner: ', ''] : []),
    '## Notes', '', ''].join('\n');
}
