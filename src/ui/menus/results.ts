import { art, crests, icon, livePreview, trophy } from '../brand';
import { cap, fmtDelta, fmtTime, h, ordinal, suffix, text } from '../core/dom';
import type { KoOutcome } from '../core/knockout';
import type { NavEvent } from '../core/nav';
import type { RaceResult, ResultRow } from '../core/raceView';
import { ratingGaps, Series, type Standing } from '../core/series';
import type { Outcome, Screen, Ui } from '../core/types';
import { btn, classChip, goalRow, leaveTo, place } from './kit';

function verdict(n: number, of: number, out = false) {
  if (out) return 'Caught at the gate this time. Go again?';
  if (n === 1) return 'Shiok! First across the line.';
  if (n <= 3) return 'A podium finish. Well driven.';
  if (n <= Math.ceil(of / 2)) return 'Solid drive. The podium’s close.';
  if (n <= of - 2) return 'A few places left out there for next time.';
  return 'Long day at the office. Go again?';
}

function empty(ui: Ui): Screen {
  return { el: h('div.mn-page.mn-results', null, h('div.mn-empty', null, icon('flag'), h('h2', null, 'No result to show'), btn('Home', 'home', () => ui.flow.quit(), { primary: true }))) };
}
const still = (e: NavEvent) => e.action === 'back';

const avatar = (ui: Ui, id: string) => h('div.mn-avatar', null, art(ui, 'racer', id));
const who = (ui: Ui, x: { name: string; racerId: string; kartId: string; isPlayer: boolean }, note = '') => h('div.mn-who', null, avatar(ui, x.racerId), h('span.mn-item-text', null, h('b', null, x.name || ui.catalog.racer(x.racerId).name, x.isPlayer && h('em.mn-you', null, 'You')), h('small', null, note || ui.catalog.kart(x.kartId).name)));
const lapName = (ui: Ui, id: string, i: number) => `${ui.catalog.track(id)?.layout === 'sprint' ? 'Section' : 'Lap'} ${i + 1}`;

function raceTable(ui: Ui, r: RaceResult, points: boolean) {
  const fastest = Math.min(...r.rows.map((x) => (x.bestLap > 0 && !x.estimated ? x.bestLap : Infinity)));
  const row = (x: ResultRow, i: number) => h(`div.mn-tr${x.isPlayer ? '.is-me' : ''}${x.out ? '.is-out' : ''}`, { style: `--c:${x.color}` },
    h('b.mn-pos.sr-display', { 'data-place': x.place }, x.place), who(ui, x),
    h('span.mn-lap.sr-mono', { class: x.bestLap === fastest ? 'is-best' : '' }, x.bestLap === fastest && icon('bolt'), x.bestLap > 0 ? fmtTime(x.bestLap) : '–'),
    h('span.mn-time.sr-mono', null, x.out ? 'Out' : i === 0 ? fmtTime(x.time) : `${x.estimated ? '≈' : ''}+${(x.gap || x.time - r.rows[0].time).toFixed(3)}`),
    points && h('b.mn-pts.sr-mono', null, `+${x.points}`));
  return h(`div.mn-table${points ? '.has-pts' : ''}.sr-scroll`, null, h('div.mn-tr.mn-th', null, h('span', null, 'Pos'), h('span', null, 'Driver'), h('span.mn-lap', null, 'Best lap'), h('span.mn-time', null, 'Time'), points && h('span.mn-pts', null, 'Pts')), r.rows.map(row));
}

const MEDAL: Record<string, number> = { gold: 1, silver: 2, bronze: 3 };
const legList = (n: number, at: number[], out: number) => h('span.mn-legs', null, Array.from({ length: n }, (_, i) => h('i.sr-mono', { class: i < at.length ? 'on' : i === out ? 'cut' : '', title: `Gate ${i + 1}` }, i < at.length ? at[i] : i === out ? '✕' : '·')));

