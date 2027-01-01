/** Offline mixdown CLI. `npm run headless -- tools/audio/mixdown/render.ts --help` */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { AMBIENCE } from '../../../src/audio/ambience/map';
import { loadBanks } from '../../../src/audio/banks';
import { SimReader, courseEnv, sceneHour, scenePhase, simScene, v3 } from '../../../src/audio/drive/adapt';
import { chaseListener, type AListener } from '../../../src/audio/drive/frame';
import { Recorder, makeSource, type CueSheet, type Timeline } from '../../../src/audio/drive/timeline';
import { mergeBanks, trackAlias, type Bus, type Cmd, type V3 } from '../../../src/audio/mix/commands';
import { createEnv, WEATHER_PRESETS } from '../../../src/core/env';
import { parseCam, parseTime, parseWeather } from '../../../src/core/params';
import { createRace, getTrackDef, tracks } from '../../../src/sim/registry';
import { SIM_DT, type KartState } from '../../../src/sim/types';
import { loadWorld, world } from '../../../src/sim/world';
import { decodeFile, findAsset, readPack, stemPath, writeAudio, type Pack } from './io';
import { renderSource } from './offline';
import { scriptedDrive } from './scenarios';

const HELP = `mixdown: render game audio offline with the same mixer the game uses.

  --track <id> --seed <n> [--start s] [--seconds s] --out file.wav|.mp3
  --timeline rec.json      render a recording made with ?audiorec=1
  --sheet cues.json        render a cue sheet (overlays --timeline or --track if also given)
  --scenario drive         render the fixed scripted drive
  --pack <dir|bank.json>   extra banks/assets (repeatable); e.g. a preview/<builder> folder
  --assets <dir>           extra asset root
  --no-builtin             ignore src/audio/banks
  --stems                  also write <out>.<bus>.wav per bus
  --mute music,ambience    silence buses (--no-music is shorthand)
  --vol music=0.7,sfx=1    bus volumes
  --record out.json        save the generated timeline
  --log out.txt            list played cues and music changes
  --stats out.json         write render stats
Race: --karts n --mode m --class c --laps n --follow i --kart id --no-countdown --time h --weather w --cam x,y,z,tx,ty,tz
Output: --fade-in s --fade-out s --kbps n`;

function parse(args: string[]) {
  const o: Record<string, string> = {}, packs: string[] = [], assets: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const m = args[i].match(/^--([^=]+)(?:=(.*))?$/s);
    if (!m) throw new Error(`unexpected argument ${args[i]}\n${HELP}`);
    let v = m[2];
    if (v === undefined) v = i + 1 < args.length && !args[i + 1].startsWith('--') ? args[++i] : '1';
    if (m[1] === 'pack' || m[1] === 'bank') packs.push(v); else if (m[1] === 'assets') assets.push(v);
    o[m[1]] = v;
  }
  return { o, packs, assets };
}

/** Run the same autoplay race app.ts would start. */
async function raceTimeline(o: Record<string, string>, until: number, ambience: typeof AMBIENCE): Promise<Timeline> {
  const id = o.track ?? 'greybox';
  if (!tracks.has(id)) throw new Error(`unknown track '${id}'. Have: ${[...tracks.keys()].join(', ')}`);
  await loadWorld();
  const def = getTrackDef(id)!;
  const sim = createRace({ track: def, config: { track: o.track, mode: o.mode, kartCount: o.karts ? +o.karts : undefined, seed: o.seed ?? '1', speedClass: o.class, skipCountdown: o['no-countdown'] ? true : undefined, ...(o.laps ? { laps: +o.laps } : {}), options: { autoplay: true } } as any });
  const focus = Math.max(0, sim.karts.findIndex((k) => k.kind === 'player'));
  for (const k of sim.karts) if (k.kind === 'player') { k.kind = 'ai'; k.ext.autoplay = true; }
  const follow = o.follow ? +o.follow : focus;
  if (o.kart) (sim.karts[follow] as KartState).kartId = o.kart;
  const scene = simScene(sim, courseEnv(world.services.get('roads')));
  if (o.sheet) scene.music = false;
  const time = parseTime(o.time ?? null);
  const env = createEnv(time ?? def.env?.timeOfDay ?? 16.5, parseWeather(o.weather ?? null) ?? ((def.env?.weather as any) in WEATHER_PRESETS ? def.env!.weather as any : 'clear'));
  const hour = sceneHour(def, time, env.timeOfDay, ambience.defaults, trackAlias);
  const cam = parseCam(o.cam ?? null);
  let fixed: AListener | null = null;
  if (cam) { const p = v3(cam.pos), q = v3(cam.target); fixed = { k: -1, pos: p, fwd: [q[0] - p[0], q[1] - p[1], q[2] - p[2]] as V3, vel: [0, 0, 0] }; }
  const rd = new SimReader(sim), rec = new Recorder();
  rec.begin(scene);
  let yaw = sim.karts[follow].heading;
  const N = 4, dt = N * SIM_DT;
  for (let t = 0; t < until; t += dt) {
    for (let i = 0; i < N; i++) { sim.step(); rd.tick(); }
    const f = rd.read(), k = f.K.find((q) => q.id === follow) ?? f.K[0];
    yaw += Math.atan2(Math.sin(k.h - yaw), Math.cos(k.h - yaw)) * Math.min(1, dt * 5);
    rec.frame({ dt, ...f, ph: scenePhase(scene, f.ph), L: [fixed ?? chaseListener({ ...k, h: yaw })], hour, rain: env.rain });
  }
  return rec.timeline();
}

