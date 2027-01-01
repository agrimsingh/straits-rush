/** Review staging for the system screens. */
import { fixtureFor, sampleRecords, sampleSeries, stageHud, stageRace } from '../core/fixtures';
import type { Ui } from '../core/types';

export async function stage(id: string, ui: Ui, p: Record<string, any>) {
  if (p.contrast) ui.settings.set('highContrast', true);
  if (p.safe) ui.settings.set('colorSafe', true);
  if (p.calm) ui.settings.set('reducedMotion', true);
  const g = ui.ctx.game as any;

  if (id === 'settings') {
    sampleRecords(ui);
    ui.provide('stagedAutoTier', p.auto || 'high');
    if (p.over) { await stageRace(ui, p, p.over === '1' ? 'race' : p.over); g.pause(true); ui.open('pause'); }
    return;
  }
  if (id === 'confirm') {
    if (p.kind === 'plain') return { title: 'Reset audio settings?', body: 'Everything on this tab returns to its default. Other tabs stay as they are.', confirm: 'Reset', danger: false };
    await stageRace(ui, p); g.pause(true); ui.open('pause');
    return { body: 'Your progress in this race will be lost.' };
  }
  if (id === 'toasts') {
    await fixtureFor(ui, 'demo', { ...p, demo: p.over ?? 'roam' });
    const T = ui.ext('systemToasts');
    T?.hold({ text: 'Riverside quay', sub: 'Postcards 3/5', tone: 'good' });
    T?.hold({ text: p.bad ? 'Errand failed' : 'Chinatown cleared', sub: p.bad ? 'Station Link' : 'Errands 4/4', tone: p.bad ? 'bad' : 'accent' });
    return;
  }
  if (id === 'travel') {
    await fixtureFor(ui, 'demo', { ...p, demo: 'roam' });
    ui.ext('systemToasts')?.cover({ x: -921, z: 291, label: 'Maxwell Food Centre' });
    return;
  }
  if (id !== 'pause') return;
  const r = ui.race;
  if (!r) return;
  const mode = ui.view?.mode;
  if (p.assist) { ui.settings.set('steerAssist', true); }
  if (mode === 'race' || mode === 'gp') { const lap = ui.view!.lap; stageHud(ui, 'roll'); const rd = ui.reader!, up = rd.update.bind(rd); rd.update = () => { const v = up(); v.lap = lap; return v; }; }
  if (mode === 'gp' && !ui.flow.series && ui.catalog.cups.length && ui.catalog.tracks.length) sampleSeries(ui, Number(p.races ?? 2));
  if (p.saved && ui.flow.series) Object.defineProperty(ui.flow.series, 'kept', { value: true });
  if (mode === 'timetrial') {
    sampleRecords(ui);
    stageHud(ui, 'trial');
    const cr = r.sim.services?.clockRun;
    // A frozen race rarely finishes building its pacer.
    if (!cr || (cr.pacerState !== 'ready' && cr.source !== 'mine')) {
      const fake: any = { choice: 'mine', source: 'mine', delta: -0.84, lapDeltas: [-0.62], key: cr?.key, pacerState: 'ready', echo: { time: 138.204 },
        setEcho(c: string) { fake.choice = c; fake.source = c === 'off' ? null : c; fake.echo = c === 'off' ? null : { time: c === 'mine' ? 138.204 : 141.87 }; } };
      (r.sim.services as any).clockRun = fake;
    }
  }
  if (mode === 'freeroam') {
    await ui.ext('cityMap')?.ready;
    const spot = ui.ext('cityMap')?.safeSpot?.(Number(p.x ?? -160), Number(p.z ?? -20));
    if (spot && r.track.def.inCity !== false) g.teleport(r.focus, { pos: { x: spot.x, y: ui.ctx.world.groundHeight(spot.x, spot.z) + 0.1, z: spot.z }, heading: spot.heading });
    const s: any = { active: p.errand ? { id: 'demo', name: 'Five-Foot Slalom', kind: 'gates', status: 'running', remaining: 38.4, progress: 7, goal: 12, gold: 52, onGold: true, def: { description: 'Thread the gates along the shophouse fronts without losing your line.' } } : null };
    ui.provide('stagedRoam', {
      session: s, retry() { ui.toast({ text: 'Errand restarted', icon: 'restart' }); return true; },
      quit() { s.active = null; return true; },
      districts: () => [{ errands: 24, passed: 9, gold: 4, collectibles: 30, collected: 11 }],
    });
    if (!p.errand) ui.service.setWaypoint({ x: 760, z: -420, label: 'Helix Bridge' });
  }
  ui.reader?.update();
  if (p.then === 'settings') setTimeout(() => ui.open('settings', { tab: p.tab }), 50);
}
