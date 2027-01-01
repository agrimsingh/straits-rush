// node tools/eval/lib/node.mjs tools/lookdev/anchor.ts pack|reveal ...
// Blind scoring of a round against one fixed anchor round.
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { parseArgs, readJson, writeOut } from '../eval/lib/args';

const USAGE = `Blind scoring against a fixed anchor.
  anchor.ts pack --anchor DIR --round DIR --out DIR --key FILE
  anchor.ts reveal --key FILE --verdict FILE [--out FILE]
Each of --anchor and --round holds renders/<id>.jpg and run.json; --anchor also holds refs/ and scores.json.
The verdict is {"pairs": {"01": {"A": [geometry, realism], "B": [geometry, realism], "noteA": "", "noteB": ""}}}.`;

type Pair = [number, number];
export interface Key { anchor: string; round: string; pairs: Record<string, { shot: string; current: 'A' | 'B' }> }
export interface Verdict { pairs: Record<string, { A: Pair; B: Pair; noteA?: string; noteB?: string }> }
export interface Scores { shots: Record<string, { geometry: number; realism: number; note?: string }> }
interface RunShot { id: string; title: string; kind: string; area?: string; track?: string; ref?: string; hour: number; weather?: string }

/** A round's score is the anchor's frozen score plus the difference the critic saw between the two in the same blind pair. */
export function anchored(key: Key, v: Verdict, base: Scores, area: Record<string, string> = {}) {
  const shots: Record<string, { geometry: number; realism: number; dGeometry: number; dRealism: number; note: string }> = {};
  for (const [id, k] of Object.entries(key.pairs)) {
    const p = v.pairs[id], b = base.shots[k.shot];
    if (!p) throw new Error(`verdict lacks pair ${id}`);
    if (!b) throw new Error(`anchor lacks a score for ${k.shot}`);
    const other = k.current === 'A' ? 'B' : 'A';
    const dGeometry = p[k.current][0] - p[other][0], dRealism = p[k.current][1] - p[other][1];
    shots[k.shot] = { geometry: b.geometry + dGeometry, realism: b.realism + dRealism, dGeometry, dRealism, note: (k.current === 'A' ? p.noteA : p.noteB) ?? '' };
  }
  const sum = (ids: string[]) => {
    const m = (f: 'geometry' | 'realism' | 'dGeometry' | 'dRealism') => +(ids.reduce((a, i) => a + shots[i][f], 0) / ids.length).toFixed(3);
    return { views: ids.length, geometry: m('geometry'), realism: m('realism'), dGeometry: m('dGeometry'), dRealism: m('dRealism'),
      better: ids.filter((i) => shots[i].dRealism > 0).length, worse: ids.filter((i) => shots[i].dRealism < 0).length };
  };
  const ids = Object.keys(shots), groups = [...new Set(ids.map((i) => area[i]).filter(Boolean))];
  return { mean: sum(ids), areas: Object.fromEntries(groups.map((g) => [g, sum(ids.filter((i) => area[i] === g))])), shots };
}

export default async function run(argv: string[]) {
  const [cmd, ...rest] = argv;
  const a = parseArgs(rest, { known: ['anchor', 'round', 'out', 'key', 'verdict'] });
  if (cmd === 'pack') {
    const shots = (readJson(path.join(a.round, 'run.json')).shots as RunShot[]).filter((s) => fs.existsSync(path.join(a.anchor, 'renders', `${s.id}.jpg`)));
    for (let i = shots.length - 1; i > 0; i--) { const j = randomInt(i + 1); [shots[i], shots[j]] = [shots[j], shots[i]]; }
    fs.rmSync(a.out, { recursive: true, force: true });
    const key: Key = { anchor: path.resolve(a.anchor), round: path.resolve(a.round), pairs: {} };
    const lines = ['| Pair | View | Kind | Hour | Weather | Reference |', '|---|---|---|---|---|---|'];
    shots.forEach((s, i) => {
      const id = String(i + 1).padStart(2, '0'), current = randomInt(2) ? 'A' : 'B', d = path.join(a.out, `pair-${id}`);
      key.pairs[id] = { shot: s.id, current };
      fs.mkdirSync(d, { recursive: true });
      fs.copyFileSync(path.join(current === 'A' ? a.round : a.anchor, 'renders', `${s.id}.jpg`), path.join(d, 'A.jpg'));
      fs.copyFileSync(path.join(current === 'B' ? a.round : a.anchor, 'renders', `${s.id}.jpg`), path.join(d, 'B.jpg'));
      const ref = path.join(a.anchor, 'refs', `${s.id}.jpg`);
      if (fs.existsSync(ref)) fs.copyFileSync(ref, path.join(d, 'ref.jpg'));
      else if (s.ref) throw new Error(`anchor lacks a reference for ${s.id}`);
      lines.push(`| ${id} | ${s.title}${s.track ? ` (${s.track})` : ''} | ${s.kind} | ${s.hour} | ${s.weather ?? 'clear'} | ${s.ref ?? ''} |`);
    });
    writeOut(path.join(a.out, 'pairs.md'), lines.join('\n') + '\n');
    writeOut(a.key, key);
    console.log(`packed ${shots.length} pairs`);
    return 0;
  }
  if (cmd === 'reveal') {
    const key = readJson<Key>(a.key);
    const area = Object.fromEntries((readJson(path.join(key.round, 'run.json')).shots as RunShot[]).map((s) => [s.id, s.area ?? '']));
    const r = anchored(key, readJson<Verdict>(a.verdict), readJson<Scores>(path.join(key.anchor, 'scores.json')), area);
    writeOut(a.out ?? path.join(key.round, 'scores.json'), r);
    console.log(JSON.stringify(r.mean));
    return 0;
  }
  console.log(USAGE);
  return a.help ? 0 : 1;
}
