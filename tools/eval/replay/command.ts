import path from 'node:path';
import { CAMERAS, isCamera } from '../../../src/debug/replay/core/cameras';
import { toBase64 } from '../../../src/debug/replay/core/codec';
import { ghostFromReplay, sampleGhost, serializeGhost, type Ghost } from '../../../src/debug/replay/core/ghost';
import { describeReplay, encodeReplay, type Replay } from '../../../src/debug/replay/core/replay';
import { crossEngine, verifyReplay, type VerifyResult } from '../../../src/debug/replay/core/resim';
import { engineId, knownModes, raceFactory } from '../../../src/debug/replay/factory';
import { MAX_KARTS, SIM_HZ } from '../../../src/sim/types';
import { loadWorld } from '../../../src/sim/world';
import { recordVideo } from '../capture/record';
import { flag, frameCount, jsonArg, parseCaptureArgs, parseInput, type InputScript } from '../capture/spec';
import { log, num, outDir, ROOT, writeOut, type Args, type EvalCommand } from '../lib/args';
import { BROWSER_BOOLS, BROWSER_FLAGS, BROWSER_USAGE, browserOptsFromArgs, queryFromArgs, withHarness } from '../lib/browser';
import { focusOf, ghostOf, isReplay, parseSeconds, pickKart, poseInterval, readAny, readReplay, recordHeadless } from './headless';
import type { ReplayApi } from '../../../src/debug/replay/view/runtime';

type Win = { __replay?: ReplayApi };

const usage = `
Usage: node tools/eval/cli.mjs replay <record|info|verify|film|ghost> ...

record  [--track ID] [--seed N] [--seconds 60] [--karts 12] [--mode race] [--class standard] [--laps N]
        [--no-countdown] [--no-items] [--driver ai|bot] [--input script.json] [--config '{...}']
        [--hash-every 60] [--no-fine] [--pose-hz 10] [--out FILE.replay]
        Without --seconds the race runs until 3 s after it finishes (max 300 s).
info    FILE [--json] [--events [TYPE,TYPE]]
verify  FILE [--until T] [--keep-going] [--tolerance M | --exact] [--browser] [--json] [--perturb T]
        exit 1 on desync. Replays from another JS engine are checked at 0.5 m tolerance unless --exact.
film    FILE [--from T] [--to T | --seconds N] [--kart N|leader] [--camera ${CAMERAS.join('|')}|path.json]
        [--speed 1] [--fps 30] [--crf 20] [--max-mb N] [--warmup N] [--preroll 1] [--ghost FILE] [--hud]
        [--meta] [--allow-errors] [--out FILE.mp4]
${BROWSER_USAGE.replace(' --track --mode --time --weather --quality --seed --cam', ' --time --weather --quality --cam')}
ghost   FILE [--kart N] [--out FILE.ghost]      cut one kart's ghost out of a replay

Times accept seconds or m:ss.
`;

const out = (given: string | undefined, name: string) => path.resolve(ROOT, given ?? path.join(outDir('replay'), name));
const stem = (f: string) => path.basename(f).replace(/\.[^.]+$/, '');
const opt = (v: unknown) => (v === undefined ? undefined : num(v, 0));
const kb = (b: number) => `${(b / 1024).toFixed(1)} KB`;
const int = (v: unknown, def: number, lo: number, hi: number, what: string) => {
  const n = num(v, def);
  if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`--${what} must be an integer in ${lo}..${hi}`);
  return n;
};

async function record(a: Args) {
  await loadWorld();
  const driver = a.driver ?? 'ai';
  const modes = knownModes();
  if (a.mode !== undefined && !modes.includes(a.mode)) throw new Error(`unknown --mode '${a.mode}' (known: ${modes.join(', ')}; --config '{"mode":...}' bypasses this check)`);
  if (!['ai', 'bot'].includes(driver)) throw new Error('--driver must be ai or bot');
  const extra = a.config ? jsonArg<Record<string, any>>(a.config) : {};
  const seed = a.seed === undefined ? 1 : /^-?\d+$/.test(a.seed) ? Number(a.seed) : String(a.seed);
  const inputs: InputScript | undefined = a.input ? parseInput(jsonArg(a.input)) : undefined;
  const config = Object.fromEntries(Object.entries({
    seed, mode: a.mode, speedClass: a.class, kartCount: a.karts === undefined ? undefined : int(a.karts, 12, 1, MAX_KARTS, 'karts'),
    laps: a.laps === undefined ? undefined : int(a.laps, 3, 1, 99, 'laps'), skipCountdown: a.countdown === false || undefined, items: a.items === false ? false : undefined, ...extra,
  }).filter(([, v]) => v !== undefined));
  const fixed = a.seconds !== undefined || (!!inputs && inputs.ticks > 0);
  const poseEvery = poseInterval(num(a['pose-hz'], 10));
  const r = recordHeadless({
    track: a.track, config, driver, inputs, seconds: parseSeconds(a.seconds, inputs?.ticks ? inputs.ticks / SIM_HZ : 300), tail: fixed ? undefined : 3,
    record: { hashEvery: int(a['hash-every'], 60, 1, 100000, 'hash-every'), fineHashes: a.fine !== false, poseEvery },
  });
  const file = out(a.out, `${r.track}-${r.config.seed}.replay`), bytes = encodeReplay(r);
  writeOut(file, bytes);
  log(`recorded ${r.track}: ${r.karts.length} karts, ${r.duration.toFixed(1)} s, ${kb(bytes.length)} (${kb((bytes.length / Math.max(r.duration, 1e-9)) * 60)}/min)`);
  console.log(file);
}

