/** Review staging for ?demo=roam* and ?screen=map. */
import type { MapMarker } from '../api';
import { sampleRecords } from '../core/fixtures';
import type { Ui } from '../core/types';
import { sampleTracks } from '../core/content';
import { trackInfo } from '../core/catalog';
import { goldFor, rivalsNow, type Cruise } from './cruise';
import { start } from './kit';
import { kit } from './shared';

const ERRANDS: [string, string, number, number, number, string, MapMarker['done']?][] = [
  ['Kopi Delivery', 'Raffles Place', -215, 330, 1, 'Carry a full tray of kopi to Boat Quay. Hard knocks spill the order.', 'gold'],
  ['Courier Chase', 'Raffles Place', -60, 130, 2, 'A rival has the last parcel. Catch them before the bayfront.'],
  ['Five-Foot Slalom', 'Chinatown', -930, 60, 2, 'Link drifts through the gates along the shophouse fronts.', true],
  ['Station Link', 'Chinatown', -860, -190, 3, 'Beat the train to the far exit.'],
  ['Helix Thread', 'Bayfront', 760, -420, 2, 'Grind the rails of the Helix Bridge without losing your line.', true],
  ['Supertree Descent', 'Gardens by the Bay', 1110, 20, 3, 'Glide through the rings between the Supertrees.'],
  ['Chope Patrol', 'Civic District', 60, -720, 1, 'Claim more zones than a rival in sixty seconds.'],
  ['Gantry Gates', 'Downtown', -420, 520, 2, 'Hold your pace through every gantry gate.'],
];

