// node tools/eval/lib/node.mjs tools/lookdev/targets.ts --scene day-street <images or folders...>
import fs from 'node:fs';
import path from 'node:path';
import { withHarness } from '../eval/lib/browser';
import { ROOT, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { Canvas } from '../eval/match/canvas';
import { groupOf, isInternal, loadRefs, refPath, resolveRoot, spread, type RefRecord } from '../eval/match/refs';
import { KEYS, METRICS, TONE_SIZE, bands, check, describe, measure, type Target, type Tone } from './tone';

const FILE = path.join(ROOT, 'tools/lookdev/targets.json');
const USAGE = `Check exposure and colour of renders against measured photographs.
  node tools/eval/lib/node.mjs tools/lookdev/targets.ts --scene <name> [--json out.json] <image|folder>...
  node tools/eval/lib/node.mjs tools/lookdev/targets.ts --ref <ref id|image> <image|folder>...
  node tools/eval/lib/node.mjs tools/lookdev/targets.ts --list
  --build [--n 120] remeasures the reference library into targets.json.`;

const commons = (r: RefRecord) => /commons|wikimedia/i.test(r.source ?? '');
const out = (r: RefRecord) => ['street', 'night', 'landmark'].includes(r.kind ?? '') && !['karting', 'vehicles', 'details', 'vegetation', 'people'].includes(groupOf(r));
const inside = (re: RegExp) => (r: RefRecord) => r.kind === 'interior' && re.test(r.subject);
const SCENES: Record<string, [string, (r: RefRecord) => boolean]> = {
  'day-street': ['Streets by day', (r) => r.kind === 'street' && r.timeOfDay === 'day' && out(r)],
  'day-landmark': ['Landmarks and open views by day', (r) => r.kind === 'landmark' && r.timeOfDay === 'day' && commons(r)],
  dusk: ['Dusk and blue hour', (r) => r.timeOfDay === 'dusk' && out(r)],
  'night-street': ['Streets at night', (r) => r.timeOfDay === 'night' && out(r) && groupOf(r) !== 'landmarks'],
  'night-landmark': ['Landmarks and skyline at night', (r) => r.timeOfDay === 'night' && out(r) && groupOf(r) === 'landmarks'],
  aerial: ['Elevated and aerial views by day', (r) => r.kind === 'aerial' && r.timeOfDay === 'day'],
  station: ['MRT platforms and concourses', inside(/^mrt-/)],
  train: ['Inside MRT trains', inside(/^train-/)],
  hawker: ['Hawker centres', inside(/maxwell|lau-pa-sat|chinatown-complex|food-centre/)],
  mall: ['Shopping malls', inside(/shoppes|funan/)],
  conservatory: ['Conservatories', inside(/dome|cloud-forest/)],
  hall: ['Lobbies, museums and halls', inside(/lobby|fullerton|gallery|esplanade|st-andrews/)],
  temple: ['Temples', inside(/temple|thian-hock|mariamman/)],
};

const images = (ps: string[]): string[] => ps.flatMap((p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort().map((f) => path.join(p, f)) : [p]));

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: ['list', 'build'], known: ['scene', 'ref', 'json', 'n'] });
  if (a.help || (!a.build && !a.list && !a._.length)) { console.log(USAGE); return 0; }
  const targets: Record<string, Target> = a.build ? {} : readJson(FILE);
  if (a.list) { for (const [k, t] of Object.entries(targets)) console.log(`${k.padEnd(16)} ${t.label} (${t.n} photos)`); return 0; }
  if (!a.build && !a.ref && !targets[a.scene]) throw new Error(`unknown --scene; choose ${Object.keys(targets).join(', ')}`);
  return withHarness({ noServer: true, allowSoftware: true }, async (h) => {
    const cv = await Canvas.open(h);
    const tone = async (f: string) => measure(await cv.decode(fs.readFileSync(f), { long: TONE_SIZE }));
    if (a.build) {
      const root = resolveRoot(), recs = loadRefs(root, log, 500).filter((r) => !isInternal(r) && (r.width ?? 1) >= (r.height ?? 1) && (!r.date || String(r.date) >= '2012'));
      for (const [k, [label, pick]] of Object.entries(SCENES)) {
        const all: Tone[] = [];
        const pickd = spread(recs.filter(pick), num(a.n, 100));
        for (let i = 0; i < pickd.length; i += 16) {
          const bufs = await Promise.all(pickd.slice(i, i + 16).map((r) => fs.promises.readFile(refPath(root, r)).catch(() => null)));
          for (const b of bufs) if (b) { try { const t = measure(await cv.decode(b, { long: TONE_SIZE })); if (t.chroma > 1.5) all.push(t); } catch { /* unreadable */ } }
        }
        if (all.length >= 8) targets[k] = { n: all.length, label, bands: bands(all) };
        log(`${k}: ${all.length}`);
      }
      writeOut(FILE, targets);
      return 0;
    }
    let ref: Tone | undefined;
    if (a.ref) {
      let f = a.ref as string;
      if (!fs.existsSync(f)) { const root = resolveRoot(), r = loadRefs(root, log, 500).find((q) => q.id === f); if (!r) throw new Error(`unknown ref ${f}`); f = refPath(root, r); }
      ref = await tone(f);
      console.log(`reference  ${KEYS.map((k) => `${k} ${ref![k]}`).join('  ')}`);
    }
    const res = [];
    for (const f of images(a._)) {
      const t = await tone(f), miss = a.scene ? check(t, targets[a.scene]) : [];
      res.push({ file: f, tone: t, miss });
      console.log(`${path.basename(f)}  ${KEYS.map((k) => `${k} ${t[k]}${ref ? ` (${t[k] >= ref[k] ? '+' : ''}${(t[k] - ref[k]).toFixed(1)})` : ''}`).join('  ')}`);
      if (a.scene) console.log(`  ${miss.length ? miss.map((m) => `${describe(m)}: ${METRICS[m.metric]}`).join('\n  ') : 'all within range'}`);
    }
    if (a.json) writeOut(a.json, { scene: a.scene, ref, results: res });
    return 0;
  });
}
