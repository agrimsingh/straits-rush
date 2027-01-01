// Compares an earlier version of the fitted pedestrians and commuters with the current one, in the same frame.
//   sh tools/characters/it/trim2/old.sh <ref>
//   EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs tools/characters/it/trim2/compare.ts --out DIR [--url URL] [--pick a,b] [--cost N] [--played]
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, withHarness } from '../../../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../../../eval/lib/args';
import { gameErrors } from '../../../eval/capture/record';
import { open, stage, type View } from '../commuters/stage';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'played'], known: [...BROWSER_FLAGS, 'views', 'out', 'pick', 'cost'] });
  const pick = list(a.pick), out = path.resolve(a.out), rounds = num(a.cost, 0);
  const views = readJson<{ shots: View[] }>(a.views ?? 'tools/characters/it/trim2/views.json').shots.filter((v) => !pick.length || pick.includes(v.id));
  const rows: Record<string, unknown> = {};
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true, timeoutMs: 400000 }, async (h) => {
    for (const k of new Set(views.map((v) => v.station ?? ''))) {
      const group = views.filter((v) => (v.station ?? '') === k);
      const s = await open(h, group[0]!, { pedfitSwap: '1', commuters: '0' });
      const run = (js: string) => s.page.evaluate(`(async () => { ${js} })()`) as Promise<any>;
      log('load ms', JSON.stringify(await run(`window.__pair = await import('/tools/characters/it/trim2/pair.js'); return await __pair.start();`)));
      let t = 0;
      for (const v of group) {
        await stage(s, v, (t += 2));
        await run('__pair.fresh()');
        const row: Record<string, unknown> = {};
        for (const side of ['old', 'new']) {
          const { img, ...st } = await run(`return __pair.show('${side}')`);
          writeOut(path.join(out, side, `${v.id}.jpg`), Buffer.from(img, 'base64'));
          row[side] = st;
        }
        if (a.played) { const P = await run('return __pair.played()'); for (const side in P) writeOut(path.join(out, 'played', side, `${v.id}.jpg`), Buffer.from(P[side], 'base64')); }
        if (rounds) row.cost = await run(`return __pair.cost(${rounds})`);
        rows[v.id] = row; log(v.id, JSON.stringify(row));
        writeOut(path.join(out, 'compare.json'), rows);
      }
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 1500));
      await s.close();
    }
  });
}