function ghostInfo(g: Ghost, bytes: number) {
  const { samples, ...rest } = g;
  return { kind: 'ghost', ...rest, hz: Math.round(1 / samples.dt), samples: samples.n, bytes, chars: serializeGhost(g).length,
    bytesPerMinute: g.duration ? Math.round((bytes / g.duration) * 60) : 0, progress: +sampleGhost(g, g.duration).progress.toFixed(1) };
}

function info(a: Args) {
  const { bytes, data } = readAny(a._[1]);
  if (!isReplay(data)) { console.log(JSON.stringify(ghostInfo(data, bytes.length), null, 2)); return; }
  if (a.events !== undefined) {
    const types = a.events === true ? null : String(a.events).split(',');
    const ev = data.events.filter((e) => !types || types.includes(e.type));
    if (a.json) console.log(JSON.stringify(ev, null, 2));
    else for (const { type, tick: _t, time, ...rest } of ev) console.log(`${time.toFixed(2).padStart(8)}  ${type.padEnd(14)} ${JSON.stringify(rest)}`);
    return;
  }
  const d = describeReplay(data);
  if (a.json) { console.log(JSON.stringify(d, null, 2)); return; }
  const top = Object.entries(d.eventCounts).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, n]) => `${k} ${n}`).join(', ');
  console.log([
    `track     ${d.track}${d.trackVersion ? ` (v${d.trackVersion})` : ''}   mode ${d.mode}   class ${d.speedClass}   seed ${d.seed}   laps ${d.laps}`,
    `length    ${d.seconds} s (${d.ticks} ticks)   poses ${d.poseHz} Hz   ${d.hashes} hashes every ${d.hashEvery} ticks${d.perTickHashes ? ' + per-tick' : ''}   final ${d.finalHash}`,
    `size      ${kb(d.bytes)} (${kb(d.bytesPerMinute)}/min)   ${Object.entries(d.sections).filter(([, n]) => n > 64).map(([k, n]) => `${k} ${kb(n)}`).join(', ')}`,
    `hooks     ${d.hooks.join(', ') || '-'}`,
    `events    ${d.events}  ${top}`,
    ...(d.actions ? [`actions   ${d.actions}`] : []),
    ...d.karts.map((k) => `  #${String(k.id).padEnd(3)} ${k.name.padEnd(14)} ${(k.autoplay ? 'autoplay' : k.kind).padEnd(9)} P${String(k.place ?? '-').padEnd(3)} lap ${k.lap ?? '-'}  ${k.progress.toFixed(0).padStart(6)} m${k.finish !== null ? `  finished ${Number(k.finish).toFixed(2)} s` : ''}${k.inputChanges ? `  ${k.inputChanges} input changes` : ''}`),
  ].join('\n'));
}

const tolerance = (a: Args) => { const t = opt(a.tolerance); if (t !== undefined && t < 0.05) throw new Error('--tolerance must be at least 0.05 m'); return t; };

