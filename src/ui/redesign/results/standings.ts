import { art, crests, trophy } from '../../brand';
import { cupMark } from '../../brand/badges';
import { append, h, ordinal, text } from '../../core/dom';
import { ratingGaps, Series, type Standing } from '../../core/series';
import type { Outcome, Screen, ScreenHandle, Ui } from '../../core/types';
import { headline, two } from '../kit';
import { frameOf } from '../plates';
import { bigPlace, boardHead, classMark, driverCut, emptyScreen, fig, figs, firstFrame, HUES, kick, lane, laneHead, METAL_HUE, num, page, pos, rowNav, scroller, stamp, still, trackView, who, type Act, type Acts } from './parts';

export function standingsScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const o: Outcome | null = p.outcome?.series ? p.outcome : ui.flow.outcome;
  const s = o?.series ?? ui.flow.series;
  if (!s) return emptyScreen(ui);
  const roam = !!o?.fromRoam, view = p.view ?? (p.kind === 'final' ? 'podium' : '');
  const go = (v: string) => () => ui.reset('standings', { view: v, ...(o?.series ? { outcome: o } : {}) });
  if (s.done && view === 'podium') return podium(ui, hd, s, roam, go('table'));
  return table(ui, hd, s, roam, view === 'table' || !!p.settled, view === 'table', go('podium'));
}

function cupActions(ui: Ui, s: Series, roam: boolean, other: Act): Acts {
  const f = ui.flow, cups = ui.catalog.cups;
  const i = cups.findIndex((k) => k.id === s.cup.id), nx = cups.length > 1 ? cups[(i + 1) % cups.length] : null;
  const home = () => (roam ? f.returnToRoam() : f.quit());
  if (!s.done) {
    const t = ui.catalog.track(s.trackId);
    return [{ label: 'Next race', sub: t?.name, run: () => f.next() },
      { label: 'Restart cup', run: async () => { if (await ui.confirm({ title: 'Restart cup?', body: 'All points in this cup will be cleared.', confirm: 'Restart', danger: true })) void f.restart(); } },
      s.kept ? { label: 'Save and quit', id: 'savequit', sub: `Continue from race ${s.round + 1} later`, run: home }
        : { label: roam ? 'Leave cup' : 'Quit to home', danger: true, run: async () => { if (await ui.confirm({ title: 'Leave this cup?', body: 'Your points in this cup will be lost.', confirm: 'Leave', danger: true })) void home(); } }];
  }
  if (roam) return [{ label: 'Back to the city', run: home }, other, { label: 'Home', run: () => f.quit() }];
  const again = (cupId: string) => () => f.launch({ mode: 'gp', cupId, speedClass: s.speedClass });
  return [nx && { label: 'Next cup', sub: nx.name, run: again(nx.id) }, { label: 'Retry cup', run: again(s.cup.id) }, other, { label: 'Home', run: home }];
}

/** The latest-lit course photo among the cup's rounds, for an evening finish. */
function eveningFrame(ui: Ui, s: Series) {
  const ids = [...new Set([...s.cup.trackIds, ...ui.catalog.tracks.map((t) => t.id)])];
  const at = (id: string) => { const t = ui.catalog.track(id)?.timeOfDay ?? 12; return t < 6 ? t + 24 : t; };
  ids.sort((a, b) => at(b) - at(a));
  return (async () => {
    const f = await firstFrame(...ids.slice(0, 3).map((id) => trackView(ui, id)));
    return f ?? firstFrame(frameOf('mode-gp'), frameOf('title'));
  })();
}
const cupTag = (s: Series) => h('span.rs-cupmark', { html: cupMark(s.cup.id, s.cup.name), style: `--cup:${s.cup.color || HUES[1]}` });

