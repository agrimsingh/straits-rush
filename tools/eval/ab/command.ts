import fs from 'node:fs';
import path from 'node:path';
import { list, log, num, parseArgs, parseSize, readJson, writeOut, type Args, type EvalCommand } from '../lib/args';
import type { Fit } from './media';
import { pack, plan, type Key, type PackOpts } from './pack';
import { formatReveal, parseVerdict, reveal } from './reveal';

const usage = `Usage: node tools/eval/cli.mjs ab <command> [options]

  pack --one DIR --two DIR --out DIR --key FILE [--ref DIR]
      Build a blind package. Files pair by relative name. The key must live outside --out.
      --names old,new      private labels stored only in the key
      --per-pair           a separate coin flip per pair (default: one flip for the package, so a single "winner: B" works)
      --sheet              add a labelled A|B sheet (ref|A|B with --ref); --vertical stacks; --sheet-only drops single files
      --size WxH           common size (default: the smaller of each pair)   --max-px N   --fit pad|crop|stretch
      --format png|jpg     image output (default: png if either side is png, else jpg)
      --crf 18  --trim (cut clips to the shorter)  --mute
      --include GLOBS  --exclude GLOBS  --include-other (also pack text and unknown files)  --redact WORD,WORD (text files)
      --keep-names  --keep-order  --title TEXT
      --dry-run            print the pairing and leak warnings, write nothing
      --strict             fail on any warning     --force   replace an earlier package and key

  reveal --key FILE --verdict V [--out result.json] [--json]
      V: A | 1=A,2=B,3=tie | A,B,tie | path to a filled review.md, a verdict with "winner: B", or JSON

Details: tools/eval/ab/README.md`;

const FLAGS = ['one', 'two', 'out', 'key', 'ref', 'names', 'size', 'max-px', 'fit', 'format', 'crf', 'include', 'exclude', 'redact', 'title', 'verdict'];
const BOOLS = ['consistent', 'per-pair', 'include-other', 'sheet', 'vertical', 'sheet-only', 'trim', 'mute', 'keep-names', 'keep-order', 'dry-run', 'strict', 'force', 'skip-other', 'json'];
const need = (a: Args, ...ks: string[]) => { for (const k of ks) if (!a[k]) throw new Error(`--${k} is required (see --help)`); };

function cmdPack(a: Args) {
  need(a, 'one', 'two', 'out', 'key');
  const names = list(a.names);
  if (a.names && (names.length !== 2 || names[0] === names[1])) throw new Error('--names expects two different comma-separated labels');
  if (a['include-other'] && a['skip-other']) throw new Error('choose one of --include-other and --skip-other');
  if (a.fit && !['pad', 'crop', 'stretch'].includes(a.fit)) throw new Error('--fit must be pad, crop or stretch');
  const format = a.format === 'jpeg' ? 'jpg' : a.format;
  if (format && !['png', 'jpg'].includes(format)) throw new Error('--format must be png or jpg');
  const o: PackOpts = { one: a.one, two: a.two, out: a.out, key: a.key, ref: a.ref, names: names.length ? [names[0], names[1]] : undefined,
    consistent: a['per-pair'] ? false : a.consistent ?? true, sheet: !!(a.sheet || a.vertical), vertical: !!a.vertical, sheetOnly: !!a['sheet-only'],
    size: a.size ? parseSize(a.size) : undefined, maxPx: a['max-px'] ? num(a['max-px'], 0) : undefined, fit: a.fit as Fit | undefined, format,
    crf: num(a.crf, 18), trim: !!a.trim, mute: !!a.mute, include: a.include, exclude: a.exclude, redact: list(a.redact), title: a.title,
    keepNames: !!a['keep-names'], keepOrder: !!a['keep-order'], strict: !!a.strict, force: !!a.force, skipOther: !a['include-other'] };
  if (a['dry-run']) {
    const p = plan(o);
    if (a.json) console.log(JSON.stringify(p, null, 2));
    else {
      for (const x of p.pairs) console.log(`pair  ${x.kind.padEnd(6)} ${x.name}${x.p1.width ? `  ${x.p1.width}x${x.p1.height}` : ''}${x.ref ? '  +ref' : ''}`);
      for (const w of p.warnings) console.log(`warn  ${w}`);
      console.log(`dry run: ${p.pairs.length} pair(s), ${p.warnings.length} warning(s); nothing written`);
    }
    return p.pairs.length && !(o.strict && p.warnings.length) ? 0 : 1;
  }
  const r = pack(o);
  for (const w of r.warnings) log(`warning: ${w}`);
  console.log(`packed ${r.manifest.pairs.length} pair(s) into ${path.resolve(o.out)} (${r.key.mode})`);
  console.log(`review form: ${path.join(path.resolve(o.out), 'review.md')}`);
  console.log(`key (keep private): ${path.resolve(o.key)}`);
  return 0;
}

function cmdReveal(a: Args) {
  need(a, 'key');
  const raw: string = a.verdict ?? a._.slice(1).join(' ');
  if (!raw) throw new Error('--verdict is required (see --help)');
  const key = readJson<Key>(a.key);
  const isFile = raw.length < 1024 && !raw.includes('\n') && fs.existsSync(raw) && fs.statSync(raw).isFile();
  if (!isFile && /\.(md|txt|json)$/i.test(raw)) throw new Error(`verdict file not found: ${raw}`);
  const v = parseVerdict(isFile ? fs.readFileSync(raw, 'utf8') : raw), r = reveal(key, v);
  if (a.out) writeOut(a.out, r);
  console.log(a.json ? JSON.stringify(r, null, 2) : formatReveal(r, !!v.overall && !r.overall));
  return 0;
}

const cmd: EvalCommand = {
  summary: 'Blind A/B packaging and reveal for critic reviews',
  usage,
  async run(argv) {
    const a = parseArgs(argv, { bools: BOOLS, known: FLAGS });
    if (a._[0] === 'pack') return cmdPack(a);
    if (a._[0] === 'reveal') return cmdReveal(a);
    if (!a._[0]) { console.log(usage); return 2; }
    throw new Error(`unknown subcommand '${a._[0]}' (pack, reveal)`);
  },
};
export default cmd;
