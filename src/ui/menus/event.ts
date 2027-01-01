import { art, classColor, crests, icon, preloadCourses } from '../brand';
import { cityScene, hasWater } from '../brand/scenes';
import { engineMode, type CupInfo, type TrackInfo } from '../core/catalog';
import { cap, fmtTime, h, ordinal, text, timeLabel, toggle } from '../core/dom';
import { cutsText, knockoutCuts, legWord } from '../core/knockout';
import { navItem } from '../core/nav';
import { ratingGaps } from '../core/series';
import type { Hint, Screen, ScreenHandle, Selection, Ui } from '../core/types';
import { backer, btn, cupProgress, fact, goalRow, hasAiLevels, hasEchoes, layoutLabel, page, pips, plural, replace, start, startTrial, stepper, steps, TIMES, trackFacts, trialClass, trophyLine, WEATHERS, waterKey, type Kid, type Opt } from './kit';

const VERB: Record<string, string> = { race: 'Start race', gp: 'Start cup', timetrial: 'Start run', freeroam: 'Head out', knockout: 'Start' };

const onOff = (): Opt<boolean>[] => [{ v: false, label: 'Off' }, { v: true, label: 'On' }];

/** One-time offer of steering assist. */
export function assistScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  let answer: boolean | null = null;
  const pick = (v: boolean) => { answer = v; hd.close(); };
  const opt = (v: boolean, ic: string, t: string, d: string) => navItem(h('button.mn-choice', { type: 'button' }, icon(ic), h('b', null, t), h('span', null, d)), { id: String(v), primary: !v, onConfirm: () => pick(v) });
  return {
    el: h('div.sr-modal', null, h('div.sr-panel.sr-dialog.mn-assist', null, h('div.mn-eyebrow', null, 'Before your first drive'), h('h2', null, 'Use steering assist?'),
      h('p.sr-muted', null, 'You can change this any time before a race or in Settings.'),
      h('div.mn-choices', null,
        opt(false, 'assist', 'Full control', 'Standard steering. Where the kart goes is all yours.'),
        opt(true, 'route', 'Steering assist', 'A gentle nudge keeps you near the racing line and away from drops.')))),
    hints: () => [{ action: 'confirm', label: 'Select' }, { action: 'back', label: 'Back' }],
    dispose: () => { if (answer !== null) p.done?.(answer); },
  };
}