function table(ui: Ui, hd: ScreenHandle, s: Series, roam: boolean, settled: boolean, fromPodium: boolean, toPodium: () => void): Screen {
  const me = s.player, first = s.round <= 1;
  let clock = settled || ui.settings.value.reducedMotion ? 99 : 0, moved = false, ticked = -1;
  const P = page(ui, 'standings', HUES[1]);
  void P.show(eveningFrame(ui, s), fromPodium ? 'out' : 'in');

  const rows = s.table.map((x, i) => {
    const pts = num(x.points - x.gained, 'rs-pts'), at = pos(x.rank), d = x.prevRank - x.rank;
    const mv = h(`span.rs-move${!first && d > 0 ? '.is-gain' : !first && d < 0 ? '.is-loss' : ''}`, { 'aria-label': first || !d ? 'No change' : `${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)}` }, first || !d ? '–' : [h('i', { 'aria-hidden': 'true' }, d > 0 ? '▲' : '▼'), Math.abs(d)]);
    const note = s.done ? Series.tieNote(x, s.table) : '';
    const el = lane(i, x.isPlayer ? 'is-me' : '', x.color, at, mv, who(ui, x, note && `Tie-break: ${note.toLowerCase().replace(/p(\d)/, 'P$1')}`), num(`+${x.gained}`, 'rs-gained'), pts);
    return { x, el, pts, at };
  });
  const list = h('div.rs-order', { style: `--n:${rows.length}` }, rows.map((r) => r.el));
  const layout = (end: boolean) => {
    for (const r of rows) {
      const n = end ? r.x.rank : r.x.prevRank || r.x.rank;
      r.el.style.transform = `translateY(${(n - 1) * 100}%)`; text(r.at, n); r.at.dataset.place = String(n);
    }
    list.classList.toggle('is-moved', end);
  };
  layout(false);
  const step = (dt: number) => {
    if (moved && clock > 3) return;
    clock += dt;
    const k = Math.max(0, Math.min(1, (clock - 0.45) / 1));
    for (const r of rows) text(r.pts, r.x.points - r.x.gained + Math.round(r.x.gained * k));
    const tk = Math.floor(k * 8); if (k > 0 && k < 1 && tk !== ticked) { ticked = tk; ui.sfx('points'); }
    if (!moved && clock > 1.6) { moved = true; layout(true); }
  };
  if (clock > 3) list.classList.add('no-anim');
  step(0);

  const gap = me && me.rank > 1 ? s.table[0].points - me.points : me && s.table[1] ? me.points - s.table[1].points : 0;
  P.top([cupTag(s), ui.catalog.mode('gp').name], classMark(ui, s.speedClass));
  append(P.hero, [
    kick(null, s.done ? 'Final standings' : `After race ${s.round} of ${s.rounds}`),
    headline('h1', s.cup.name),
    me && h('div.rs-lead', null, bigPlace(me.rank), h('div.rs-lead-t', null, h('h2.rs-verdict', null, `${me.points} ${me.points === 1 ? 'point' : 'points'}`),
      h('p.im-copy', null, me.rank === 1 ? (gap ? `${gap} clear of second` : 'Ahead on countback') : gap ? `${gap} behind the leader` : 'Level with the leader'))),
    h('ol.rs-rounds', { 'aria-label': `${s.round} of ${s.rounds} races done` }, s.cup.trackIds.map((id, i) => {
      const res = s.results[i], next = !res && i === s.round;
      return h('li', { class: res ? 'done' : next ? 'next' : '' }, h('b', null, two(i + 1)), h('span.rs-thumb', null, art(ui, 'track', id, { bare: true })), h('span.rs-rname', null, ui.catalog.track(id)?.name ?? id),
        res?.player ? h('em', { 'data-place': res.player.place }, ordinal(res.player.place)) : next && h('em', null, 'Next'));
    })),
  ]);
  const lanes = h('div.rs-lanes.rs-table', { role: 'table', 'aria-label': 'Standings' }, laneHead('Pos', '', 'Driver', num('Gained'), num('Total')), list);
  P.board.append(boardHead('Standings', h('small', null, `${s.rounds * 15} points available`)), lanes);
  P.actions(s.done && !fromPodium ? [{ label: 'See the podium', run: toPodium }] : cupActions(ui, s, roam, { label: 'Podium', run: toPodium }));
  const scroll = scroller(ui, lanes, P.body);
  // Reordered rows are absolutely placed, so phones get a stand-in pinned to the bottom edge.
  const own = rows.find((r) => r.x.isPlayer);
  const pin = own ? h('div.rs-pin', { 'aria-hidden': 'true' }) : null;
  if (own && pin) {
    const copy = own.el.cloneNode(true) as HTMLElement;
    copy.style.transform = '';
    copy.querySelector('.rs-pos')!.textContent = String(own.x.rank);
    copy.querySelector('.rs-pts')!.textContent = String(own.x.points);
    pin.appendChild(copy); lanes.appendChild(pin);
  }
  const follow = () => {
    if (!pin || !own || !pin.offsetParent) return;
    const hidden = own.el.getBoundingClientRect().bottom <= P.body.getBoundingClientRect().bottom + 1;
    pin.classList.toggle('is-off', hidden);
  };
  return {
    el: P.mount(),
    update: (dt) => { step(dt); scroll(dt); follow(); },
    onNav: (e) => {
      if (e.action === 'confirm' && clock < 2.2) { list.classList.add('no-anim'); clock = 99; step(0); return true; }
      if (e.action === 'back' && fromPodium) { ui.sfx('back'); toPodium(); return true; }
      return still(e) || rowNav(ui, hd, P.road, e);
    },
    dispose: P.dispose,
  };
}

