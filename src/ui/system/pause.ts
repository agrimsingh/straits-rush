/** Pause overlay, shaped by the mode being played. */
import { art, icon, MODE_COLORS } from '../brand';
import { append, fitOutline, fmtDelta, fmtDist, fmtTime, frag, h, outlinePath, suffix, text } from '../core/dom';
import type { Standing } from '../core/series';
import type { Hint, Screen, ScreenHandle, Selection, Ui } from '../core/types';
import { btn, clamp, eyebrow, stepRow, wireFocus, type Row } from './kit';
import { assistOpts, optRow, val } from './options';
import { assistsDeferred, isRaceAssist, safe } from './support';

type EchoChoice = Selection['echo'];

export const roamService = (ui: Ui): any => (ui.demo && ui.ext('stagedRoam')) || ui.svc('uiRoam', 'freeroam') || ui.race?.sim.services?.freeroam;
export function activeErrand(ui: Ui): { svc: any; e: any } | null {
  return safe(() => {
    const svc = roamService(ui);
    if (!svc) return null;
    const s = svc.session ?? (svc.active !== undefined ? svc : null);
    const e = s?.active;
    return e ? { svc: svc.retry || svc.quit ? svc : s, e } : null;
  }, null) ?? null;
}

const onFoot = (ui: Ui) => { const m = safe<string>(() => ui.svc('explore')?.active !== false ? ui.svc('explore')?.mode : 'kart'); return m && m !== 'kart' ? m : ui.ctx.game.traversal ? 'ride' : ''; };

/** Put the player back somewhere sensible once play resumes. */
export function recover(ui: Ui) {
  const r = ui.race;
  ui.flow.resume();
  if (!r) return;
  const ext = ui.svc('uiRoam', 'freeroam');
  try {
    if (ext?.recover) { ext.recover(); return; }
    const ex = ui.svc('explore'), m = onFoot(ui);
    if (m) {
      if (ex?.mode === 'foot' && typeof ex.recover === 'function') { ex.recover(true); return; }
      if (ex?.mode && ex.mode !== 'kart' && ex.drive) { void Promise.resolve(ex.drive()).catch((e) => console.warn('[ui] recover', e)); return; }
      if (m === 'ride' && ui.ctx.game.traversal) ui.ctx.game.setTraversal(null);
    }
    const k = r.sim.karts[r.focus];
    if (k && typeof r.sim.controller?.respawn === 'function') { r.sim.controller.respawn(k, r.sim); return; }
    const spot = k && safe<{ x: number; z: number; heading: number } | null>(() => ui.ext('cityMap')?.safeSpot?.(k.pos.x, k.pos.z));
    if (k && spot) {
      const gy = ui.ctx.world.groundHeight(spot.x, spot.z), hit = r.track.groundAt({ x: spot.x, y: gy + 3, z: spot.z }, 2);
      ui.ctx.game.teleport(r.focus, { pos: { x: spot.x, y: (hit?.y ?? gy) + 0.1, z: spot.z }, heading: spot.heading });
    }
  } catch (e) { console.warn('[ui] recover', e); ui.toast({ text: 'Could not recover here', sub: 'Try travelling somewhere from the map.', tone: 'bad' }); }
}

export function echoChoiceOf(cr: any, fallback: EchoChoice): EchoChoice {
  const c = cr?.choice;
  return c === 'mine' || c === 'pacer' || c === 'off' ? c : c === 'auto' ? 'mine' : fallback;
}
const echoTime = (e: any): number | null => { const t = e?.header ? e.header.time * (e.header.stretch ?? 1) : e?.time; return Number.isFinite(t) && t > 0 ? t : null; };
export function echoNote(cr: any, c: EchoChoice): string {
  if (c === 'off') return 'Solo run';
  if (!cr) return 'Applies on retry';
  if (cr.source === 'custom') return 'Custom echo';
  const t = echoTime(cr.echo), at = t ? fmtTime(t, 2) : '';
  if (cr.source === 'mine') return at;
  if (cr.source === 'pacer') return c === 'mine' ? 'Pacer until you set a time' : at;
  return cr.pacerState === 'building' ? 'Pacer is warming up' : 'No echo available';
}

const stat = (label: string, value: Node | string, cls = '') => h(`div.sy-stat${cls ? '.' + cls : ''}`, null, h('small', null, label), h('b', null, value));
const bigPlace = (n: number) => h('span.sy-place.sr-display', null, n, h('sup', null, suffix(n)));
const mono = (s: string) => h('span.sr-mono', null, s);
const avatar = (ui: Ui, id: string) => h('span.sy-avatar', null, art(ui, 'racer', id));