export default async function main(args: string[]) {
  const { o, packs, assets } = parse(args);
  if (o.help) { console.log(HELP); return; }
  const P: Pack[] = packs.map(readPack);
  const bank = mergeBanks(o['no-builtin'] ? null : loadBanks(), ...P.flatMap((p) => p.banks));
  const roots = [...assets.map((a) => resolve(a)), ...P.flatMap((p) => p.roots).reverse(), resolve(process.env.AUDIO_ASSETS || 'public/__cursor/assets/audio')];
  const amb = P.find((p) => p.map)?.map ?? AMBIENCE;
  const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
  const start = +(o.start ?? 0);
  let tl: Timeline | null = o.timeline ? read(o.timeline) : null;
  const sheet: CueSheet | null = o.sheet ? read(o.sheet) : null;
  if (tl && tl.format !== 'audio-timeline') throw new Error('--timeline expects a recording; use --sheet for cue sheets');
  if (!tl && o.scenario) tl = scriptedDrive(o.track ?? 'greybox', !sheet);
  const seconds = o.seconds ? +o.seconds : tl ? tl.duration - start : sheet ? sheet.duration - start : 30;
  if (!(seconds > 0)) throw new Error('nothing to render: check --start/--seconds');
  if (!tl && (!sheet || o.track)) tl = await raceTimeline(o, start + seconds + 0.1, amb);
  if (o.record && tl) { mkdirSync(dirname(resolve(o.record)), { recursive: true }); writeFileSync(o.record, JSON.stringify(tl)); }
  const seed = o.seed ?? sheet?.seed ?? 1;
  const src = makeSource(bank, amb, tl, sheet, tl && sheet ? start : 0);
  const out = o.out ?? 'out/audio/mix.wav';
  const log: string[] = [];
  const counts: Record<string, number> = {};
  const pre: Cmd[] = (o.vol ?? '').split(',').filter(Boolean).map((s) => ({ c: 'vol', bus: s.split('=')[0] as Bus, v: +s.split('=')[1] }));
  const t0 = performance.now();
  const r = renderSource(bank, src, (f) => { const p = findAsset(roots, f); try { return p ? decodeFile(p) : null; } catch { return null; } }, {
    start, seconds, seed, stems: !!o.stems, pre,
    silent: [...(o.mute ?? '').split(',').filter(Boolean), ...(o['no-music'] ? ['music'] : [])],
    fadeIn: +(o['fade-in'] ?? sheet?.fadeIn ?? (start > 0 ? 0.05 : 0)), fadeOut: +(o['fade-out'] ?? sheet?.fadeOut ?? 0.05),
    onCmd: (t, c) => {
      if (t < start) return;
      const name = c.c === 'play' ? c.cue : c.c === 'stinger' ? `stinger:${c.id}` : c.c === 'music' ? `music:${c.id}/${c.seg ?? 'main'}` : '';
      if (!name) return;
      counts[name] = (counts[name] ?? 0) + 1;
      if (o.log) log.push(`${(t - start).toFixed(2).padStart(7)}  ${name}${c.c === 'play' && c.pos ? '  (3d)' : ''}`);
    },
  });
  const kbps = +(o.kbps ?? 192);
  writeAudio(out, r.L, r.R, kbps);
  r.stems?.forEach((s, i) => writeAudio(stemPath(out, r.stemNames[i]), s[0], s[1], kbps));
  if (o.log) writeFileSync(o.log, log.join('\n') + '\n');
  let sum = 0; for (let i = 0; i < r.L.length; i += 4) sum += r.L[i] * r.L[i];
  const stats = { out, ...r.stats, rmsDb: +(10 * Math.log10(sum / (r.L.length / 4) + 1e-12)).toFixed(1), wallS: +((performance.now() - t0) / 1000).toFixed(2), missing: r.missing, cues: Object.keys(counts).length };
  if (o.stats) writeFileSync(o.stats, JSON.stringify({ ...stats, counts }, null, 1));
  if (!Object.keys(bank.cues).length && !Object.keys(bank.engines).length) console.warn('banks are empty: output will be silent (use --pack)');
  console.log(JSON.stringify(stats));
}