function koTable(ui: Ui, r: RaceResult, K: KoOutcome) {
  const gates = K.cuts.length || Math.max(1, ...K.awards.map((a) => Math.max(a.arrivals.length, a.outAt + 1)));
  const row = (x: ResultRow, i: number) => {
    const a = K.awards.find((q) => q.racer === x.index), out = a && a.outAt >= 0;
    return h(`div.mn-tr${x.isPlayer ? '.is-me' : ''}${out ? '.is-out' : ''}`, { style: `--c:${x.color}` },
      h('b.mn-pos.sr-display', { 'data-place': x.place }, x.place), who(ui, x),
      h('span.mn-lap', null, a && legList(gates, a.arrivals, a.outAt)),
      h(`span.mn-time${out ? '.mn-cutat' : '.sr-mono'}`, null, a?.trophy && MEDAL[a.trophy] ? trophy(MEDAL[a.trophy]) : null,
        out ? `Out on leg ${a!.outAt + 1}` : x.out ? 'Out' : i === 0 ? fmtTime(x.time) : `${x.estimated ? '≈' : ''}+${(x.gap || x.time - r.rows[0].time).toFixed(3)}`));
  };
  return h('div.mn-table.mn-kotable.sr-scroll', null, h('div.mn-tr.mn-th', null, h('span', null, 'Pos'), h('span', null, 'Driver'), h('span.mn-lap', null, 'At each gate'), h('span.mn-time', null, 'Result')), r.rows.map(row));
}

function exits(ui: Ui, o: Outcome, again: string) {
  const f = ui.flow, c = ui.catalog, r = o.result;
  const list: (HTMLElement | false)[] = [btn(again, 'restart', () => void f.restart(), { primary: true, kind: 'primary' })];
  const keepMode = () => { if (c.modes.some((m) => m.mode === r.mode)) f.setSel({ mode: r.mode }); };
  if (o.fromRoam) {
    list.push(btn('Back to the city', 'building', () => void f.returnToRoam()));
    const i = c.tracks.findIndex((t) => t.id === r.trackId), nx = c.tracks.length > 1 ? c.tracks[(i + 1) % c.tracks.length] : null;
    if (nx?.inCity && nx.outline.length) list.push(btn('Drive to next track', 'waypoint', () => void f.returnToRoam({ x: nx.start.x, z: nx.start.z, label: nx.name }), { sub: nx.name }));
  } else {
    if (c.tracks.length) list.push(btn('Change track', 'route', () => { keepMode(); leaveTo(ui, 'event', ['driver']); }));
    list.push(btn('Change driver', 'helmet', () => { keepMode(); leaveTo(ui, 'driver'); }));
  }
  list.push(btn('Home', 'home', () => f.quit()));
  return list;
}

export function resultsScreen(ui: Ui, p: Record<string, any>): Screen {
  const o: Outcome | null = p.outcome && typeof p.outcome === 'object' ? p.outcome : ui.flow.outcome;
  if (!o?.result) return empty(ui);
  if (o.result.mode === 'timetrial') return trialResults(ui, o);
  const r = o.result, me = r.player, c = ui.catalog, t = c.track(r.trackId), s = o.series;
  const K = o.knockout, mine = me && K?.awards.find((a) => a.racer === me.index);
  const table = K ? koTable(ui, r, K) : raceTable(ui, r, !!s);
  const acts = s ? [btn(s.done ? 'Final standings' : 'Standings', 'list', () => ui.open('standings', { outcome: o }), { primary: true, kind: 'primary' })] : exits(ui, o, 'Race again');
  const live = livePreview(ui);
  if (me) live.show(me.racerId, me.kartId);
  const stat = (k: string, v: string) => h('div', null, h('span.mn-eyebrow', null, k), h('span.sr-mono', null, v));
  return {
    el: h('div.mn-page.mn-results', { style: `--c:${me?.color ?? 'var(--sr-channel)'}` },
      h('div.mn-res-side', null,
        h('div.mn-eyebrow', null, [s ? `${s.cup.name} · Race ${s.round}/${s.rounds}` : c.mode(r.mode).name, t?.name].filter(Boolean).join(' · ')),
        h('div.mn-res-hero', null, me ? place(me.place, 'mn-place--xl') : h('h1', null, 'Results'), h('div.mn-res-copy', null,
          h('h2', null, mine && me ? (me.place === 1 ? 'Shiok! You caught the last train.' : mine.trophy ? 'You made the final. Well driven.' : verdict(me.place, r.rows.length, true)) : me ? verdict(me.place, r.rows.length, me.out) : 'Race complete'),
          mine ? h('div.mn-res-stats', null, mine.outAt >= 0 ? stat('Out on', `Leg ${mine.outAt + 1}/${(K!.cuts.length || 3) + 1}`) : stat('Time', fmtTime(me!.time)), stat('Gates passed', `${mine.arrivals.length}/${K!.cuts.length || mine.arrivals.length}`))
          : me && h('div.mn-res-stats', null, stat(me.out ? 'Position' : 'Time', me.out ? ordinal(me.place) : fmtTime(me.time)), me.bestLap > 0 && stat('Best lap', fmtTime(me.bestLap)), s ? stat('Points', `+${me.points}`) : me.place > 1 && stat('Gap', `+${me.gap.toFixed(2)}`)))),
        mine?.trophy && MEDAL[mine.trophy] && h('div.mn-koaward', null, h('div', null, trophy(MEDAL[mine.trophy])),
          h('span', null, h('b', null, `${mine.trophy[0].toUpperCase()}${mine.trophy.slice(1)} trophy`), mine.crests > 0 && crests(mine.crests),
            mine.crests > 0 && h('small.sr-muted', null, mine.crests >= 3 ? 'Top 3 at every gate.' : 'Three crests need a top-3 arrival at every gate.'))),
        h('div.mn-res-art', null, live.el),
        h('div.mn-actions', null, acts)),
      h('div.mn-res-main', null, h('div.mn-res-head', null, h('h2', null, 'Race result'), classChip(ui, r.speedClass)), table)),
    update: scroller(ui, table),
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'confirm', label: 'Select' }]),
    onNav: still,
    dispose: () => live.dispose(),
  };
}