function podium(ui: Ui, hd: ScreenHandle, s: Series, roam: boolean, toTable: () => void): Screen {
  const me = s.player, top = s.table.slice(0, 3), won = !!me && me.rank <= 3;
  const metal = ['Gold', 'Silver', 'Bronze'][(me?.rank ?? 9) - 1];
  const need = s.rounds * 15 - ratingGaps(s.rounds, s.cup.ratingGaps)[s.crests >= 3 ? 0 : 2 - s.crests];
  const P = page(ui, 'podium', won ? METAL_HUE[me!.rank - 1] : HUES[0]);
  void P.show(eveningFrame(ui, s));
  P.top([cupTag(s), s.cup.name], classMark(ui, s.speedClass));

  const title = !me ? `${top[0]?.name ?? ''} wins`.trim() : me.rank === 1 ? 'Cup champion' : won ? `${metal} for you` : `${ordinal(me.rank)} overall`;
  append(P.hero, [
    h('div.rs-bigcup', null, won ? trophy(me!.rank, s.cup.id) : art(ui, 'cup', s.cup.id, { size: 'hero', color: s.cup.color })),
    me && won ? stamp(me.rank === 1 ? 'Shiok!' : 'Well driven!') : kick(null, 'Final result'),
    headline('h1', title),
    me && h('div.rs-score', null, figs(fig(`${me.points}/${s.rounds * 15}`, 'Points')), me.rank === 1 && crests(s.crests)),
    me && h('p.im-copy', null, !won ? 'The podium is within reach. Take another run at it.' : me.rank > 1 ? 'Win the cup to earn crests.' : s.crests >= 3 ? 'Every crest collected. Superb driving.' : `${need} points earns the next crest.`),
  ]);
  const step = (x: Standing) => h(`div.rs-pod.rs-pod${x.rank}${x.isPlayer ? '.is-me' : ''}`, { style: `--rc:${x.color};--m:${METAL_HUE[x.rank - 1] ?? HUES[4]}` },
    h('div.rs-pod-pic', null, driverCut(ui, x.racerId, x.kartId, true)),
    h('div.rs-pod-block', null, h('span.rs-pod-n', null, x.rank), h('b', null, x.name || ui.catalog.racer(x.racerId).name, x.isPlayer && h('em.rs-you', null, 'You')), h('span', null, `${x.points} ${x.points === 1 ? 'pt' : 'pts'}`), h('small', null, ui.catalog.kart(x.kartId).name)));
  P.board.append(h('div.rs-pods', null, [top[1], top[0], top[2]].filter(Boolean).map(step)));
  P.actions(cupActions(ui, s, roam, { label: 'Final standings', run: toTable }));
  const bits = won && !ui.settings.value.reducedMotion ? h('div.rs-confetti', { 'aria-hidden': 'true' }, Array.from({ length: 40 }, (_, i) => h('i', { style: `--x:${(i * 37) % 100}%;--t:${3 + (i % 5) * 0.7}s;--w:${-((i * 0.61) % 5)}s;--r:${i * 47}deg;background:${[s.cup.color, HUES[1], HUES[4], HUES[0]][i % 4]}` }))) : null;
  return { el: P.mount(bits), onNav: (e) => still(e) || rowNav(ui, hd, P.road, e), dispose: P.dispose };
}