export async function stage(ui: Ui, name: string, p: Record<string, any>) {
  const ext = start(ui); await ext.ready;
  const K = kit(ui), M = K.model;
  if (p.hour !== undefined) M.fixedClock = Number(p.hour) * 3600;
  if (p.colorSafe) ui.settings.set('colorSafe', true);
  if (p.contrast) ui.settings.set('highContrast', true);
  if (p.device === 'touch') ui.input.setDevice('touch');
  if (p.still) ui.settings.set('reducedMotion', true);

  if (!M.courseList().length && (p.extras || (name !== 'map' && p.plain === undefined))) {
    const add = sampleTracks().map((t) => trackInfo(t));
    ui.catalog.allTracks.push(...add); ui.catalog.tracks = add;
  }
  M.bump();
  const cruise = M.cruise;
  const dress = (c: Cruise) => {
    (c.errands ?? []).forEach((e, i) => {
      const home = e.district === c.errands![0].district;
      if (!p.all && !home && i >= 6 && i % 3 === 0) return;
      const s = c.progress.of(e.id), gold = goldFor(e) ?? e.time * 0.8; s.found = true; s.grade = home ? (i % 2 ? 'gold' : 'pass') : [null, 'gold', null, 'pass', null, 'gold'][i % 6] ?? null;
      s.best = !s.grade ? null : e.objective.type === 'stunts' ? gold : s.grade === 'gold' ? gold * 0.97 : (gold + e.time) / 2;
    });
    c.progress.data.collected = (c.collectibles ?? []).slice(0, 2).map((x) => x.id);
    c.progress.data.credits = 1240;
    c.equip?.('livery_tiger'); c.equip?.('trim_0');
    c.revision++;
  };
  if (cruise && (p.errands || name === 'rewards' || name === 'objective' || name === 'walk' || name === 'offer')) { dress(cruise); M.dressPreview = dress; }
  else {
    if (p.errands || name === 'objective' || name === 'walk') ERRANDS.forEach(([n, district, x, z, difficulty, description, done], i) => ui.service.addMarker({ id: `errand:${i}`, kind: 'errand', name: n, district, x, z, difficulty, description, done, travel: true }));
    if (p.errands) ([[300, -60, true], [-1000, 300, false], [130, -1000, false]] as [number, number, boolean][]).forEach(([x, z, done], i) => ui.service.addMarker({ id: `card:${i}`, kind: 'collectible', name: `Postcard ${i + 1}`, x, z, done }));
  }
  if (p.visit) {
    const st = M.net.stations.filter((s) => s.codes.length > 1);
    ui.ctx.services.provide('transit', { clock: () => ui.ctx.env.timeOfDay * 3600, stations: () => st.map((s) => ({ id: s.id, name: s.name, codes: s.codes, lines: s.lines, pos: { x: s.x, y: 4, z: s.z }, interior: true, crowding: 0.5 })), lines: () => [], visit: async () => ui.toast('Arrived at the station') });
    ui.ctx.services.provide('explore' as string, { mode: 'kart', active: true, player: () => { const k = ui.race!.sim.karts[0]; return { pos: k.pos, heading: k.heading }; }, walk: async () => {}, drive: async () => {}, destinations: () => [{ id: 'maxwell', name: 'Maxwell Food Centre', kind: 'venue', pos: { x: -921, y: 4, z: 291 } }, { id: 'gallery', name: 'National Gallery atrium', kind: 'venue', pos: { x: -160, y: 4, z: -800 } }, { id: 'bumboat', name: 'River bumboat', kind: 'ride', pos: { x: -760, y: 4, z: -640 } }], goTo: async () => true });
  }

  const r = ui.race;
  if (name === 'rewards') return;
  const place = (x: number, z: number, heading?: number) => {
    if (!r) return;
    const a = heading === undefined ? M.city.arrival(x, z) ?? { x, z, heading: 0 } : { x, z, heading };
    ui.ctx.game.teleport(r.focus, { pos: { x: a.x, y: ui.ctx.world.groundHeight(a.x, a.z) + 0.05, z: a.z }, heading: a.heading });
    (ui.ctx.game as any).advance?.(0.1); // lets gameplay notice the arrival
    (ui.ctx.game as any).renderNow?.(30);
  };
  const g = ui.ctx.game as any;
  if (p.live && g.loop) g.loop.timeScale = 1;

  if (name === 'map') {
    sampleRecords(ui);
    if (p.home) { ui.ctx.game.stop(); ui.open('home'); }
    else place(-150, 20);
    if (p.wp) { const m = M.marker(p.wp) ?? M.marker('helix-bridge'); if (m) ui.service.setWaypoint({ x: m.x, z: m.z, label: m.name }); }
    return;
  }

  K.stage = { freeze: !p.live, quiet: p.banner === '0' };
  ext.roam.onRaceEnd?.(r!); place(130, 420); ext.roam.onRaceStart?.(r!, ui.reader!);
  const courses = M.courseList();
  const look = () => { const q = M.player()!; const dx = -Math.sin(q.heading), dz = -Math.cos(q.heading); return { x: q.x + dx * 420 - dz * 120, z: q.z + dz * 420 + dx * 120 }; };
  if (name === 'roam') {
    place(-160, -20);
    const w = look(); if (!p.plain) ui.service.setWaypoint({ ...w, label: 'Riverside meeting point' });
  } else if (name === 'entry') {
    const c = courses[Number(p.n ?? 0)] ?? courses[0];
    if (c) { const b = c.radius * 0.6, h = c.entry.heading; place(c.entry.x + Math.sin(h) * b, c.entry.z + Math.cos(h) * b, h); }
  } else if (name === 'objective' && cruise) {
    const list = cruise.errands ?? [], e = list.find((x) => x.id === p.errand || x.objective.type === p.errand) ?? list.find((x) => x.objective.type === 'gates') ?? list[0];
    if (e) M.roamService?.start?.(e.id);
    g.advance?.(3.2);
    // Take the first two checkpoints so the panel shows progress.
    const run = cruise.active, gates: any[] = (e?.objective as any)?.gates ?? [];
    if (run && p.t === undefined && gates.length > 3) for (let i = 0; i < 2; i++) { const q = gates[i], n = gates[i + 1]; place(q.x, q.z, Math.atan2(q.x - n.x, q.z - n.z)); run.remaining -= 3; run.elapsed += 3; }
    if (p.t !== undefined) { (cruise as any).retry(); g.advance?.(Number(p.t)); }
    ui.service.objective(cruise.objective?.() ?? null);
    if (run?.kind === 'claim' && p.t === undefined) {
      // Run on until the rival is partway through a zone.
      const held = () => r!.sim.entities.some((q) => q.alive && q.type === 'errandZone' && q.data.rival > 0.55);
      for (let i = 0; i < 80 && !held(); i++) g.advance?.(0.25);
      ui.service.objective(cruise.objective?.() ?? null);
    }
  } else if (name === 'duel' && cruise) {
    const v = rivalsNow(cruise).find((q) => q.def.district === 'marina-bay') ?? rivalsNow(cruise)[0];
    if (v) {
      if (p.run || p.end) {
        M.roamService?.start?.(v.def.duel.id); g.advance?.(4.5);
        if (p.end) { (cruise as any).end(p.end === 'lost' ? 'failed' : 'passed', p.end === 'lost' ? 'escaped' : null); g.advance?.(0.1); }
        else ui.service.objective(cruise.objective?.() ?? null);
      } else {
        place(v.x + Math.sin(v.heading) * 8, v.z + Math.cos(v.heading) * 8, v.heading);
        for (let i = 0; i < 20 && !cruise.offer; i++) { g.advance?.(0.1); const n = rivalsNow(cruise).find((q) => q.def === v.def)!; place(n.x + Math.sin(n.heading) * 7, n.z + Math.cos(n.heading) * 7, n.heading); }
        const n = rivalsNow(cruise).find((q) => q.def === v.def)!; place(n.x + Math.sin(n.heading) * 13, n.z + Math.cos(n.heading) * 13, n.heading);
      }
    }
  } else if (name === 'offer' && cruise) {
    const e: any = (cruise.errands ?? []).find((x) => x.id === (p.errand ?? 'kopi_delivery')) ?? cruise.errands?.[0];
    if (e) place(e.start.x, e.start.z, cruise.headingFor?.(e));
  } else if (name === 'walk' && cruise) {
    const e: any = (cruise.errands ?? []).find((x) => x.district === 'chinatown') ?? cruise.errands?.[0];
    if (e) { place(-900, 120); ui.service.setWaypoint({ x: e.start.x, z: e.start.z, label: e.name }); }
    K.stage.mode = 'foot';
  } else if (name === 'objective') {
    place(-330, 300);
    ui.service.objective({ title: 'Kopi Delivery', detail: 'Get the order to Boat Quay. Go easy on the kerbs.', time: 42.6, done: 3, goal: 5 });
    ui.service.setWaypoint({ ...look(), label: 'Boat Quay' });
  } else if (name === 'transit') {
    const s = M.net.station('raffles-place')!;
    place(s.x, s.z);
    K.stage.mode = 'foot';
    K.stage.station = { name: s.name, codes: s.codes, level: 'Concourse', next: M.net.departures(s, M.clock()).slice(0, 2) };
    ui.service.prompt({ id: 'demo', label: 'Take the escalator down', detail: 'Platforms A and B', icon: 'mrt', onTrigger: () => {} });
    g.renderNow?.(1);
    ui.service.announce(s.name, 'MRT station');
  } else if (name === 'walk') {
    place(-900, 120);
    K.stage.mode = 'foot';
    ui.service.prompt({ id: 'demo', label: 'Start Five-Foot Slalom', detail: 'Errand · about 40 seconds', icon: 'errand', onTrigger: () => {} });
    const e = ui.feed.markers.get('errand:3'); if (e) ui.service.setWaypoint({ x: e.x, z: e.z, label: e.name });
  }
  g.renderNow?.(2);
  try { await Promise.race([g.settle?.(), new Promise((res) => setTimeout(res, 4000))]); } catch { /* draw what is there */ }
  g.renderNow?.(2);
}