/** Right stick scrolls tables; the player's row is brought into view once. */
function scroller(ui: Ui, el: HTMLElement) {
  let seen = false;
  return (dt: number) => {
    if (!seen && el.isConnected) { seen = true; const me = el.querySelector<HTMLElement>('.is-me'); if (me && me.offsetTop + me.offsetHeight > el.clientHeight) el.scrollTop = me.offsetTop - el.clientHeight / 2; }
    const y = ui.input.axes.ry; if (y) el.scrollTop += y * dt * 900;
  };
}

function trialResults(ui: Ui, o: Outcome): Screen {
  const r = o.result, me = r.player, tr = o.trial, t = ui.catalog.track(r.trackId), prev = tr?.previous ?? null;
  const laps = me?.lapTimes.length ? me.lapTimes : me ? [me.time] : [];
  const delta = (d: number | null) => h(`span.mn-delta.sr-mono${d === null ? '' : d < 0 ? '.sr-gain' : d > 0 ? '.sr-loss' : ''}`, null, d === null ? '–' : [h('i.mn-tri', { 'aria-hidden': 'true' }), fmtDelta(d, 3)]);
  let run = 0;
  const hasLaps = !!prev && prev.lapTimes?.length === laps.length;
  const clockRun = ui.race?.sim.services?.clockRun, src: string | null = clockRun?.source ?? (tr?.firstPacerWin ? 'pacer' : null);
  const raced = tr?.lapDeltas?.length === laps.length && tr.lapDeltas.some((d) => typeof d === 'number' && Number.isFinite(d)) ? tr.lapDeltas : null;
  const rows = laps.map((l, i) => {
    run += l;
    const fastest = l === me?.bestLap && laps.length > 1;
    const pl = hasLaps && prev ? prev.lapTimes[i] : undefined;
    const d = raced ? raced[i] : pl !== undefined ? l - pl : null;
    return h('div.mn-split', null, h('span.mn-split-name', null, lapName(ui, r.trackId, i), fastest && h('em.mn-you.mn-fast', null, icon('bolt'), 'Fastest')), h('span.sr-mono', null, fmtTime(l)), delta(typeof d === 'number' && Number.isFinite(d) ? d : null), h('span.sr-mono.sr-muted.mn-cum', null, fmtTime(run)));
  });
  const cmp = prev;
  const board = ui.records.list(r.trackId, r.speedClass, ui.settings.assisted);
  const pacerWin = !!(tr?.firstPacerWin && me);
  const head = !tr || !me ? 'Run not completed' : pacerWin ? 'You beat the pacer!' : tr.personalBest ? (cmp ? 'Personal best!' : 'First time on the board') : tr.bestLap ? 'Quickest lap yet' : tr.rank ? `${ordinal(tr.rank)} best so far` : 'Not this time';
  const diff = cmp && me ? me.time - cmp.time : null;
  const tier = tr?.tier ?? null, goals = tr?.goals ?? null;
  const up = tier === 'bronze' ? 'silver' : tier === 'silver' ? 'gold' : tier ? null : 'bronze';
  const chase = goals && up && me ? `${(me.time - goals[up]).toFixed(3)} s off ${cap(up)}` : tier === 'gold' ? 'Fastest target beaten' : '';
  return {
    el: h('div.mn-page.mn-results.mn-trial', null,
      h('div.mn-res-side', null,
        h('div.mn-eyebrow', null, [ui.catalog.mode(r.mode).name, t?.name].filter(Boolean).join(' · ')),
        tr?.personalBest && (pacerWin || !cmp) && h('span.sr-tag.sr-tag--accent.mn-pbtag', null, icon('trophy'), 'Personal best'),
        pacerWin && !tr?.personalBest && h('span.sr-tag.sr-tag--accent.mn-pbtag', null, icon('echo'), 'Pacer beaten'),
        h('h2', null, head), h('div.mn-bigtime.sr-mono', { class: tr?.personalBest || pacerWin ? 'is-pb' : '' }, fmtTime(me?.time)),
        diff !== null && h('p.mn-vs', null, delta(diff), ` against ${fmtTime(cmp!.time)}`),
        tier && h('div.mn-tier', { 'data-tier': tier }, icon('medal'), h('b.sr-display', null, `${cap(tier)} time`), chase && h('span', null, chase)),
        goals && me && goalRow(goals, me.time, tier),
        pacerWin && h('p.mn-vs.sr-muted', null, 'First win over the studio pacer on this course. Nicely done.'),
        h('div.mn-res-art.mn-res-map', null, t && art(ui, 'track', t.id, { size: 'hero' })),
        h('div.mn-actions', null, exits(ui, o, 'Retry'))),
      h('div.mn-res-main.sr-scroll', null,
        h('div.mn-res-head', null, h('h2', null, 'Splits'), classChip(ui, r.speedClass)),
        h('div.mn-split.mn-th', null, h('span', null, ''), h('span', null, 'Split'), h('span', null, raced && src !== 'mine' ? (src === 'pacer' ? 'vs pacer' : 'vs Echo') : tr?.personalBest ? 'vs old best' : 'vs best'), h('span.mn-cum', null, 'Total')), rows,
        board.length > 0 && [h('div.mn-res-head', null, h('h2', null, 'Top times')), board.map((b, i) => h(`div.mn-rec${tr && i === tr.rank - 1 ? '.is-me' : ''}`, null, h('b.mn-pos.sr-display', { 'data-place': i + 1 }, i + 1), h('span.sr-mono.mn-rec-time', null, fmtTime(b.time)), who(ui, { name: '', racerId: b.racerId, kartId: b.kartId, isPlayer: false })))])),
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'confirm', label: 'Select' }]),
    onNav: still,
  };
}

