import { append, cap, fmtTime, h, ordinal } from '../../core/dom';
import type { KoOutcome } from '../../core/knockout';
import type { RaceResult, ResultRow } from '../../core/raceView';
import type { Outcome, Screen, ScreenHandle, Ui } from '../../core/types';
import { leaveTo } from '../../menus/kit';
import { headline, route } from '../kit';
import { frameOf } from '../plates';
import { award, bigPlace, boardHead, classMark, delta, driverCut, emptyScreen, fast, fig, figs, firstFrame, hueOf, kick, lane, laneHead, medal, METAL_HUE, num, page, pos, rowNav, scroller, stamp, still, targets, trackShot, trackView, who, type Acts } from './parts';

function verdict(n: number, of: number, out = false) {
  if (out) return 'Caught at the gate this time. Go again?';
  if (n === 1) return 'Shiok! First across the line.';
  if (n <= 3) return 'A podium finish. Well driven.';
  if (n <= Math.ceil(of / 2)) return 'Solid drive. The podium’s close.';
  if (n <= of - 2) return 'A few places left out there for next time.';
  return 'Long day at the office. Go again?';
}
const lapWord = (ui: Ui, id: string) => (ui.catalog.track(id)?.layout === 'sprint' ? 'Section' : 'Lap');
const gapText = (r: RaceResult, x: ResultRow, i: number) => (i === 0 ? fmtTime(x.time) : `${x.estimated ? '≈' : ''}+${(x.gap || x.time - r.rows[0].time).toFixed(3)}`);
const cls = (x: ResultRow, out = x.out) => [x.isPlayer && 'is-me', out && 'is-out'].filter(Boolean).join(' ');

function raceTable(ui: Ui, r: RaceResult, points: boolean) {
  const lapCell = (e: HTMLElement) => { e.dataset.l = lapWord(ui, r.trackId) === 'Lap' ? 'Lap' : 'Sec'; return e; };
  const fastest = Math.min(...r.rows.map((x) => (x.bestLap > 0 && !x.estimated ? x.bestLap : Infinity)));
  return h(`div.rs-lanes.rs-race${points ? '.has-pts' : ''}`, { role: 'table', 'aria-label': 'Race result' },
    laneHead('Pos', 'Driver', num(`Best ${lapWord(ui, r.trackId).toLowerCase()}`, 'rs-lap'), num('Time'), points ? num('Pts') : null),
    r.rows.map((x, i) => lane(i, cls(x), x.color, pos(x.place), who(ui, x),
      lapCell(num(x.bestLap > 0 ? [x.bestLap === fastest && fast(), fmtTime(x.bestLap)] : '–', `rs-lap${x.bestLap === fastest ? '.is-best' : ''}`)),
      num(x.out ? 'Out' : gapText(r, x, i), 'rs-time'),
      points && num(`+${x.points}`, 'rs-pts'))));
}

function koTable(ui: Ui, r: RaceResult, K: KoOutcome) {
  const gates = K.cuts.length || Math.max(1, ...K.awards.map((a) => Math.max(a.arrivals.length, a.outAt + 1)));
  const legs = (at: number[], out: number) => h('span.rs-legs', null, Array.from({ length: gates }, (_, i) => h('i', { class: i < at.length ? 'on' : i === out ? 'cut' : '', title: `Gate ${i + 1}` }, i < at.length ? at[i] : i === out ? '✕' : '·')));
  return h('div.rs-lanes.rs-ko', { role: 'table', 'aria-label': 'Race result', style: `--g:${gates}` },
    laneHead('Pos', 'Driver', h('span.rs-legs', null, 'At each gate'), num('Result')),
    r.rows.map((x, i) => {
      const a = K.awards.find((q) => q.racer === x.index), out = !!a && a.outAt >= 0, m = medal(a?.trophy);
      return lane(i, cls(x, out), x.color, pos(x.place), who(ui, x), a ? legs(a.arrivals, a.outAt) : h('span.rs-legs'),
        num(out ? `Out on leg ${a!.outAt + 1}` : x.out ? 'Out' : [m > 0 && h('i.rs-chip', { 'data-tier': a!.trophy!, title: `${cap(a!.trophy!)} trophy` }), gapText(r, x, i)], out ? 'rs-time.rs-cutat' : 'rs-time'));
    }));
}

