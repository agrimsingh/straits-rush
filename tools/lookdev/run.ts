// node tools/eval/lib/node.mjs tools/lookdev/run.ts [--out DIR] [--pick id,id] [--shots FILE] [--title TEXT]
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, openRecovering, queryFromArgs, withHarness } from '../eval/lib/browser';
import { ROOT, list, log, num, parseArgs, readJson, writeOut } from '../eval/lib/args';
import { syncAssets } from '../eval/lib/node.mjs';
import { captureStill } from '../eval/capture/record';
import { Canvas, type Src } from '../eval/match/canvas';
import { Renderer } from '../eval/match/render';
import { credit, loadRefs, refPath, resolveRoot, shortCredit } from '../eval/match/refs';
import { fitSize, gameCamera, gameWeather, parseHour, resolvePose, viewportFor, type Pose } from '../eval/match/pose';
import { similarityHints } from '../eval/match/imaging';
import { TONE_SIZE, check, measure, sceneAt, type Target } from './tone';
import { clock, countInFrame, hourOf, layout, snapToRoute, viewPose, type Cell, type HeroShot, type ShotSet } from './lib';

const USAGE = `Capture the lookdev hero shots.
  node tools/eval/lib/node.mjs tools/lookdev/run.ts [--out out/lookdev] [--pick id,id] [--shots tools/lookdev/shots.json]
       [--time 15:00] [--px 1280] [--warmup 20] [--title TEXT] [--race-photos] plus common browser flags
Photo shots render in the plain city (mode=spectate); --race-photos keeps race dressing. Chase shots drive a solo kart
from the point on the live route nearest the shot anchor.`;