// ---------------- standings ----------------
export function standingsScreen(ui: Ui, p: Record<string, any>): Screen {
  const o: Outcome | null = p.outcome?.series ? p.outcome : ui.flow.outcome;
  const s = o?.series ?? ui.flow.series;
  if (!s) return empty(ui);
  const roam = !!o?.fromRoam, view = p.view ?? (p.kind === 'final' ? 'podium' : '');
  if (s.done && view === 'podium') return podium(ui, s, roam);
  return table(ui, s, roam, view === 'table' || !!p.settled, view === 'table');
}

function cupActions(ui: Ui, s: Series, roam: boolean, other: HTMLElement) {
  const f = ui.flow, cups = ui.catalog.cups;
  const i = cups.findIndex((k) => k.id === s.cup.id), nx = cups.length > 1 ? cups[(i + 1) % cups.length] : null;
  const home = () => (roam ? void f.returnToRoam() : f.quit());
  if (!s.done) {
    const t = ui.catalog.track(s.trackId);
    return [btn('Next race', 'next', () => void f.next(), { primary: true, kind: 'primary', sub: t?.name }),
      btn('Restart cup', 'restart', async () => { if (await ui.confirm({ title: 'Restart cup?', body: 'All points in this cup will be cleared.', confirm: 'Restart', danger: true })) void f.restart(); }),
      s.kept ? btn('Save and quit', 'home', home, { id: 'savequit', sub: `Continue from race ${s.round + 1} later` }) : btn(roam ? 'Leave cup' : 'Quit to home', 'home', async () => { if (await ui.confirm({ title: 'Leave this cup?', body: 'Your points in this cup will be lost.', confirm: 'Leave', danger: true })) home(); }, { kind: 'danger' })];
  }
  if (roam) return [btn('Back to the city', 'building', home, { primary: true, kind: 'primary' }), other, btn('Home', 'home', () => f.quit())];
  const again = (cupId: string) => void f.launch({ mode: 'gp', cupId, speedClass: s.speedClass });
  return [nx && btn('Next cup', 'next', () => again(nx.id), { primary: true, kind: 'primary', sub: nx.name }),
    btn('Retry cup', 'restart', () => again(s.cup.id), { primary: !nx, kind: nx ? '' : 'primary' }), other,
    btn('Home', 'home', home)];
}

