// node tools/eval/lib/node.mjs tools/characters/it/standrig/capture.ts --out DIR --shots FILE [--pick a,b@40] [--variants JSON]
//   [--clip VIEW] [--secs 5] [--cost N] [--close VIEW] [--survey]
// Chase views staged like tools/lookdev/run.ts, with the grandstand crowd undressed and each variant of its supporters in one page.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../../../eval/lib/browser';
import { list, log, num, parseArgs, readJson, writeOut } from '../../../eval/lib/args';
import { gameErrors, setupCapture } from '../../../eval/capture/record';
import { snapToRoute } from '../../../lookdev/lib';

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'survey', 'nomain'], known: [...BROWSER_FLAGS, 'out', 'shots', 'pick', 'variants', 'clip', 'secs', 'cost', 'close', 'serve'] });
  const out = path.resolve(a.out);
  const set = readJson<{ track: string; defaultTime?: number; shots: any[] }>(a.shots);
  const by = new Map(set.shots.map((s) => [s.id, s]));
  const find = (id: string) => {
    if (by.has(id)) return by.get(id);
    const [b, off] = id.split('@');
    const s = by.get(b);
    if (!s || off === undefined) throw new Error(`unknown view ${id}`);
    return { ...s, id, offset: (s.offset ?? 0) + Number(off) };
  };
  const shots = (a.pick ? list(a.pick) : set.shots.map((s) => s.id)).map(find);
  const variants: Record<string, object> = a.survey ? {} : a.variants ? readJson(a.variants) : { fans: {} };
  const sides = [...(a.nomain ? [] : ['main']), ...Object.keys(variants)];
  const rows: any[] = [];
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0', track: set.track, autoplay: '1', countdown: '0', karts: '1' }));
    if (!a.survey) q.set('standrig', '1');
    let s = await h.open({ query: q });
    const line = await s.eval(() => (window as any).__game.outline(2)[0]);
    const install = async ([v, survey]: [Record<string, object>, boolean]) => {
      const w = window as any, g = w.__game;
      await g.settle();
      const P = w.__standrig;
      w.__variants = v;
      if (!P && !survey) throw new Error('grandstand supporters missing');
      w.__side = (name: string, n = 10) => {
        const H = w.__crowds.host;
        if (P) { P.on = name !== 'main' && name !== 'none'; P.tune(P.on ? w.__variants[name] : {}); }
        H.renderer.object.visible = name !== 'none';
        H.draw(H.frame.time, 0);
        if (n > 4) try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
        g.render(n);
        const st = H.renderer.stats();
        return { fans: P?.fans, flags: P?.flags, added: P?.triangles, tris: st.triangles + (P?.triangles ?? 0), draws: st.draws + (P?.flags ? 1 : 0), visible: st.visible, failed: P?.failed };
      };
    };
    await s.eval(install, [variants, !!a.survey] as [Record<string, object>, boolean]);
    if (a.survey) {
      const info = await s.eval(() => {
        const w = window as any, g = w.__game, F = w.__crowds.sim.fans, ts = g.ctx.services.get('trackside');
        return {
          kit: ts.spectators.filter((k: any) => k.kind === 'stand').map((k: any) => ({ id: k.id, s0: Math.round(k.s0), s1: Math.round(k.s1), side: k.side, cov: k.covered, rows: k.rows.length, seats: k.rows.reduce((n: number, r: any) => n + r.count, 0), pose: k.rows[0]?.pose, has: F.has('tracks:' + k.id), p: k.rows[0]?.points })),
          sets: [...F.sets.values()].filter((x: any) => x.stand || !x.id.includes('onlookers')).map((x: any) => ({ id: x.id, n: x.n, stand: x.stand, s: Math.round(x.chunks[0]?.s ?? -1), y: [Math.min(...x.y), Math.max(...x.y)] })),
          flood: w.__crowds.sim.flood, env: { night: g.ctx.env.night },
        };
      });
      writeOut(path.join(out, 'survey.json'), info);
      log(JSON.stringify(info));
    }
    let t = 0;
    const job = async (a: any, out: string, shots: any[], variants: Record<string, object>) => {
    const sides = [...(a.nomain ? [] : ['main']), ...Object.keys(variants)];
    await s.eval((v) => { (window as any).__variants = v; }, variants);
    const go = async (c: any) => {
      const at = snapToRoute(line, c.near, c.offset ?? 0);
      t += c.drive ?? 1.2;
      await s.eval(() => { const P = (window as any).__standrig; if (P) { P.on = true; P.tune({}); } });
      await setupCapture(s, { teleport: at.pose, at: t, time: c.time ?? set.defaultTime ?? 20, weather: c.weather ?? 'clear', hud: false, warmup: 30 });
      return at;
    };
    for (const c of a.clip && !a.pick ? [] : shots) {
      const at = await go(c);
      for (const side of sides) {
        const r = await s.eval((n) => (window as any).__side(n), side);
        writeOut(path.join(out, side, `${c.id}.jpg`), await s.shot('jpeg', 92));
        rows.push({ id: c.id, s: at.s, side, ...r }); log(c.id, Math.round(at.s), side, JSON.stringify(r));
      }
      if (a.close && list(a.close).includes(c.id)) {
        // A closer look at the nearest stand, for checking poses only.
        const cam: number[] | null = await s.eval(() => {
          const w = window as any, g = w.__game, C = g.ctx.camera.position, F = w.__crowds.sim.fans;
          let best: any = null, bd = 1e9;
          for (const x of F.sets.values()) if (x.stand) for (const k of x.chunks) { const d = Math.hypot(k.x - C.x, k.z - C.z); if (d < bd) { bd = d; best = k; } }
          if (!best) return null;
          const hd = best.set.h[best.a];
          return [best.x - Math.sin(hd) * 11 - Math.cos(hd) * 4, best.y + 1.5, best.z - Math.cos(hd) * 11 + Math.sin(hd) * 4, best.x, best.y + 0.8, best.z];
        });
        if (cam) {
          await setupCapture(s, { cam, fov: 50, at: t, time: c.time ?? 20, weather: 'clear', hud: false, warmup: 10 });
          for (const side of sides) {
            await s.eval((n) => (window as any).__side(n), side);
            writeOut(path.join(out, 'close', `${c.id}-${side}.jpg`), await s.shot('jpeg', 92));
          }
          await setupCapture(s, { cam: null, at: t, time: c.time ?? 20, weather: 'clear', hud: false, warmup: 2 });
        }
      }
      if (a.cost) {
        // Alternate sides so drift affects both alike.
        const ms = await s.eval(([sides, rounds]) => {
          const w = window as any, g = w.__game, gl = g.ctx.renderer.getContext(), px = new Uint8Array(4), o: Record<string, number[]> = {};
          const keys = [...sides, 'none'];
          const sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          for (let k = 0; k < rounds; k++) for (let j = 0; j < keys.length; j++) {
            const sd = keys[(k + j) % keys.length]!;
            w.__side(sd, 2); sync();
            const t0 = performance.now();
            for (let i = 0; i < 20; i++) g.render(1);
            sync();
            (o[sd] ??= []).push((performance.now() - t0) / 20);
          }
          w.__side('main', 1);
          const med = (v: number[]) => +[...v].sort((x, y) => x - y)[v.length >> 1]!.toFixed(2);
          return Object.fromEntries(sides.map((sd) => [sd, { crowd: med(o[sd]!.map((v, i) => v - o.none![i]!)), vsMain: med(o[sd]!.map((v, i) => v - o[sides[0]!]![i]!)) }]));
        }, [sides.slice(0, 2), num(a.cost, 12)] as [string[], number], 300000);
        rows.push({ id: c.id, ms }); log(c.id, 'ms', JSON.stringify(ms));
      }
    }
    if (a.clip) {
      const frames = Math.round(num(a.secs, 5) * 30);
      await go(find(a.clip));
      const enc = sides.map((side) => {
        fs.mkdirSync(path.join(out, 'motion'), { recursive: true });
        const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-preset', 'fast', '-movflags', '+faststart', path.join(out, 'motion', `${side}.mp4`)]);
        return { ff, done: new Promise((r) => ff.on('close', r)) };
      });
      const lead = sides[sides.length - 1]!;
      for (let i = 0; i < frames; i += 6) {
        const got: string[][] = await s.eval(([sides, n, lead]) => {
          const w = window as any, g = w.__game, o: string[][] = [];
          for (let k = 0; k < n; k++) {
            const P = w.__standrig;
            if (P) w.__side(lead, 0);
            g.step(1 / 30);
            o.push(sides.map((sd) => { w.__side(sd, 4); return g.ctx.renderer.domElement.toDataURL('image/jpeg', 0.93).slice(23); }));
          }
          return o;
        }, [sides, Math.min(6, frames - i), lead] as [string[], number, string], 300000);
        for (const f of got) f.forEach((d, k) => enc[k]!.ff.stdin.write(Buffer.from(d, 'base64')));
      }
      for (const e of enc) e.ff.stdin.end();
      await Promise.all(enc.map((e) => e.done));
      log('clip', a.clip);
    }
    };
    if (!a.serve || a.pick) await job(a, out, shots, variants);
    // Keep the page loaded and run further jobs dropped as JSON files into a folder.
    while (a.serve) {
      const next = fs.readdirSync(a.serve).find((n) => n.endsWith('.json'));
      if (!next) { await new Promise((r) => setTimeout(r, 300)); continue; }
      const file = path.join(a.serve, next), j = readJson<any>(file); fs.unlinkSync(file);
      if (j.quit) break;
      try {
        if (j.reload) { await s.close(); s = await h.open({ query: q }); await s.eval(install, [j.variants ?? {}, false] as [Record<string, object>, boolean]); t = 0; }
        await job(j, j.out, list(j.pick).map(find), j.variants ?? {});
        for (const e of await gameErrors(s)) log('ERR', e.slice(0, 1500));
      } catch (e) { log('JOB FAILED', String(e)); }
      fs.writeFileSync(file + '.done', '');
    }
    for (const e of await gameErrors(s)) log('ERR', e.slice(0, 1500));
    await s.close();
  });
  writeOut(path.join(out, 'cap.json'), rows);
  writeOut(path.join(out, 'shots.json'), { track: set.track, defaultTime: set.defaultTime, shots });
}