interface Done { shot: HeroShot; hour: number; render: Buffer; aspect: number; photo?: { bytes: Buffer; aspect: number }; sub: string; info: Record<string, unknown> }

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS, 'race-photos'], known: [...BROWSER_FLAGS, 'out', 'pick', 'only', 'shots', 'px', 'warmup', 'title'] });
  if (a.help) { console.log(USAGE); return 0; }
  const set = readJson<ShotSet>(a.shots ?? path.join(ROOT, 'tools/lookdev/shots.json'));
  // --only is the older name for --pick; the game reads the same name as a system filter.
  const only = list(a.pick ?? a.only);
  delete a.only;
  const shots = (only.length ? set.shots.filter((s) => only.includes(s.id)) : set.shots).map((s): HeroShot =>
    s.kind === 'chase' && s.track && !fs.existsSync(path.join(a.root ? path.resolve(a.root) : ROOT, 'src/tracks', s.track, 'track.ts')) ? { ...s, kind: 'view' } : s);
  if (!shots.length) throw new Error('no shots selected');
  const out = path.resolve(a.out ?? path.join(ROOT, 'out/lookdev'));
  const px = num(a.px, 1280), warmup = num(a.warmup, 20);
  const bo = { ...browserOptsFromArgs(a, `${px}x${Math.round((px * 9) / 16)}`), unthrottled: true };
  const root = bo.root ?? ROOT;
  syncAssets(root);
  let commit = '';
  try { commit = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(); } catch { /* not a checkout */ }

  const refRoot = resolveRoot();
  const load = () => new Map(loadRefs(refRoot, log, 500).map((r) => [r.id, r]));
  let refs = load();
  for (let i = 0; i < 3 && shots.some((s) => s.ref && !refs.has(s.ref)); i++) {
    await new Promise((r) => setTimeout(r, 1500));
    refs = load();
  }
  for (const s of shots) if (s.kind !== 'photo' && s.ref && !refs.has(s.ref)) { log(`${s.id}: unknown mood ref ${s.ref}, capturing without it`); delete s.ref; }
  const refOf = (id: string) => { const r = refs.get(id); if (!r) throw new Error(`unknown ref ${id}`); return r; };
  const forced = a.time ? parseHour(a.time) : undefined;
  const done = new Map<string, Done>();
  const errors = new Set<string>();

  await withHarness(bo, async (h) => {
    const cv = await Canvas.open(h);
    const user = queryFromArgs(a, { quality: 'medium', hud: '0' });
    user.delete('time');
    let live: number | undefined;
    const hour = (s: HeroShot) => forced ?? hourOf(set, s, live);
    const photoOf = async (s: HeroShot) => {
      if (!s.ref) return undefined;
      const bytes = fs.readFileSync(refPath(refRoot, refOf(s.ref))), z = await cv.size(bytes);
      return { bytes, aspect: z.width / z.height, ...z };
    };

    const trackFor = (s: HeroShot): string => a.track ?? s.track ?? set.track;
    for (const track of new Set(shots.filter((s) => s.kind === 'chase').map(trackFor))) {
      const chase = shots.filter((s) => s.kind === 'chase' && trackFor(s) === track);
      const q = new URLSearchParams(user);
      q.set('track', track);
      if (!user.has('autoplay')) q.set('autoplay', '1');
      if (!user.has('countdown')) q.set('countdown', '0');
      if (!user.has('karts')) q.set('karts', '1');
      // A lost WebGL context reloads the page and retries that shot once.
      const s = await openRecovering(h, { query: q });
      const line = await s.eval(() => (window as any).__game.outline(2)[0]);
      live = await s.eval(() => { const g = (window as any).__game; return (g.app?.session?.track?.def?.env?.timeOfDay ?? g.ctx.env.timeOfDay) as number; });
      let t = 0;
      for (const c of chase) {
        const at = snapToRoute(line, c.near!, c.offset ?? 0), hr = hour(c);
        t += c.drive ?? 1.2;
        // Weather persists between grabs in one session, so every grab names it.
        const weather = a.weather ?? c.weather ?? 'clear';
        const still = await captureStill(s, { teleport: at.pose, at: t, time: hr, weather, hud: false, warmup, harness: h, root });
        const people = await s.eval(() => {
          const b = (window as any).__crowds?.sim?.buf;
          if (!b) return null;
          const o: number[] = [];
          for (let i = 0; i < b.count; i++) if (b.fade[i] > 0.3) o.push(b.x[i], b.y[i], b.z[i]);
          return o;
        });
        const crowd = people && still.meta.camera ? countInFrame(still.meta.camera, s.width / s.height, people) : undefined;
        still.errors.forEach((e) => errors.add(e));
        const photo = await photoOf(c);
        done.set(c.id, { shot: c, hour: hr, render: still.data, aspect: s.width / s.height, photo,
          sub: photo ? `Chase camera, ${clock(hr)}. Reference shows the place: ${shortCredit(refOf(c.ref!))}` : `Chase camera on ${track}, ${clock(hr)}`,
          info: { track, weather, routeS: at.s, anchorDist: Math.round(at.dist), crowd, camera: still.meta.camera, env: still.meta.env, perf: still.meta.perf } });
        log(`${c.id} at s=${Math.round(at.s)}${crowd ? `, ${crowd.inFrame} people in frame (${crowd.near} within 40 m)` : ''}`);
      }
      await s.close();
    }

    for (const place of new Set(shots.filter((s) => s.kind === 'indoor').map((s) => s.place!))) {
      const group = shots.filter((s) => s.kind === 'indoor' && s.place === place);
      const q = new URLSearchParams(user);
      q.set('mode', 'freeroam'); q.set('walk', place); q.set('bob', '0'); q.set('time', String(hour(group[0]))); q.set('weather', a.weather ?? 'clear');
      const s = await openRecovering(h, { query: q });
      let t = 0;
      for (const c of group) {
        const hr = hour(c);
        t += 1;
        const still = await s.recover(async () => {
          const cam = await s.eval(async (o) => {
            const w = window as any, sv = w.__game.ctx.services, ex = sv.get('explore'), tr = w.__transit;
            ex?.debug?.hints?.(false);
            await sv.get('interiors')?.preload?.(o.place);
            let pose: any;
            if (o.view) {
              const st = await tr.load(o.place);
              if (!st.def.views[o.view]) throw new Error(`no view ${o.view}; have ${Object.keys(st.def.views).join(', ')}`);
              pose = await tr.view(o.view, o.fov, o.place);
              for (let i = 0; i < 4; i++) tr.summon(i, -8, o.place);
            }
            if (!o.view || (o.eye && o.at)) {
              const [x, y, z] = o.eye!, [tx, ty, tz] = o.at!;
              pose = { pos: { x, y, z }, target: { x: tx, y: ty, z: tz }, fov: o.fov ?? 64 };
            }
            const { pos, target } = pose;
            // Stand the walker just behind the camera so the venue treats the view as occupied.
            const dx = target.x - pos.x, dz = target.z - pos.z, l = Math.hypot(dx, dz) || 1;
            await ex?.walk?.({ pos: { x: pos.x - (dx / l) * 0.6, y: pos.y - 1.6, z: pos.z - (dz / l) * 0.6 }, heading: Math.atan2(-dx, -dz) }, { fade: false });
            return [pos.x, pos.y, pos.z, target.x, target.y, target.z, pose.fov as number] as number[];
          }, { place, view: c.stationView, eye: c.eye, at: c.at, fov: c.fov });
          return captureStill(s, { cam: cam.slice(0, 6), fov: cam[6], at: t, time: hr, weather: a.weather ?? c.weather ?? 'clear', hud: false, warmup, harness: h, root });
        }, c.id);
        still.errors.forEach((e) => errors.add(e));
        const photo = await photoOf(c);
        done.set(c.id, { shot: c, hour: hr, render: still.data, aspect: s.width / s.height, photo,
          sub: `${place}, ${clock(hr)}${photo ? `. Reference: ${shortCredit(refOf(c.ref!))}` : ''}`,
          info: { camera: still.meta.camera, env: still.meta.env, perf: still.meta.perf } });
        log(`${c.id} rendered`);
      }
      await s.close();
    }

    const stills = shots.filter((s) => s.kind === 'photo' || s.kind === 'view');
    const groupOf = (s: HeroShot) => (a['race-photos'] ? trackFor(s) : '');
    for (const g of new Set(stills.map(groupOf))) {
      const photos = stills.filter((s) => groupOf(s) === g);
      const q = new URLSearchParams(user);
      if (a['race-photos']) q.set('track', g); else if (!user.has('mode')) q.set('mode', 'spectate');
      if (set.without) q.set('without', [user.get('without'), set.without].filter(Boolean).join(','));
      const ren = new Renderer(h, { query: q, warmup, settleMs: 30000, hideHud: true });
      try {
        for (const p of photos) {
          const photo = await photoOf(p), hr = hour(p), r = p.kind === 'photo' ? refOf(p.ref!) : undefined;
          const fit = r ? fitSize(photo!.width, photo!.height, px, true) : { width: px, height: Math.round((px * 9) / 16) };
          const size = viewportFor(fit.width, fit.height);
          const rp: { pose: Pose; aboveGround?: number } = r ? resolvePose(r, photo!.aspect, p.fix) : { pose: viewPose(p) };
          const weather = gameWeather(r ?? { id: p.id, file: '', subject: '' }, a.weather ?? p.weather ?? 'clear');
          const res = await ren.render({ pose: rp.pose, aboveGround: rp.aboveGround, ...size, hour: hr, weather });
          res.warnings.forEach((w) => { log(`${p.id}: ${w}`); if (/error/i.test(w)) errors.add(w); });
          const img = await cv.decode(res.image);
          const hints = r ? similarityHints(await cv.decode(photo!.bytes, { long: 320 }), img) : undefined;
          done.set(p.id, { shot: p, hour: hr, render: await cv.encode(img, 'jpeg', 0.92), aspect: size.width / size.height, photo,
            sub: r ? `${p.ref} · ${clock(hr)} · ${shortCredit(r)}` : `Fixed camera, ${clock(hr)}${p.ref ? `. Reference: ${shortCredit(refOf(p.ref))}` : ''}`,
            info: { weather, pose: res.pose, camera: gameCamera(res.pose, size.width / size.height), hints, warnings: res.warnings } });
          log(`${p.id} rendered`);
        }
      } finally { await ren.close(); }
    }

    const tf = path.join(ROOT, 'tools/lookdev/targets.json'), targets: Record<string, Target> = fs.existsSync(tf) ? readJson(tf) : {};
    for (const d of done.values()) {
      const tone = measure(await cv.decode(d.render, { long: TONE_SIZE })), scene = d.shot.scene ?? sceneAt(d.hour);
      // A lost GPU context leaves a flat frame.
      if (tone.contrast < 3 && tone.local < 1) throw new Error(`${d.shot.id} rendered blank${errors.size ? `: ${[...errors][0]}` : ''}`);
      Object.assign(d.info, { scene, tone, refTone: d.photo && measure(await cv.decode(d.photo.bytes, { long: TONE_SIZE })), toneMiss: targets[scene] ? check(tone, targets[scene]) : [] });
    }

    const sources: Src[] = [];
    const cells = shots.map((s): Cell => {
      const d = done.get(s.id)!;
      writeOut(path.join(out, 'renders', `${s.id}.jpg`), d.render);
      if (d.photo) writeOut(path.join(out, 'refs', `${s.id}.jpg`), d.photo.bytes);
      const left = d.photo && { src: sources.push({ bytes: d.photo.bytes }) - 1, aspect: d.photo.aspect, tag: s.kind === 'photo' ? 'Photo' : 'Reference' };
      return { title: `${s.id}  ${s.title} (${clock(d.hour)})`, sub: d.sub, left, right: { src: sources.push({ bytes: d.render }) - 1, aspect: d.aspect, tag: 'Render' } };
    });
    for (const c of cells) writeOut(path.join(out, 'pairs', `${c.title.split(' ')[0]}.jpg`), await cv.draw({ ...layout([c], '', 1600, 1), sources }));
    writeOut(path.join(out, 'sheet.jpg'), await cv.draw({ ...layout(cells, a.title ?? `Hero shots · ${set.track} · ${commit}`), sources }, 'jpeg', 0.88));
    writeOut(path.join(out, 'run.json'), { commit, quality: queryFromArgs(a, { quality: 'medium' }).get('quality'), capturedAt: new Date().toISOString(), gpu: h.renderer, errors: [...errors],
      shots: shots.map((s) => ({ ...s, hour: done.get(s.id)!.hour, credit: s.ref ? credit(refOf(s.ref)) : undefined, ...done.get(s.id)!.info })) });
    await cv.close();
  });
  for (const e of errors) log(`game error: ${e}`);
  console.log(path.join(out, 'sheet.jpg'));
  return 0;
}