function exits(ui: Ui, o: Outcome, again: string): Acts {
  const f = ui.flow, c = ui.catalog, r = o.result;
  const list: Acts = [{ label: again, run: () => f.restart() }];
  const keepMode = () => { if (c.modes.some((m) => m.mode === r.mode)) f.setSel({ mode: r.mode }); };
  if (o.fromRoam) {
    list.push({ label: 'Back to the city', run: () => f.returnToRoam() });
    const i = c.tracks.findIndex((t) => t.id === r.trackId), nx = c.tracks.length > 1 ? c.tracks[(i + 1) % c.tracks.length] : null;
    if (nx?.inCity && nx.outline.length) list.push({ label: 'Drive to next track', sub: nx.name, run: () => f.returnToRoam({ x: nx.start.x, z: nx.start.z, label: nx.name }) });
  } else {
    if (c.tracks.length) list.push({ label: 'Change track', run: () => { keepMode(); leaveTo(ui, 'event', ['driver']); } });
    list.push({ label: 'Change driver', run: () => { keepMode(); leaveTo(ui, 'driver'); } });
  }
  list.push({ label: 'Home', run: () => f.quit() });
  return list;
}

export function resultsScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const o: Outcome | null = p.outcome && typeof p.outcome === 'object' ? p.outcome : ui.flow.outcome;
  if (!o?.result) return emptyScreen(ui);
  if (o.result.mode === 'timetrial') return trialResults(ui, o, hd);
  const r = o.result, me = r.player, c = ui.catalog, t = c.track(r.trackId), s = o.series;
  const K = o.knockout, mine = me && K?.awards.find((a) => a.racer === me.index);
  const hue = me && METAL_HUE[me.place - 1] && !me.out ? METAL_HUE[me.place - 1] : hueOf(s ? 'gp' : r.mode);
  const P = page(ui, 'results', hue);
  if (me?.place === 1) P.el.classList.add('is-win');

  const star = me ?? r.rows[0];
  const cheer = !!star && star.place <= 3 && !star.out;
  void P.show(firstFrame(trackView(ui, r.trackId), frameOf('garage'), trackShot(ui, r.trackId)));

  P.top([s ? `${s.cup.name}  /  Race ${s.round} of ${s.rounds}` : c.mode(r.mode).name, t?.name].filter(Boolean).join('  /  '), classMark(ui, r.speedClass));
  const gates = K ? K.cuts.length || mine?.arrivals.length || 0 : 0;
  const line = mine && me ? (me.place === 1 ? 'Shiok! You caught the last train.' : mine.trophy ? 'You made the final. Well driven.' : verdict(me.place, r.rows.length, true)) : me ? verdict(me.place, r.rows.length, me.out) : 'Race complete';
  if (me) {
    const stats = mine
      ? figs(mine.outAt >= 0 ? fig(`Leg ${mine.outAt + 1}/${(K!.cuts.length || 3) + 1}`, 'Out on') : fig(fmtTime(me.time), 'Time'), fig(`${mine.arrivals.length}/${gates}`, 'Gates passed'))
      : figs(me.out ? fig(ordinal(me.place), 'Position') : fig(fmtTime(me.time), 'Time'), me.bestLap > 0 && fig(fmtTime(me.bestLap), `Best ${lapWord(ui, r.trackId).toLowerCase()}`),
        s ? fig(`+${me.points}`, me.points === 1 ? 'Point' : 'Points') : me.place > 1 && fig(`+${me.gap.toFixed(2)}`, 'Gap'));
    append(P.hero, [h('div.rs-lead', null, bigPlace(me.place, r.rows.length), h('div.rs-lead-t', null, h('h1.rs-verdict', null, line), stats)),
      mine && medal(mine.trophy) > 0 && award(medal(mine.trophy), `${cap(mine.trophy!)} trophy`, mine.crests > 0 ? mine.crests : null, mine.crests > 0 ? (mine.crests >= 3 ? 'Top 3 at every gate.' : 'Three crests need a top-3 arrival at every gate.') : '')]);
  } else append(P.hero, [kick(null, line), headline('h1', 'Results')]);
  if (star) P.hero.append(h('div.rs-spot', null, driverCut(ui, star.racerId, star.kartId, cheer)));

  const table = K ? koTable(ui, r, K) : raceTable(ui, r, !!s);
  P.board.append(boardHead(K ? 'Final order' : 'Race result', h('small', null, `${r.rows.length} ${r.rows.length === 1 ? 'driver' : 'drivers'}`)), table);
  const acts: Acts = s ? [{ label: s.done ? 'Final standings' : 'Standings', sub: s.cup.name, run: () => ui.open('standings', { outcome: o }) }] : exits(ui, o, 'Race again');
  P.actions(acts);
  return { el: P.mount(), update: scroller(ui, table, P.body), onNav: (e) => still(e) || rowNav(ui, hd, P.road, e), dispose: P.dispose };
}

