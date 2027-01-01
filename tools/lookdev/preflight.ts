// node tools/eval/lib/node.mjs tools/lookdev/preflight.ts --before out/main --after out/new [--out out/preflight]
import fs from 'node:fs';
import path from 'node:path';
import { withHarness } from '../eval/lib/browser';
import { ROOT, list, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { Canvas, type Op } from '../eval/match/canvas';
import { advise, problems, showcase, type View } from './preflight-lib';
import type { Target } from './tone';

const USAGE = `Check a stretch round before review.
  EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/lookdev/preflight.ts --before DIR[,DIR] --after DIR[,DIR] [--out DIR] [--view ID]
Each DIR is an output of tools/lookdev/run.ts. Reports views that lose spectators or miss the tone targets,
suggests settings for localGrade() in src/world/lookdev/stretch/realism.ts, and writes before-after.jpg
from the chase view that shows the added crowd best. Exits 1 when a chase view has too few people.`;

function load(dirs: string[]) {
  const m = new Map<string, View & { file: string }>();
  for (const d of dirs) for (const s of readJson<{ shots: View[] }>(path.join(d, 'run.json')).shots) m.set(s.id, { ...s, file: path.join(d, 'renders', `${s.id}.jpg`) });
  return m;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { known: ['before', 'after', 'out', 'view'] });
  if (a.help || !a.before || !a.after) { console.log(USAGE); return a.help ? 0 : 2; }
  const before = load(list(a.before)), after = load(list(a.after)), out = a.out ?? path.join(list(a.after)[0], 'preflight');
  const targets: Record<string, Target> = readJson(path.join(ROOT, 'tools/lookdev/targets.json'));
  const views = [...after.values()], lines = ['| View | People within 40 m | p50 | Contrast | Warmth | Check |', '|---|---|---|---|---|---|'];
  let thin = 0;
  for (const v of views) {
    const w = before.get(v.id), p = problems(v, w, targets[v.scene]);
    if (p.some((x) => x.includes('people'))) thin++;
    const pair = (x?: number, y?: number) => (y === undefined ? '–' : x === undefined ? `${y}` : `${x} → ${y}`);
    lines.push(`| ${v.id} | ${pair(w?.crowd?.near, v.crowd?.near)} | ${pair(w?.tone.p50, v.tone.p50)} | ${pair(w?.tone.contrast, v.tone.contrast)} | ${pair(w?.tone.warmth, v.tone.warmth)} | ${p.join('; ') || 'ok'} |`);
  }
  const g = advise(views, targets), pick = a.view ? after.get(a.view) : showcase(views, before);
  lines.push('', Object.keys(g).length ? `Suggested change to localGrade, on top of any grade already applied: \`${JSON.stringify(g)}\`` : 'No grade change suggested.');
  if (pick && before.has(pick.id)) {
    await withHarness({ noServer: true, allowSoftware: true }, async (h) => {
      const cv = await Canvas.open(h), W = 960, H = 540;
      const ops: Op[] = ['Before', 'After'].flatMap((s, i): Op[] => [{ k: 'img', src: i, x: i * (W + 4), y: 0, w: W, h: H }, { k: 'tag', s, x: i * (W + 4) + 10, y: 10, size: 22 }]);
      writeOut(path.join(out, 'before-after.jpg'), await cv.draw({ width: 2 * W + 4, height: H, bg: '#000', ops, sources: [before.get(pick.id)!.file, after.get(pick.id)!.file].map((f) => ({ bytes: fs.readFileSync(f) })) }, 'jpeg', 0.9));
      await cv.close();
    });
    lines.push(`Comparison image: ${pick.id}.`);
  } else lines.push('No chase view shows enough nearby people for a comparison image.');
  const text = lines.join('\n') + '\n';
  writeOut(path.join(out, 'PREFLIGHT.md'), text);
  console.log(text);
  return thin ? 1 : 0;
}