async function verify(a: Args) {
  const r = readReplay(a._[1]);
  const until = a.until === undefined ? undefined : Math.round(parseSeconds(a.until, 0) * r.hz);
  const hit = a.perturb === undefined ? -1 : Math.round(parseSeconds(a.perturb, 0) * r.hz);
  if (a.exact && a.tolerance !== undefined) throw new Error('give --tolerance or --exact, not both');
  // null lets the checking engine choose.
  const asked = a.exact ? 0 : tolerance(a) ?? null, keepGoing = !!a['keep-going'];
  let tol = asked ?? crossEngine(r, engineId());
  const o = { until, keepGoing, hit, tol: asked, victim: focusOf(r) };
  const t0 = performance.now();
  let res!: VerifyResult;
  if (a.browser) {
    const init = `window.__replayData = { __verify: ${JSON.stringify(toBase64(readAny(a._[1]).bytes))} };`;
    await withHarness(browserOptsFromArgs(a, '640x360'), async (h) => {
      const s = await h.open({ query: { ...Object.fromEntries(queryFromArgs(a)), replay: '__verify', 'replay-paused': 1 }, init });
      const [used, out] = await s.eval((o) => {
        const api = (window as unknown as Win).__replay;
        if (!api?.replay) throw new Error(`replay did not load: ${api?.state.errors.join('; ') ?? 'no __replay'}`);
        const tol = o.tol ?? (api.autoTolerance?.() ?? 0), push = tol ? Math.max(5, tol * 4) : 0.01;
        return [tol, api.verify({ until: o.until ?? undefined, keepGoing: o.keepGoing, tolerance: tol,
          onTick: o.hit < 0 ? undefined : (sim, t) => { if (t === o.hit && sim.karts[o.victim]) { sim.karts[o.victim].pos.x += push; sim.rng.next(); } } })] as const;
      }, o);
      tol = used; res = out;
    });
  } else {
    await loadWorld();
    const push = tol ? Math.max(5, tol * 4) : 0.01;
    res = verifyReplay(r, raceFactory, { until, keepGoing, tolerance: tol,
      onTick: hit < 0 ? undefined : (sim, t) => { if (t === hit && sim.karts[o.victim]) { sim.karts[o.victim].pos.x += push; sim.rng.next(); } } });
  }
  const ms = Math.round(performance.now() - t0), auto = asked === null && tol > 0;
  if (auto) log(`recorded on another JS engine (${r.meta.engine ?? r.meta.source}); checking within ${tol} m. Use --exact for hashes${a.browser ? '' : ' or --browser'}.`);
  if (a.json) console.log(JSON.stringify({ ...res, engine: a.browser ? 'browser' : 'node', tolerance: tol, autoTolerance: auto, track: r.track, seed: r.config.seed, perturbedTick: hit < 0 ? undefined : hit, ms }, null, 2));
  else if (res.ok) console.log(`OK  ${r.track} seed ${r.config.seed}: ${res.ticks} ticks in sync (${res.hashesChecked} ${tol ? `checks within ${tol} m` : 'checks'}, ${ms} ms)`);
  else {
    const d = res.desync!;
    console.log(`DESYNC at tick ${d.tick} (${d.time.toFixed(3)} s); last in-sync tick ${d.lastGoodTick}; ` +
      (d.kart !== undefined ? `kart ${d.kart} is ${d.actual} off, expected ${d.expected}` : `hash ${d.actual}, expected ${d.expected}`));
    for (const h of d.hints) console.log(`  hint: ${h}`);
    if (!a.browser && !tol && r.meta.source === 'browser') console.log('  hint: recorded in a browser; last-bit float differences between JS engines look like this. Try --browser or --tolerance 0.5');
    if (keepGoing) console.log(`  drift at tick ${res.ticks} (m): ${res.drift.join(' ')}`);
  }
  return res.ok ? 0 : 1;
}

interface FilmPlan { from: number; to: number; speed: number; fps: number; seconds: number }
export function filmPlan(duration: number, a: Partial<Args>): FilmPlan {
  const from = parseSeconds(a.from, 0), speed = num(a.speed, 1), fps = num(a.fps, 30);
  if (!(speed > 0 && speed <= 16)) throw new Error('--speed must be in (0, 16]');
  if (a.to !== undefined && a.seconds !== undefined) throw new Error('give --to or --seconds, not both');
  if (from >= duration) throw new Error(`--from ${from} is past the end of the replay (${duration.toFixed(2)} s)`);
  let to = a.to !== undefined ? parseSeconds(a.to, 0) : a.seconds !== undefined ? from + parseSeconds(a.seconds, 0) * speed : duration;
  if (to > duration + 0.05) log(`clamping end to replay length ${duration.toFixed(2)} s`);
  to = Math.min(to, duration);
  if (to <= from) throw new Error('--to must be after --from');
  const seconds = (to - from) / speed;
  frameCount(seconds, fps);
  return { from, to, speed, fps, seconds };
}