const cupSide = (ui: Ui, s: Series, ...kids: (Node | false | null)[]) => h('div.mn-res-side', { style: `--c:${s.cup.color}` },
  h('div.mn-cupside', null, h('div.mn-cuphead-art', null, art(ui, 'cup', s.cup.id, { size: 'hero', color: s.cup.color }))),
  ...kids);

function table(ui: Ui, s: Series, roam: boolean, settled: boolean, fromPodium: boolean): Screen {
  const me = s.player, first = s.round <= 1;
  let clock = settled || ui.settings.value.reducedMotion ? 99 : 0, moved = false, ticked = -1;
  const rows = s.table.map((x) => {
    const pts = h('b.mn-pts.sr-mono', null, x.points - x.gained), pos = h('b.mn-pos.sr-display'), d = x.prevRank - x.rank;
    const mv = h(`span.mn-move${d > 0 ? '.sr-gain' : d < 0 ? '.sr-loss' : ''}`, null, first || !d ? '–' : [h('i.mn-tri', { 'aria-hidden': 'true' }), Math.abs(d)]);
    const note = s.done ? Series.tieNote(x, s.table) : '';
    const el = h(`div.mn-tr.mn-st${x.isPlayer ? '.is-me' : ''}`, { style: `--c:${x.color}` }, pos, mv, who(ui, x, note && `Tie-break: ${note.toLowerCase().replace(/p(\d)/, 'P$1')}`), h('span.mn-time.sr-mono.mn-gained', null, `+${x.gained}`), pts);
    return { x, el, pts, pos };
  });
  const list = h('div.mn-standings', { style: `--n:${rows.length}` }, rows.map((r) => r.el));
  const layout = (end: boolean) => {
    for (const r of rows) {
      const n = end ? r.x.rank : r.x.prevRank || r.x.rank;
      r.el.style.transform = `translateY(${(n - 1) * 100}%)`; text(r.pos, n); r.pos.dataset.place = String(n);
    }
    list.classList.toggle('is-moved', end);
  };
  layout(false);
  const step = (dt: number) => {
    clock += dt;
    const k = Math.max(0, Math.min(1, (clock - 0.45) / 1));
    for (const r of rows) text(r.pts, r.x.points - r.x.gained + Math.round(r.x.gained * k));
    const tk = Math.floor(k * 8); if (k > 0 && k < 1 && tk !== ticked) { ticked = tk; ui.sfx('points'); }
    if (!moved && clock > 1.6) { moved = true; layout(true); }
  };
  step(0);
  const gap = me && me.rank > 1 ? s.table[0].points - me.points : me && s.table[1] ? me.points - s.table[1].points : 0;
  const root = h('div.mn-page.mn-results.mn-cupres', { style: `--c:${s.cup.color}` },
    cupSide(ui, s,
      h('div.mn-eyebrow', null, s.done ? 'Final standings' : `After race ${s.round} of ${s.rounds}`), h('h1', null, s.cup.name),
      h('div.mn-dots', null, s.cup.trackIds.map((_, i) => h('i', { class: i < s.round ? 'on' : '' }))),
      me && h('div.mn-res-hero', null, place(me.rank), h('div.mn-res-copy', null, h('h2', null, `${me.points} points`), h('p.sr-muted', null, me.rank === 1 ? (gap ? `${gap} clear of second` : 'Ahead on countback') : gap ? `${gap} behind the leader` : 'Level with the leader'))),
      h('ol.mn-minitable', null, s.cup.trackIds.map((id, i) => { const res = s.results[i]; return h('li', { class: res ? 'done' : i === s.round ? 'next' : '' }, h('b.sr-mono', null, i + 1), h('div.mn-mini-art', null, art(ui, 'track', id)), h('span', null, ui.catalog.track(id)?.name ?? id), res?.player && h('em', null, ordinal(res.player.place))); })),
      h('div.mn-actions', null, s.done && !fromPodium ? btn('See the podium', 'podium', () => ui.reset('standings', { view: 'podium' }), { primary: true, kind: 'primary' }) : cupActions(ui, s, roam, btn('Podium', 'podium', () => ui.reset('standings', { view: 'podium' }))))),
    h('div.mn-res-main', null, h('div.mn-res-head', null, h('h2', null, 'Standings'), classChip(ui, s.speedClass)),
      h('div.mn-table.sr-scroll', null, h('div.mn-tr.mn-st.mn-th.is-head', null, h('span', null, 'Pos'), h('span'), h('span', null, 'Driver'), h('span.mn-time', null, 'Gained'), h('span.mn-pts', null, 'Total')), list)));
  return {
    el: root, update: step,
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'confirm', label: 'Select' }]),
    onNav: (e) => {
      if (e.action === 'confirm' && clock < 2.2) { list.classList.add('no-anim'); clock = 99; step(0); return true; }
      if (e.action === 'back' && fromPodium) { ui.sfx('back'); ui.reset('standings', { view: 'podium' }); return true; }
      return still(e);
    },
  };
}