function course(ui: Ui): Node | null {
  const v = ui.view, t = ui.race?.track;
  if (!v || !t) return null;
  return safe(() => {
    const W = 360, H = 220, pts = Array.from({ length: 141 }, (_, i) => t.sampleAt((i / 140) * t.length).center);
    const f = fitOutline(pts, W, H, 16), d = outlinePath(pts, f, t.loop);
    const dot = (k: (typeof v.karts)[number], me: boolean) => `<circle cx="${f.X(k.state.pos.x).toFixed(1)}" cy="${f.Y(k.state.pos.z).toFixed(1)}" r="${me ? 9 : 5}" class="${me ? 'me' : 'them'}"/>`;
    return frag(`<svg class="sy-course" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${d}" class="halo"/><path d="${d}" class="ln"/>${v.karts.filter((k) => k.index !== v.me.index && !k.out).map((k) => dot(k, false)).join('')}${dot(v.me, true)}</svg>`);
  }, null) ?? null;
}

function standingRows(ui: Ui, table: Standing[]) {
  const top = table.slice(0, 5), me = table.find((s) => s.isPlayer);
  if (me && !top.includes(me)) top[4] = me;
  return h('ol.sy-table', null, top.map((s) => h('li', { class: s.isPlayer ? 'is-me' : '' }, h('b.sr-display', null, s.rank), avatar(ui, s.racerId), h('span', null, s.name || ui.catalog.racer(s.racerId).name, s.isPlayer && h('em', null, 'You')), mono(`${s.points} pts`))));
}