async function film(a: Args) {
  const file = a._[1], { bytes, data: r } = readAny(file);
  if (!isReplay(r)) throw new Error(`${file} is a ghost; film a replay and add --ghost ${file}`);
  const plan = filmPlan(r.duration, a), kart = pickKart(r, a.kart);
  const cam: string = a.camera ?? 'chase', preset = isCamera(cam);
  if (!preset && !/\.json$/i.test(cam) && !/^(track|orbit)(:|$)/.test(cam)) throw new Error(`unknown camera '${cam}' (${CAMERAS.join(', ')}, or a camera path)`);
  const preroll = Math.min(parseSeconds(a.preroll, 1), plan.from / plan.speed);
  const payload: Record<string, string> = { __film: toBase64(bytes) };
  const q = queryFromArgs(a, { hud: 0 });
  q.set('replay', '__film'); q.set('follow', String(kart)); q.set('replay-t', String(plan.from - preroll * plan.speed)); q.set('replay-speed', String(plan.speed));
  q.set('camera', preset ? cam : 'chase');
  if (a.ghost) { payload.__ghost = serializeGhost(ghostOf(a.ghost, a['ghost-kart'] === undefined ? undefined : num(a['ghost-kart'], 0))); q.set('ghost', '__ghost'); }
  const bo = { ...browserOptsFromArgs(a, '1280x720'), unthrottled: true };
  const target = out(a.out, `${stem(file)}-${Math.round(plan.from)}s-k${kart}-${preset ? cam : 'path'}.mp4`);
  if (!/\.mp4$/i.test(target)) throw new Error('--out must end in .mp4');
  const res = await withHarness(bo, async (h) => {
    const s = await h.open({ query: q, init: `window.__replayData = ${JSON.stringify(payload)};` });
    const st = await s.eval(() => (window as unknown as Win).__replay?.state ?? null);
    if (!st || st.mode !== 'playback') throw new Error(`replay did not start in the page: ${[...(st?.errors ?? []), ...s.errors].join('; ') || 'no __replay'}`);
    return recordVideo(s, {
      out: target, start: preroll, seconds: plan.seconds, fps: plan.fps, hud: flag(q.get('hud')) ?? false,
      path: preset ? undefined : cam, fov: a.fov === undefined ? undefined : num(a.fov, 60),
      crf: opt(a.crf), maxMb: opt(a['max-mb']), warmup: a.warmup === undefined ? undefined : num(a.warmup, 10),
      settleEvery: (await s.eval(() => !!window.__game.ctx.inCity)) ? Math.round(plan.fps) * 2 : undefined,
      focusCamera: false, meta: !!a.meta, harness: h, root: bo.root,
    });
  });
  log(`filmed ${plan.from.toFixed(1)}-${plan.to.toFixed(1)} s, kart ${kart}, ${cam}, ${res.frames} frames at ${res.msPerFrame} ms/frame`);
  console.log(res.file);
  for (const e of res.errors) log('game error:', e);
  return res.errors.length && !a['allow-errors'] ? 1 : 0;
}

function ghost(a: Args) {
  const r: Replay = readReplay(a._[1]), k = pickKart(r, a.kart);
  const text = serializeGhost(ghostFromReplay(r, k)), file = writeOut(out(a.out, `${stem(a._[1])}-k${k}.ghost`), text);
  log(`ghost for kart ${k}: ${text.length} chars`);
  console.log(file);
}

export default {
  summary: 'Record, inspect, verify and film race replays',
  usage,
  async run(argv) {
    const args = [...argv];
    args.forEach((v, i) => { if (v === '--no-countdown') args[i] = '--countdown=0'; else if (v === '--countdown' && !/^(0|1|true|false|on|off)$/.test(args[i + 1] ?? '')) args[i] = '--countdown=1'; });
    // --events takes an optional value.
    const ei = args.indexOf('--events');
    if (ei >= 0 && (args[ei + 1] === undefined || args[ei + 1].startsWith('-'))) args[ei] = '--events=*';
    const { args: a } = parseCaptureArgs(args, {
      known: [...BROWSER_FLAGS, 'out', 'seconds', 'laps', 'driver', 'input', 'config', 'hash-every', 'pose-hz', 'events', 'until', 'perturb', 'tolerance',
        'from', 'to', 'kart', 'camera', 'speed', 'fps', 'crf', 'max-mb', 'warmup', 'preroll', 'ghost', 'ghost-kart'],
      bools: [...BROWSER_BOOLS, 'json', 'browser', 'exact', 'items', 'fine', 'keep-going', 'meta', 'allow-errors'],
    });
    if (a.events === '*') a.events = true;
    if (a.countdown !== undefined && a._[0] === 'record') a.countdown = a.countdown === true || flag(a.countdown);
    switch (a._[0]) {
      case 'record': return record(a);
      case 'info': return info(a);
      case 'verify': return verify(a);
      case 'film': return film(a);
      case 'ghost': return ghost(a);
      default: console.error(usage.trim()); return 2;
    }
  },
} satisfies EvalCommand;
