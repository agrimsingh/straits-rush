// node tools/eval/lib/node.mjs tools/characters/it/commuters/capture.ts --views FILE --out DIR [--pick a,b] [--variants JSON] [--clip ID] [--secs 5] [--cost N] [--nobase]
// Eye-level views without and with each variant of the commuters, from the same frame.
// `--cost N` times whole frames over N alternating rounds and the crowd alone; `--clip ID` records a still-camera clip.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, withHarness } from '../../../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../../../eval/lib/args';
import { gameErrors } from '../../../eval/capture/record';
import { open, sides as install, stage, type View } from './stage';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'nobase'], known: [...BROWSER_FLAGS, 'views', 'out', 'pick', 'variants', 'clip', 'secs', 'cost'] });
  const pick = list(a.pick), out = path.resolve(a.out);
  const file = readJson<{ shots: View[] }>(a.views);
  const views = file.shots.filter((v) => !pick.length || pick.includes(v.id));
  const variants: Record<string, object> = a.variants ? (a.variants.startsWith('{') ? JSON.parse(a.variants) : readJson(a.variants)) : { fit: {} };
  const sides = [...(a.nobase ? [] : ['main']), ...Object.keys(variants)];
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true, timeoutMs: 400000 }, async (h) => {
    for (const k of new Set(views.map((v) => v.station ?? ''))) {
      const group = views.filter((v) => (v.station ?? '') === k);
      const s = await open(h, group[0]!);
      let t = 0, ready = false;
      for (const v of group) {
        t += 2;
        await stage(s, v, t);
        if (!ready) { await install(s, variants); ready = true; }
        for (const side of sides) {
          const r = await s.eval((n) => (window as any).__side(n), side);
          writeOut(path.join(out, side, `${v.id}.jpg`), await s.shot('jpeg', 92));
          rows.push({ id: v.id, side, ...r }); log(v.id, side, JSON.stringify(r));
        }
        if (a.cost) {
          const ms = await s.eval(([sides, rounds]) => {
            const w = window as any, g = w.__game, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), o: Record<string, number[]> = {};
            const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
            for (let k = 0; k < rounds; k++) for (let j = 0; j < sides.length; j++) {
              const sd = sides[(k + j) % sides.length]!;
              w.__side(sd, 2); sync();
              const t0 = performance.now();
              for (let i = 0; i < 15; i++) g.render(1);
              sync();
              (o[sd] ??= []).push((performance.now() - t0) / 15);
            }
            const med = (x: number[]) => +[...x].sort((p, q) => p - q)[x.length >> 1]!.toFixed(2);
            // The crowd alone, without its cast shadows.
            const dbg = w.__crowds.host.renderer.debug, crowd: Record<string, number> = {};
            if (dbg?.gpuMs) for (const sd of sides) { w.__side(sd, 2); crowd[sd] = med([dbg.gpuMs(), dbg.gpuMs(), dbg.gpuMs()]); }
            return { main: med(o.main!), ...Object.fromEntries(sides.slice(1).map((sd) => [sd, med(o[sd]!.map((x, i) => x - o.main![i]!))])), crowd };
          }, [sides.slice(0, 2), num(a.cost, 10)] as [string[], number], 300000);
          rows.push({ id: v.id, ms }); log(v.id, 'ms', JSON.stringify(ms));
        }
      }
      for (const e of await gameErrors(s)) log('ERR', e.slice(0, 1500));
      await s.close();
    }
    const v = views.find((q) => q.id === a.clip);
    if (v) {
      const frames = Math.round(num(a.secs, 5) * 30);
      fs.mkdirSync(path.join(out, 'motion'), { recursive: true });
      // Each side in a session of its own, so traffic and people start alike and temporal effects carry nothing over.
      for (const side of sides) {
        const s = await open(h, v);
        await stage(s, v, 2);
        await install(s, variants);
        await s.eval((n) => (window as any).__side(n), side);
        const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', path.join(out, 'motion', `${side}.mp4`)]);
        const done = new Promise((r) => ff.on('close', r));
        for (let i = 0; i < frames; i += 10) {
          const got: string[] = await s.eval((n) => {
            const g = (window as any).__game;
            return Array.from({ length: n }, () => { g.step(1 / 30); return g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.93).slice(23); });
          }, Math.min(10, frames - i), 300000);
          for (const d of got) ff.stdin.write(Buffer.from(d, 'base64'));
        }
        ff.stdin.end(); await done;
        for (const e of await gameErrors(s)) log('ERR', e.slice(0, 1500));
        await s.close();
      }
    }
  });
  writeOut(path.join(out, 'cap.json'), rows);
  for (const side of sides) writeOut(path.join(out, side, 'shots.json'), { shots: views });
}