function trialResults(ui: Ui, o: Outcome, hd: ScreenHandle): Screen {
  const r = o.result, me = r.player, tr = o.trial, t = ui.catalog.track(r.trackId), prev = tr?.previous ?? null, word = lapWord(ui, r.trackId);
  const laps = me?.lapTimes.length ? me.lapTimes : me ? [me.time] : [];
  let run = 0;
  const hasLaps = !!prev && prev.lapTimes?.length === laps.length;
  const clockRun = ui.race?.sim.services?.clockRun, src: string | null = clockRun?.source ?? (tr?.firstPacerWin ? 'pacer' : null);
  const raced = tr?.lapDeltas?.length === laps.length && tr.lapDeltas.some((d) => typeof d === 'number' && Number.isFinite(d)) ? tr.lapDeltas : null;
  const rows = laps.map((l, i) => {
    run += l;
    const best = l === me?.bestLap && laps.length > 1;
    const pl = hasLaps && prev ? prev.lapTimes[i] : undefined;
    const d = raced ? raced[i] : pl !== undefined ? l - pl : null;
    return lane(i, '', hueOf('timetrial'), pos(i + 1), h('span.rs-split', null, `${word} ${i + 1}`, best && h('em.rs-you', null, fast(), 'Fastest')), num(fmtTime(l)), delta(typeof d === 'number' && Number.isFinite(d) ? d : null), num(fmtTime(run), 'rs-dim.rs-cum'));
  });
  const board = ui.records.list(r.trackId, r.speedClass, ui.settings.assisted);
  const pacerWin = !!(tr?.firstPacerWin && me), good = !!(tr?.personalBest || pacerWin);
  const head = !tr || !me ? 'Run not completed' : pacerWin ? 'You beat the pacer!' : tr.personalBest ? (prev ? 'Personal best!' : 'First time on the board') : tr.bestLap ? (word === 'Lap' ? 'Quickest lap yet' : 'Quickest section yet') : tr.rank ? `${ordinal(tr.rank)} best so far` : 'Not this time';
  const diff = prev && me ? me.time - prev.time : null;
  const tier = tr?.tier ?? null, goals = tr?.goals ?? null;
  const up = tier === 'bronze' ? 'silver' : tier === 'silver' ? 'gold' : tier ? null : 'bronze';
  const chase = goals && up && me ? `${(me.time - goals[up]).toFixed(3)} s off ${cap(up)}` : tier === 'gold' ? 'Fastest target beaten' : '';

  const P = page(ui, 'trial', tier ? METAL_HUE[medal(tier) - 1] : '#3D9BFF');
  if (good) P.el.classList.add('is-win');
  void P.show(firstFrame(me ? trackView(ui, r.trackId) : trackShot(ui, r.trackId), frameOf(me ? 'garage' : 'mode-timetrial')));
  P.top([ui.catalog.mode(r.mode).name, t?.name].filter(Boolean).join('  /  '), classMark(ui, r.speedClass));
  append(P.hero, [
    tr?.personalBest && (pacerWin || !prev) ? stamp('Personal best') : pacerWin && !tr?.personalBest && stamp('Pacer beaten'),
    headline('h1', head),
    h(`div.rs-bigtime${good ? '.is-pb' : ''}`, null, fmtTime(me?.time)),
    diff !== null && h('p.rs-vs', null, delta(diff), ` against ${fmtTime(prev!.time)}`),
    tier && h('p.rs-tier', { 'data-tier': tier }, h('b', null, `${cap(tier)} time`), chase && h('span', null, chase)),
    pacerWin && h('p.im-copy', null, 'First win over the studio pacer on this course. Nicely done.')]);
  if (me) P.hero.append(h('div.rs-spot', null, driverCut(ui, me.racerId, me.kartId, good)));

  const list = h('div.rs-lanes.rs-triallist', null,
    rows.length > 0 && h('div.rs-splits', { role: 'table', 'aria-label': 'Splits' }, laneHead('', '', num('Split'), num(raced && src !== 'mine' ? (src === 'pacer' ? 'vs pacer' : 'vs Echo') : tr?.personalBest ? 'vs old best' : 'vs best'), num('Total', 'rs-cum')), rows),
    board.length > 0 && [boardHead('Top times'), h('div.rs-tops', { role: 'table', 'aria-label': 'Top times' }, board.map((b, i) => {
      const mine = !!tr && i === tr.rank - 1;
      return lane(i + rows.length, mine ? 'is-me' : '', ui.catalog.racer(b.racerId).color, pos(i + 1), who(ui, { racerId: b.racerId, kartId: b.kartId, isPlayer: mine }, '', 'This run'), num(fmtTime(b.time), 'rs-time'));
    }))]);
  append(P.board, [boardHead('Splits', t && h('span.rs-minimap', null, route(t, 120, 80))), list, goals && me && targets(goals, me.time, tier)]);
  P.actions(exits(ui, o, 'Retry'));
  const scroll = scroller(ui, list, P.body);
  return { el: P.mount(), update: scroll, onNav: (e) => still(e) || rowNav(ui, hd, P.road, e), dispose: P.dispose };
}