export function pauseScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const f = ui.flow, c = ui.catalog, v = ui.view, r = ui.race;
  const s = f.series;
  const mode = s ? 'gp' : v?.mode ?? 'race';
  const roam = mode === 'freeroam', trial = mode === 'timetrial';
  const M = c.mode(mode);
  const def = r?.track.def;
  const track = def ? c.track(def.id) : c.track(f.sel.trackId);
  const trackName = track?.name ?? def?.name ?? '';
  const cls = s?.speedClass ?? r?.sim.config.speedClass ?? f.sel.speedClass;
  const cr = trial ? safe(() => r?.sim.services?.clockRun) : null;
  const errand = roam ? activeErrand(ui) : null;
  const fromRoam = !roam && !!(f as any).roam;
  let busy = false;

  const ask = async (title: string, body: string, confirm: string, then: () => void, danger = true) => {
    if (busy) return;
    busy = true;
    const ok = await ui.confirm({ title, body, confirm, danger });
    busy = false;
    if (ok && ui.top === 'pause') then();
  };
  const act = (label: string, ic: string, on: () => void, o: Parameters<typeof btn>[3] = {}) => btn(label, ic, on, { group: 'acts', ...o, cls: 'sy-act' });

  const resume = act('Resume', 'play', () => f.resume(), { primary: true, id: 'resume' });
  resume.dataset.silent = '1';
  const acts: HTMLElement[] = [resume];
  if (roam) {
    if (errand) {
      const n = errand.e.name || 'this errand';
      const run = (fn: 'retry' | 'quit') => { f.resume(); const ok = safe<unknown>(() => errand.svc[fn](), false); if (ok === false) ui.toast({ text: fn === 'retry' ? 'That errand cannot restart now' : 'No errand to quit', tone: 'bad' }); };
      if (errand.svc.retry) acts.push(act('Retry errand', 'restart', () => run('retry'), { id: 'retry' }));
      if (errand.svc.quit) acts.push(act('Quit errand', 'close', () => void ask('Quit this errand?', `Your progress in ${n} will be lost. You can start it again later.`, 'Quit errand', () => run('quit')), { id: 'quit-errand' }));
    }
    if (ui.has('map')) acts.push(act('City map', 'map', () => ui.open('map'), { id: 'map' }));
    if (ui.has('rewards') && safe(() => ui.race?.sim.services?.freeroam?.rewards?.().length, 0)) acts.push(act('Rewards', 'trophy', () => ui.open('rewards'), { id: 'rewards' }));
    const foot = onFoot(ui);
    acts.push(act(foot === 'foot' ? 'Get unstuck' : foot ? 'Return to kart' : 'Recover to road', foot ? 'locate' : 'anchor', () => recover(ui), { id: 'recover' }));
  } else if (s) {
    acts.push(act(s.round > 0 ? 'Restart cup' : 'Restart race', 'restart', () => void ask(s.round > 0 ? 'Restart cup?' : 'Restart race?', s.round > 0 ? 'All points in this cup will be cleared and you start again from the first race.' : 'This race starts over from the grid.', 'Restart', () => void f.restart()), { id: 'restart' }));
  } else if ((f.watching ?? -1) >= 0) {
    acts.push(act('Results', 'list', () => f.showResults?.(), { id: 'results' }), act('Restart', 'restart', () => void f.restart(), { id: 'restart' }));
  } else {
    acts.push(act(trial ? 'Retry' : 'Restart', 'restart', () => (trial ? void f.restart() : void ask('Restart race?', 'This race starts over from the grid.', 'Restart', () => void f.restart())), { id: 'restart' }));
  }
  if (!roam && ui.has('map') && ui.race?.track.def.inCity && ui.race.sim.services?.edge) acts.push(act('Course map', 'map', () => ui.open('map'), { id: 'map' }));
  acts.push(act('Settings', 'settings', () => ui.open('settings'), { id: 'settings' }));
  if (fromRoam && !s) acts.push(act('Back to the city', 'compass', () => (trial ? void f.returnToRoam() : void ask('Leave this race?', 'Your progress in this race will be lost.', 'Leave', () => void f.returnToRoam())), { id: 'city' }));
  const kept = !!s?.kept;
  acts.push(act(kept ? 'Save and quit' : 'Quit to home', 'home', () => {
    if (roam && !errand) f.quit();
    else if (s && kept) void ask('Save and quit?', `Your cup points are saved. This race starts over when you continue with race ${s.round + 1} of ${s.rounds}.`, 'Save and quit', () => f.quit(), false);
    else if (s) void ask('Leave this cup?', 'Your points in this cup will be lost.', 'Leave', () => f.quit());
    else if (trial) f.quit();
    else if (roam) void ask('Quit to home?', 'Your progress in this errand will be lost.', 'Quit', () => f.quit());
    else void ask('Quit to home?', 'Your progress in this race will be lost.', 'Quit', () => f.quit());
  }, { id: 'quit', kind: kept ? '' : 'danger' }));

  // Quick toggles sit in their own block so they never read as actions.
  const rows: Row[] = [];
  let echo = echoChoiceOf(cr, f.sel.echo);
  if (trial && typeof cr?.setEcho === 'function') {
    rows.push(stepRow<EchoChoice>(ui, { id: 'echo', label: 'Echo', icon: 'echo', choices: [{ v: 'mine', label: 'My best' }, { v: 'pacer', label: 'Pacer' }, { v: 'off', label: 'Off' }],
      get: () => echo, set: (x) => { echo = x; f.setSel({ echo: x }); safe(() => cr?.setEcho?.(x)); }, note: () => echoNote(cr, echo) }));
  }
  const about = h('p.sy-quick-about');
  for (const d of assistOpts(ui)) {
    if (isRaceAssist(d.key) && (assistsDeferred(ui) || ui.view?.mode === 'freeroam')) continue;
    const row = optRow(ui, { ...d, note: undefined }, () => text(about, (val(d.desc) ?? '').replace(' Changes apply when you retry this run.', '')), { icon: true });
    row.dataset.about = '1';
    rows.push(row);
  }

  const where = () => {
    const ex = safe(() => ui.svc('explore')), p = safe(() => (ex?.active ? ex.player()?.pos : null)) ?? v?.kart.pos;
    const m = ui.ext('cityMap');
    return { street: (p && safe<string | null>(() => m?.streetAt?.(p.x, p.z))) || '', area: (p && safe<string | null>(() => m?.districtAt?.(p.x, p.z))) || '' };
  };

  const title = h('h2'), area = h('div.sy-where');
  const card = h('aside.sy-status', { style: `--c:${MODE_COLORS[mode] ?? 'var(--sr-channel)'}` });
  const head = h('div.sy-status-head', null, s && eyebrow(s.cup.name, mode), title, area);
  card.appendChild(head);
  const paintWhere = () => { const w = where(); text(title, w.area || w.street || (track && def?.inCity === false ? trackName : 'Singapore')); text(area, w.area ? w.street : ''); };

  if (roam) {
    paintWhere();
    const m = ui.ext('cityMap');
    if (m) safe(() => void Promise.resolve(m.ready).then(paintWhere));
    if (errand) {
      const e = errand.e, stunts = e.kind === 'stunts' || e.kind === 'stunt';
      const goal = Number(e.goal) || 0, prog = Number(e.progress) || 0;
      const TALLY: Record<string, string> = { collect: 'Collected', gates: 'Gates', chase: 'Tags', shadow: 'Held', claim: 'Claimed' };
      const counted = goal > 1 && (Object.hasOwn(TALLY, e.kind ?? '') || stunts || !e.kind);
      const left = Number(e.remaining ?? ui.feed.objective?.time);
      append(card, [h('div.sy-errand', null,
        eyebrow('Errand in progress', 'errand'), h('h2', null, e.name || ui.feed.objective?.title || 'Errand'),
        (ui.feed.objective?.detail || e.def?.description) && h('p', null, ui.feed.objective?.detail || e.def?.description),
        h('div.sy-stats', null, Number.isFinite(left) && e.remaining !== undefined && stat('Time left', mono(fmtTime(left, 1))), counted && stat(stunts ? 'Points' : TALLY[e.kind] ?? 'Collected', mono(e.kind === 'shadow' ? `${Math.floor(prog)}/${goal} s` : `${prog}/${goal}`)), !counted && e.targetDistance > 0 && stat('To go', mono(fmtDist(e.targetDistance)))),
        counted && h('div.sy-bar', null, h('i', { style: `width:${clamp(prog / goal, 0, 1) * 100}%` })),
        e.gold != null && e.onGold !== undefined && h(`div.sy-flag${e.onGold ? '.is-gold' : ''}`, null, icon(e.onGold ? 'trophy' : 'info'), e.onGold ? 'On pace for gold' : 'Gold is out of reach this time'))]);
      card.prepend(card.lastElementChild!);
      head.classList.add('is-minor');
    } else {
      const ds = safe<any[]>(() => roamService(ui)?.districts?.() ?? ui.race?.sim.services?.freeroam?.districts?.(), []) ?? [];
      const sum = (k: string) => ds.reduce((n, d) => n + (Number(d[k]) || 0), 0);
      const E = sum('errands'), P = sum('collectibles');
      if (E || P) append(card, [h('div.sy-stats', null, E > 0 && stat('Errands done', `${sum('passed')}/${E}`), E > 0 && stat('Gold', String(sum('gold'))), P > 0 && stat('Postcards', `${sum('collected')}/${P}`))]);
      const w = ui.feed.waypoint, k = v?.kart.pos;
      if (m?.draw && k && def?.inCity !== false) {
        const cv = h('canvas.sy-citymap', { width: '0', height: '0' });
        const box = h('div.sy-city', { 'aria-hidden': 'true' }, cv, h('i'));
        card.insertBefore(box, head.nextSibling);
        const paint = () => safe(() => {
          const W = box.clientWidth, H = box.clientHeight; if (!W || !H) return;
          const d = Math.min(2, devicePixelRatio || 1); cv.width = W * d; cv.height = H * d;
          m.draw(cv.getContext('2d'), { x: k.x, z: k.z, rotation: 0, scale: W / 1100, w: W, h: H });
        });
        requestAnimationFrame(paint);
        void Promise.resolve(m.ready).then(() => { paint(); setTimeout(paint, 400); });
      }
      append(card, [w ? h('div.sy-flag', null, icon('waypoint'), `${w.label || 'Waypoint'}${k ? ` · ${fmtDist(Math.hypot(w.x - k.x, w.z - k.z))}` : ''}`) : h('p.sy-aside-note', null, 'No rush. The city will keep for five minutes.')]);
    }
  } else {
    text(title, trackName || M.name); text(area, [track?.area, c.speedClass(cls).name].filter(Boolean).join(' · '));
    if (v) {
      const lap = v.knockout ? stat('Leg', mono(`${v.knockout.leg}/${v.knockout.legs}`)) : stat(v.sprint ? 'Section' : 'Lap', mono(`${v.lap}/${v.laps}`));
      append(card, [h('div.sy-stats', null, !trial && v.total > 1 && stat('Position', h('span', null, bigPlace(v.place), h('span.sy-of', null, ` / ${v.total}`))), lap, stat('Time', mono(fmtTime(v.clock, trial ? 3 : 1))))]);
    }
    if (s) {
      append(card, [h('div.sy-rounds', null, h('span', null, `Race ${Math.min(s.round + 1, s.rounds)} of ${s.rounds}`), h('span.sy-roundbar', null, Array.from({ length: s.rounds }, (_, i) => h('i', { class: i < s.round ? 'done' : i === s.round ? 'now' : '' }))))]);
      if (s.round > 0 && s.table.length) append(card, [eyebrow('Standings'), standingRows(ui, s.table)]);
      else append(card, [course(ui)]);
    } else if (trial) {
      const assisted = !!safe(() => cr?.key?.assisted ?? ui.settings.assisted);
      const best = def ? safe(() => ui.records.best(def.id, cls, assisted)) : null;
      const dl = cr?.delta ?? v?.delta;
      append(card, [h('div.sy-stats', null, stat(assisted ? 'Assisted best' : 'Personal best', best ? mono(fmtTime(best.time)) : 'None yet'), typeof dl === 'number' && v && v.clock > 0.5 && stat(`${dl < 0 ? 'Ahead of' : 'Behind'} ${cr?.source === 'mine' ? 'best' : cr?.source === 'pacer' ? 'pacer' : 'echo'}`, h(`span.sr-mono.${dl < 0 ? 'sr-gain' : 'sr-loss'}`, null, fmtDelta(dl))))]);
      const laps = v?.me.lapTimes ?? [];
      if (laps.length) append(card, [h('ol.sy-laps', null, laps.slice(-5).map((t, i0) => { const i = Math.max(0, laps.length - 5) + i0, d = cr?.lapDeltas?.[i]; return h('li', null, h('span', null, `${v!.sprint ? 'Section' : 'Lap'} ${i + 1}`), mono(fmtTime(t)), h(`span.sr-mono${typeof d === 'number' ? (d < 0 ? '.sr-gain' : '.sr-loss') : ''}`, null, typeof d === 'number' ? fmtDelta(d) : '')); }))]);
      if (laps.length < 3) append(card, [course(ui)]);
    } else append(card, [course(ui)]);
  }
  if (v) {
    const me = v.me, rc = c.racer(me.racerId), kt = c.kart(me.kartId);
    const cupMe = s && s.round > 0 ? s.player : null;
    if (!(cupMe && card.querySelector('.sy-table .is-me'))) append(card, [h('div.sy-driver', null, avatar(ui, rc.id), h('span', null, h('b', null, rc.name), h('small', null, kt?.name ?? '')))]);
  }

  const quick = rows.length ? h('section.sy-quick', { 'aria-label': 'Quick settings' }, eyebrow(trial ? 'Echo and assists' : 'Assists', 'assist'), rows, about, assistsDeferred(ui) && h('small.sy-quick-note', null, 'Assists apply when you retry. Assisted runs keep separate records.')) : null;
  const el = h(`div.sy-pause${acts.length + rows.length > 7 ? '.is-dense' : ''}`, null,
    h('div.sy-pause-col.sr-scroll', null, h('header', null, eyebrow(M.name, mode), h('h1', null, 'Paused')), h('nav.sy-acts', null, acts), quick),
    card);
  if (!v) el.classList.add('is-bare');
  const want = ui.demo && p.focus ? rows.find((x) => x.dataset.nav === p.focus) : undefined;
  if (want) { delete resume.dataset.navPrimary; want.dataset.navPrimary = '1'; }
  wireFocus(el, (x) => hd.focus.focus(x, false));
  const sync = () => { for (const x of rows) x.redraw(); };

  let shownAct = 'Select';
  const actLabel = () => { const x = hd.focus.current as Row | null; return x?.getAttribute('aria-disabled') === 'true' ? 'Locked' : x?.act ?? 'Select'; };
  return {
    el,
    hints: () => { shownAct = actLabel(); const o: Hint[] = [{ action: 'confirm', label: shownAct }]; if (roam && ui.has('map') && ui.input.device !== 'gamepad') o.push({ action: 'map', label: 'Map' }); o.push({ action: 'back', label: 'Resume' }); return o; },
    update: () => { if (actLabel() !== shownAct) hd.refresh(); },
    onNav(e) {
      if (e.action === 'map' && roam && ui.has('map')) { ui.sfx('select'); ui.open('map'); return true; }
      if (e.action === 'left' || e.action === 'right') {
        const x = hd.focus.current;
        if (x?.getAttribute('aria-disabled') === 'true') { ui.sfx('error'); return true; }
        if (x?.dataset.navGroup === 'acts') return true;
      }
      if ((e.action === 'up' || e.action === 'down') && hd.focus.current) {
        const items = hd.focus.items(), i = items.indexOf(hd.focus.current), n = (i + (e.action === 'down' ? 1 : -1) + items.length) % items.length;
        hd.focus.focus(items[n]); ui.sfx('move');
        if (n === 0) (items[n].closest('.sy-pause-col') as HTMLElement).scrollTop = 0;
        return true;
      }
    },
    onResume: sync,
  };
}