function podium(ui: Ui, s: Series, roam: boolean): Screen {
  const me = s.player, top = s.table.slice(0, 3), won = !!me && me.rank <= 3;
  const metal = ['Gold', 'Silver', 'Bronze'][(me?.rank ?? 9) - 1];
  const need = s.rounds * 15 - ratingGaps(s.rounds, s.cup.ratingGaps)[s.crests >= 3 ? 0 : 2 - s.crests];
  const step = (x: Standing) => h(`div.mn-pod.mn-pod${x.rank}${x.isPlayer ? '.is-me' : ''}`, { style: `--c:${x.color}` },
    h('div.mn-pod-num.sr-display', null, x.rank), h('div.mn-pod-kart', null, art(ui, 'kart', x.kartId, { size: 'hero', racerId: x.racerId, anyCombo: true })),
    h('div.mn-pod-block', null, h('b', null, x.name, x.isPlayer && h('em.mn-you', null, 'You')), h('span.sr-mono', null, `${x.points} pts`)));
  let bits: HTMLElement | null = null;
  if (won && !ui.settings.value.reducedMotion) bits = h('div.mn-confetti', null, Array.from({ length: 36 }, (_, i) => h('i', { style: `--x:${(i * 37) % 100}%;--t:${3 + (i % 5) * 0.7}s;--w:${-((i * 0.61) % 5)}s;--r:${i * 47}deg;background:${[s.cup.color, 'var(--sr-beacon)', 'var(--sr-sail)', 'var(--sr-channel)'][i % 4]}` })));
  return {
    el: h('div.mn-page.mn-podium', { style: `--c:${s.cup.color}` }, bits,
      h('div.mn-award', null,
        h('div.mn-eyebrow', null, `${s.cup.name} · ${ui.catalog.speedClass(s.speedClass).name}`),
        h('div.mn-award-art', null, won ? trophy(me!.rank, s.cup.id) : art(ui, 'cup', s.cup.id, { size: 'hero', color: s.cup.color })),
        h('h1', null, !me ? `${top[0]?.name ?? ''} wins` : me.rank === 1 ? 'Shiok! Cup champion' : won ? `Well driven! ${metal} for you` : `${me.rank}${suffix(me.rank)} overall`),
        me && h('div.mn-award-score', null, h('span.sr-mono', null, `${me.points}/${s.rounds * 15} pts`), me.rank === 1 && crests(s.crests)),
        me && h('p.sr-muted', null, !won ? 'The podium is within reach. Take another run at it.' : me.rank > 1 ? 'Win the cup to earn crests.' : s.crests >= 3 ? 'Every crest collected. Superb driving.' : `${need} points earns the next crest.`),
        h('div.mn-actions', null, cupActions(ui, s, roam, btn('Final standings', 'list', () => ui.reset('standings', { view: 'table' }))))),
      h('div.mn-pods', null, [top[1], top[0], top[2]].filter(Boolean).map(step))),
    hints: () => (ui.input.device === 'touch' ? [] : [{ action: 'confirm', label: 'Select' }]),
    onNav: still,
  };
}
