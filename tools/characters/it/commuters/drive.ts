// Keeps a session open for scouting and tuning. node tools/eval/lib/node.mjs tools/characters/it/commuters/drive.ts [--port 5211]
// POST JavaScript to the port; it runs with G, fs in scope.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, launch, type Session } from '../../../eval/lib/browser';
import { num, parseArgs } from '../../../eval/lib/args';
import { gameErrors } from '../../../eval/capture/record';
import { open, sides, stage, type View } from './stage';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: BROWSER_BOOLS, known: [...BROWSER_FLAGS, 'port'] });
  const h = await launch({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true, timeoutMs: 400000 });
  let t = 0;
  const G: any = { s: null as Session | null };
  G.open = async (v: View, extra?: Record<string, string>) => { await G.s?.close(); t = 0; G.s = await open(h, v, extra); };
  G.go = (v: View) => stage(G.s, v, (t += 2));
  G.eval = (f: any, arg?: any) => G.s.eval(f, arg, 300000);
  G.sides = (v: Record<string, object>) => sides(G.s, v);
  G.shot = async (file: string, side?: string) => {
    const r = side ? await G.eval((n: string) => (window as any).__side(n), side) : await G.eval(() => { (window as any).__game.render(8); });
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, await G.s.shot('jpeg', 90));
    return r;
  };
  G.errors = () => gameErrors(G.s);
  const AF = Object.getPrototypeOf(async () => {}).constructor;
  http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => (body += d)); req.on('end', async () => {
      try { const r = await new AF('G', 'fs', body)(G, fs); res.end(JSON.stringify(r ?? null) + '\n'); } catch (e: any) { res.end('FAIL ' + e.stack + '\n'); }
    });
  }).listen(num(a.port, 5211), () => console.log('ready'));
  await new Promise(() => {});
}