export function eventScreen(ui: Ui, p: Record<string, any>, hd: ScreenHandle): Screen {
  const f = ui.flow, c = ui.catalog, s = f.sel;
  if (typeof p.mode === 'string') s.mode = engineMode(p.mode);
  if (typeof p.track === 'string' && c.track(p.track)) s.trackId = c.track(p.track)!.id;
  if (typeof p.cup === 'string' && c.cup(p.cup)) s.cupId = p.cup;
  const mode = c.mode(s.mode), M = mode.mode, roam = M === 'freeroam', cup = M === 'gp', trial = M === 'timetrial', heat = M === 'race', elim = M === 'knockout';
  const env = heat || roam;
  const track = (): TrackInfo | undefined => c.track(s.trackId) ?? c.tracks[0];
  const theCup = (): CupInfo | undefined => c.cup(s.cupId) ?? c.cups[0];
  let tcls = trialClass(s.speedClass);
  const cls = () => (trial ? tcls : s.speedClass);
  const setCls = (id: string) => { if (trial) tcls = id; else f.setSel({ speedClass: id }); };
  const best = (id: string) => ui.records.best(id, cls(), ui.settings.assisted);

  // ---------- launch
  let busy = false;
  const launch = () => {
    if (busy || (!roam && !track())) return;
    const go = () => {
      busy = true;
      void (trial ? startTrial(ui, s.trackId, cls()) : start(ui)).finally(() => (busy = false));
    };
    const automated = navigator.webdriver && !ui.ctx.params.raw.has('assistPrompt');
    if (!ui.settings.value.assistOffered && !automated && ui.has('assist')) {
      ui.open('assist', { done: (v: boolean) => { ui.settings.set('steerAssist', v); ui.settings.set('assistOffered', true); go(); } });
    } else go();
  };
  const saved = cup ? f.savedCup?.() ?? null : null;
  const goBtn = btn(saved ? 'Start another cup' : VERB[M] ?? 'Start', saved ? 'restart' : 'play', launch, { kind: saved ? '' : 'primary', cls: 'mn-go', id: 'go', disabled: !roam && !track() });
  let resumeBtn: HTMLElement | null = null, savedCard: HTMLElement | null = null;
  if (saved) {
    const g = cupProgress(ui, saved), me = saved.player;
    resumeBtn = btn('Continue cup', 'play', () => { if (busy) return; busy = true; void Promise.resolve(f.resumeCup?.()).finally(() => (busy = false)); }, { kind: 'primary', cls: 'mn-go', id: 'resume', primary: true });
    savedCard = h('section.mn-saved', { style: `--c:${saved.cup.color}` },
      h('div.mn-eyebrow', null, 'Cup in progress'),
      h('div.mn-saved-head', null, h('div.mn-saved-crest', null, art(ui, 'cup', saved.cup.id, { size: 'hero', color: saved.cup.color })),
        h('div.mn-item-text', null, h('b', null, saved.cup.name), h('small', null, `${g.cls} · ${g.standing}`))),
      me && h('div.mn-saved-who', null, h('div.mn-avatar', null, art(ui, 'racer', me.racerId)), h('span', null, `${c.racer(me.racerId).name} · ${c.kart(me.kartId).name}`)),
      h('p', null, `Next: ${g.race} · ${g.track}`), resumeBtn);
  }

  // ---------- picker
  const picks = new Map<string, HTMLElement>();
  const choose = (id: string) => { f.setSel(cup ? { cupId: id } : { trackId: id }); refresh(); };
  const pick = (id: string, el: HTMLElement) => {
    picks.set(id, navItem(el, { id: 'pick:' + id, group: 'picks', primary: !saved && id === (cup ? theCup()?.id : track()?.id), onFocus: () => { if (id !== (cup ? s.cupId : s.trackId)) choose(id); }, onConfirm: () => { choose(id); if (ui.input.device !== 'touch') hd.focus.focus(saved && id === saved.cup.id ? resumeBtn : goBtn); } }));
    return el;
  };
  const count = cup ? c.cups.length : c.tracks.length;
  if (!roam) {
    if (cup) for (const k of c.cups) pick(k.id, h('button.mn-item.mn-item--cup', { type: 'button', style: `--c:${k.color}` }, h('span.mn-item-art', null, h('span.mn-cupbg', null, art(ui, 'track', k.trackIds[0] ?? '', { bare: true })), art(ui, 'cup', k.id, { size: 'hero' })), h('span.mn-item-text', null, h('b', null, k.name), h('small', null, plural(k.trackIds.length, 'race')), h('span.mn-item-extra'))));
    else for (const t of c.tracks) pick(t.id, h('button.mn-item', { type: 'button' }, h('span.mn-item-art', null, art(ui, 'track', t.id)), h('span.mn-item-text', null, h('b', null, t.name), h('small', null, t.area), h('span.mn-item-extra'))));
  }
  if (!roam && !cup) preloadCourses(ui, c.tracks.slice(0, 6).map((t) => t.id), true);
  const list = h(`div.mn-list.sr-scroll${count <= 1 ? '.is-single' : ''}`, null, [...picks.values()]);

  // ---------- detail
  const detail = h('div.mn-detail');
  let drawn = '', kept: { key: string; el: HTMLElement } | null = null;
  // Reuse the picture when only an option changed.
  const keep = (key: string, make: () => HTMLElement) => (kept?.key === key ? kept.el : (kept = { key, el: make() }).el);
  const koFacts = (t: TrackInfo) => {
    const cuts = knockoutCuts(t), legs = cuts.length + 1;
    return h('div.mn-koformat', null,
      h('div.mn-facts', null, fact('train', `${legWord(legs)} legs`), t.layout === 'sprint' && fact('flag', 'Point to point'), fact('users', '12 racers'), hasWater(t) && waterKey()),
      h('ol.mn-cuts', null, cuts.map((n, i) => h('li', null, h('span.mn-eyebrow', null, `Gate ${i + 1}`), h('b', null, `Top ${n}`))), h('li.is-final', null, h('span.mn-eyebrow', null, 'Final'), h('b', null, 'Win'))),
      h('p.mn-bio', null, `${t.layout === 'sprint' && legs < 4 ? `Shorter format on this one-way run. ` : ''}${cutsText(cuts)}`));
  };
  const drawDetail = () => {
    const key = [s.trackId, s.cupId, s.laps, s.timeOfDay, s.weather, cls(), ui.settings.assisted].join('|');
    if (key === drawn) return; drawn = key;
    const t = track(), k = theCup();
    let kids: Kid[] = [];
    if (roam) {
      const o = c.allTracks.find((x) => x.layout === 'open');
      kids = [h('div.mn-detail-art', null, h('div.sr-art', { html: cityScene(s.timeOfDay ?? o?.timeOfDay ?? 17.8, s.weather ?? o?.weather) })),
        h('div.mn-detail-text', null, h('div.mn-eyebrow', null, icon('pin'), o?.area || 'Singapore'), h('h2', null, 'The whole city'), h('p.mn-quote', null, mode.tagline), h('p.mn-bio', null, mode.description),
          h('div.mn-facts', null, fact('kart', 'Drive'), fact('walk', 'Walk'), fact('train', 'Ride the MRT'), fact('ticket', 'Errands')))];
    } else if (cup && k) {
      const g = ratingGaps(k.trackIds.length, k.ratingGaps);
      kids = [h('div.mn-cuphead', { style: `--c:${k.color}` }, keep(k.id, () => h('div.mn-cupbg', null, art(ui, 'track', k.trackIds[0] ?? '', { size: 'hero', bare: true }))), h('div.mn-cuphead-art', null, art(ui, 'cup', k.id, { size: 'hero' })),
        h('div.mn-detail-text', null, h('div.mn-eyebrow', null, `${plural(k.trackIds.length, 'race')} · ${k.trackIds.length * 15} points`), h('h2', null, k.name), trophyLine(ui, k.id, cls()) ?? h('p.sr-muted', null, `No trophy yet in ${c.speedClass(cls()).name}`))),
        h(`ol.mn-rounds.sr-scroll${k.trackIds.length > 5 ? '.is-many' : k.trackIds.length > 2 && k.trackIds.length <= 4 ? '.is-few.is-grid' : k.trackIds.length <= 2 ? '.is-few' : ''}`, { style: `--c:${k.color}` }, k.trackIds.map((id, i) => {
          const x = c.track(id), run = saved?.cup.id === k.id ? saved : null, n = run && i < run.round ? run.player?.finishes[i] ?? run.results[i]?.player?.place : undefined;
          return x && h('li', { class: !run ? '' : i < run.round ? 'done' : i === run.round ? 'next' : '' }, h('b.sr-display', null, i + 1), h('div.mn-round-art', null, art(ui, 'track', id)),
            h('div.mn-item-text', null, h('b', null, x.name), h('small', null, `${x.area} · ${layoutLabel(x)}`)),
            n ? h('em.mn-round-mark', { title: `Finished ${ordinal(n)}` }, ordinal(n)) : run?.round === i && h('em.mn-round-mark.is-next', null, 'Next'));
        })),
        h('div.mn-goals', null, [3, 2, 1].map((n) => h('span', null, crests(n), h('span.sr-mono', null, `${k.trackIds.length * 15 - g[3 - n]}`))), h('span.sr-muted', null, 'points needed, with a cup win'))];
    } else if (t) {
      const o = env ? { timeOfDay: s.timeOfDay, weather: s.weather } : {};
      const b = trial ? best(t.id) : null, goals = trial ? ui.records.goals(t.id, cls()) : null, lapB = trial ? ui.records.bestLap(t.id, cls(), ui.settings.assisted) : null;
      kids = [keep(`${t.id}|${o.timeOfDay}|${o.weather}`, () => h('div.mn-detail-art', null, art(ui, 'track', t.id, { size: 'hero', plate: true, ...o }))),
        h('div.mn-detail-text', null, h('div.mn-eyebrow', null, icon('pin'), t.area), h('h2', null, t.name), t.tagline && h('p.mn-quote', null, t.tagline),
          elim ? koFacts(t) : trackFacts(t, { laps: heat && t.layout !== 'sprint' ? s.laps : undefined, time: o.timeOfDay, weather: o.weather }),
          elim ? null : trial ? h('div.mn-pb', null,
            h('div', null, h('span.mn-eyebrow', null, 'Personal best'), h('span.mn-pb-time.sr-mono', null, fmtTime(b?.time))),
            b ? [h('div', null, h('span.mn-eyebrow', null, t.layout === 'sprint' ? 'Best section' : 'Best lap'), h('span.sr-mono', null, fmtTime(lapB))), h('div', null, h('span.mn-eyebrow', null, 'Set with'), h('span', null, `${c.racer(b.racerId).name} · ${c.kart(b.kartId).name}`))]
              : h('p.sr-muted', null, 'No times yet. Set the first one.'))
            : !t.tagline && t.description && h('p.mn-bio', null, t.description),
          goals && goalRow(goals, b?.time))];
    } else kids = [h('div.mn-empty', null, icon('route'), h('h2', null, 'No tracks open yet'), h('p.sr-muted', null, 'Courses are still being marshalled. Come back soon.'))];
    replace(detail, ...kids);
  };

  // ---------- options
  const redraws: (() => void)[] = [];
  const opt = <T,>(label: string, o: Opt<T>[] | (() => Opt<T>[]), key: keyof Selection, note?: () => string) => {
    const e = stepper<T>(ui, label, typeof o === 'function' ? o : () => o, () => s[key] as T, (v) => { f.setSel({ [key]: v }); refresh(); }, note);
    redraws.push(e.redraw); return e;
  };
  const classes = trial ? c.speedClasses.filter((x) => x.id === 'standard' || x.id === 'expert') : c.speedClasses;
  const clsNote = h('p.mn-note');
  const clsBtns = classes.map((k) => [k.id, navItem(h('button.mn-class', { type: 'button', style: `--c:${classColor(k.pips)}` }, pips(k.pips), h('span', null, k.name)), {
    id: 'cls:' + k.id, group: 'cls', onConfirm: () => { setCls(k.id); refresh(); },
  })] as const);
  redraws.push(() => { for (const [id, b] of clsBtns) toggle(b, 'is-kept', id === cls()); text(clsNote, c.speedClass(cls()).description); });
  const clsBox = !roam && classes.length > 0 && h('div.mn-classes', null, h('div.mn-eyebrow', null, 'Speed class'), h('div.mn-class-row', { style: `--n:${classes.length}` }, clsBtns.map((x) => x[1])), clsNote);

  const rows: (HTMLElement | false)[] = [];
  let lapsRow: ReturnType<typeof stepper<number | undefined>> | null = null;
  if (heat) {
    lapsRow = stepper<number | undefined>(ui, 'Laps', () => { const d = track()?.laps ?? 3; return [...new Set([1, 2, 3, 4, 5, 6, 7, d, s.laps ?? d])].sort((a, b) => a - b).map((v) => ({ v: v === d ? undefined : v, label: String(v) })); }, () => (s.laps === track()?.laps ? undefined : s.laps), (v) => { f.setSel({ laps: v }); refresh(); }, () => (s.laps && s.laps !== track()?.laps ? 'Custom' : 'Track default'));
    redraws.push(lapsRow.redraw);
    rows.push(lapsRow, opt('Racers', [...new Set([2, 4, 6, 8, 10, 12, s.racers])].sort((a, b) => a - b).map((v) => ({ v, label: String(v) })), 'racers', () => plural(s.racers - 1, 'rival')), opt('Items', onOff(), 'items'));
    if (hasAiLevels(ui)) rows.push(opt('Rivals', [{ v: undefined, label: 'Match class' }, ...c.speedClasses.map((k) => ({ v: k.id, label: k.name }))], 'aiLevel'));
  }
  if (env) {
    const base = () => (roam ? c.allTracks.find((x) => x.layout === 'open') : track());
    rows.push(opt('Time of day', TIMES, 'timeOfDay', () => (s.timeOfDay === undefined ? timeLabel(base()?.timeOfDay) : '')), opt('Weather', WEATHERS, 'weather', () => (s.weather === undefined && base()?.weather ? cap(base()!.weather!) : '')));
  }
  if (trial) {
    const echoes: Opt<Selection['echo']>[] = [{ v: 'mine', label: 'My best', icon: 'echo' }, { v: 'pacer', label: 'Pacer', icon: 'target' }, { v: 'off', label: 'Off', icon: 'eye-off' }];
    if (hasEchoes(ui)) rows.push(opt('Echo', echoes, 'echo', () => (s.echo === 'off' ? 'Solo run' : s.echo === 'pacer' ? 'League pacer' : best(s.trackId) ? 'Races your best' : 'Pacer until you set one')));
    rows.push(h('div.mn-step.mn-step--fixed', null, h('span.mn-step-label', null, 'Loadout'), h('span', null, '3 boosts')));
  }
  const assist = stepper(ui, 'Steering assist', onOff, () => ui.settings.value.steerAssist, (v) => { ui.settings.set('steerAssist', v); ui.settings.set('assistOffered', true); refresh(); }, () => (trial && ui.settings.assisted ? 'Separate records' : ''));
  redraws.push(assist.redraw); rows.push(assist);

  function refresh() {
    const id = cup ? theCup()?.id : track()?.id;
    for (const [k, el] of picks) {
      toggle(el, 'is-kept', k === id);
      const x = el.querySelector('.mn-item-extra')!;
      if (cup) x.replaceChildren(trophyLine(ui, k, cls()) ?? '');
      else if (trial) { const b = best(k); x.replaceChildren(b ? h('span.sr-mono', null, fmtTime(b.time)) : ''); } else text(x, elim ? `${knockoutCuts(c.track(k)!).length + 1} legs` : layoutLabel(c.track(k)!));
    }
    if (lapsRow) lapsRow.style.display = track()?.layout === 'sprint' ? 'none' : '';
    for (const r of redraws) r();
    drawDetail();
  }
  if (!roam && track() && !c.track(s.trackId)) s.trackId = track()!.id;
  if (cup && theCup()) s.cupId = theCup()!.id;
  refresh();

  const r = c.racer(s.racerId);
  const who = () => h('div.mn-launch-who', null, h('div.mn-avatar', null, art(ui, 'racer', r.id)), h('div.mn-item-text', null, h('b', null, r.name), h('small', null, c.kart(s.kartId).name)));
  const opts = [clsBox, h('div.mn-steplist', null, h('div.mn-eyebrow', null, heat ? 'Race options' : roam ? 'Conditions' : 'Options'), rows)];
  const side = h('aside.mn-opts', null,
    h('div.mn-opts-scroll.sr-scroll', null, savedCard, saved ? h('section.mn-another', null, h('h3', null, 'Another cup'), who(), opts) : opts),
    h('div.mn-launch', null, !saved && who(), goBtn));
  const body = h(`div.mn-event-body${roam ? '.is-roam' : ''}${saved ? '.has-saved' : ''}`, { 'data-mode': M }, !roam && count > 0 && list, detail, side);
  const title = roam ? mode.name : cup ? 'Choose a cup' : 'Choose a track';
  const back = backer(ui);
  const cycle = (d: number) => {
    if (roam || classes.length < 2) return;
    const i = Math.max(0, classes.findIndex((k) => k.id === cls()));
    setCls(classes[(i + d + classes.length) % classes.length].id); ui.sfx('tab'); refresh();
  };
  return {
    el: page(ui, 'event', title, roam ? mode.kind || 'Free roam' : mode.name, body, steps(2)),
    hints: () => {
      if (ui.input.device === 'touch') return [];
      const out: Hint[] = [{ action: 'confirm', label: 'Select' }, { action: 'alt2', label: saved ? 'Start another cup' : VERB[M] ?? 'Start' }];
      if (!roam && classes.length > 1) out.push({ action: 'tabNext', label: 'Class' });
      return [...out, { action: 'back', label: 'Back' }];
    },
    onNav: (e) => {
      if (e.action === 'alt2' || (e.action === 'pause' && e.device === 'gamepad')) { launch(); return true; }
      if (e.action === 'tabNext' || e.action === 'tabPrev') { cycle(e.action === 'tabNext' ? 1 : -1); return true; }
      return back(e);
    },
    onResume: () => refresh(),
  };
}
