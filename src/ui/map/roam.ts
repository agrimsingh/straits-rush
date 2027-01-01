/** Free-roam overlay: minimap, place announcements, waypoint, prompts, objective and traversal state. */
import './roam.css';
import { Vector3 } from 'three';
import type { FrameInfo, RaceSession } from '../../core/world-types';
import type { UiObjective, UiPrompt } from '../api';
import { prettify } from '../core/catalog';
import { fmtDist, fmtTime, h, show, text, toggle } from '../core/dom';
import type { NavEvent } from '../core/nav';
import type { Feature, Ui } from '../core/types';
import { CRUISE_PROMPT, errandKind, guideOf, rivalOf, type Cruise } from './cruise';
import { drawEdge, edgeOf } from './edge';
import { clamp, headingOf, inBox, wrapAngle } from './geom';
import { glyphSvg, hasGlyph } from './icons';
import { repeats, type Course, type PlayerPose } from './model';
import { drawErrand, drawHint, drawRival, rivalColor, drawMarker, drawPin, drawPlayer, markerColor, Painter, showsAt } from './render';
import { districtAt } from './places';
import type { MapKit } from './shared';

const MODES: Record<string, [string, string]> = { kart: ['Kart', 'kart'], drive: ['Kart', 'kart'], foot: ['On foot', 'foot'], walk: ['On foot', 'foot'], ride: ['Riding', 'ride'], aerial: ['Aerial cam', 'aerial'], fly: ['Aerial cam', 'aerial'], photo: ['Photo cam', 'aerial'] };

interface Prompt extends UiPrompt { explore?: boolean }

export function createRoam(ui: Ui, K: MapKit): Feature {
  const M = K.model, painter = new Painter(M, K.pal);
  K.subs.add((p) => { painter.pal = p; sig = ''; });

  const mk = (c: string, ...k: (Node | string)[]) => h(`div.${c}`, null, ...k);
  // minimap
  const mini = h('canvas.mp-mini-c'); const mg = mini.getContext('2d', { alpha: false })!;
  const hereStreet = h('b'), hereArea = h('span');
  const mapKey = h('kbd.sr-key');
  const plate = mk('mp-here', hereStreet, hereArea);
  const north = h('i.mp-north-tick', null, h('b', null, 'N'));
  const miniWrap = h('button.mp-mini', { type: 'button', tabindex: '-1', 'aria-label': 'Open city map', onclick: () => { if (!ui.top) { ui.sfx('select'); ui.open('map'); } } }, mini, north, h('span.mp-mini-key', null, mapKey));
  const br = mk('mp-br', plate, miniWrap);

  const annT = h('div.mp-ann-t'), annS = h('div.mp-ann-s'), ann = mk('mp-ann', annS, annT);

  const objT = h('div.mp-obj-t'), objD = h('div.mp-obj-d'), objN = h('b.mp-obj-n'), objTime = h('span.mp-obj-time'), objFill = h('i'), objBar = mk('mp-obj-bar', objFill);
  const objIc = h('span.mp-ic0'), aimTip = h('i.mp-aim', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8.5 19L12 16.5 3.5 21z" fill="currentColor"/></svg>' }), aimDist = h('b');
  const aim = mk('mp-obj-aim', aimTip, aimDist);
  const goldEl = h('span.mp-obj-gold');
  const objTag = h('div.mp-obj-tag'), foeT = h('span'), foeFill = h('i'), foe = mk('mp-obj-foe', foeT, mk('mp-foe-bar', foeFill));
  const obj = mk('mp-obj', objTag, mk('mp-obj-h', objIc, objT), mk('mp-obj-big', objTime, objN), objD, mk('mp-obj-f', objBar), foe, mk('mp-obj-aim', aim, goldEl));
  const objFoot = aim.parentElement!;
  const count = mk('mp-countdown');

  const modeIc = h('span.mp-ic0'), modeL = h('b'), modeKey = h('kbd.sr-key'), modeHint = h('span');
  const modeEl = mk('mp-mode', modeIc, modeL, mk('mp-mode-hint', modeKey, modeHint));
  const stName = h('b'), stSub = h('span'), stPills = mk('mp-st-pills'), stDeps = mk('mp-st-deps');
  const stEl = mk('mp-st', stPills, mk('mp-st-id', stName, stSub), stDeps);
  

  const prHeadT = h('b'), prHeadS = h('span'), prIc = h('span.mp-ic0', { html: glyphSvg('track'), 'data-i': 'track' }), prHead = mk('mp-pr-head', prIc, mk('mp-pr-ht', prHeadT, prHeadS));
  const prList = mk('mp-pr-list'), pr = mk('mp-prompts', prHead, prList);
  // Prompts share the left column, clear of the kart.
  const bl = mk('mp-bl', pr, stEl, modeEl);

  const wpArrow = h('i.mp-wp-arrow'), wpDist = h('b'), wpName = h('span'), wp = mk('mp-wp', wpArrow, mk('mp-wp-pin'), mk('mp-wp-l', wpName, wpDist));
  const el = mk('mp-roam', wp, ann, mk('mp-tl', obj), count, bl, br);
  show(el, false); show(obj, false); show(stEl, false); show(pr, false); show(wp, false); show(count, false);

  let race: RaceSession | null = null, active = false;
  let feedV = -1, sig = '', prompts: Prompt[] = [];
  let slowT = 0, drawT = 0, rot = 0, radius = 250, size = 0, dpr = 1, vw = innerWidth, vh = innerHeight;
  let area = '', street = '', candArea = '', candStreet = '', holdArea = 0, holdStreet = 0, annLeft = 0, sinceStreet = 99, airT = 0;
  let zone: Course | null = null, stopped = 0, viaExplore = false, armed: string | null = null, quiet = 0, travelling = 0;
  let offs: (() => void)[] = [];
  let pose: PlayerPose | null = null;
  let wpY = 0, wpKey = '';
  const v3 = new Vector3();
  /** The banner names this place, so the minimap's label waits. */
  const syncPlate = () => toggle(plate, 'is-quiet', annLeft > 0.4);

  const announce = (title: string, sub?: string) => {
    if (!title || K.stage?.quiet) return;
    if (repeats(sub, title)) sub = '';
    text(annT, title); text(annS, sub ?? ''); show(annS, !!sub);
    ann.classList.remove('is-on'); void ann.offsetWidth; ann.classList.add('is-on'); toggle(ann, 'hold', !!K.stage?.freeze);
    annLeft = K.stage?.freeze ? Infinity : 4.2; sinceStreet = 0; syncPlate();
  };

  const measure = () => {
    vw = ui.root.clientWidth || innerWidth; vh = ui.root.clientHeight || innerHeight;
    const s = Math.round(mini.clientWidth) || 0; dpr = clamp(devicePixelRatio || 1, 1, 2);
    if (s && (s !== size || mini.width !== Math.round(s * dpr))) { size = s; mini.width = mini.height = Math.round(s * dpr); }
  };

  // ---------- prompts
  let cruise: Cruise | undefined;
  const enterable = () => (M.roamService?.ownsTrackEntries === true ? [] : M.courseList());
  const busy = () => !!cruise?.active || !!ui.feed.objective;
  const tryOf = <T,>(f: () => T): T | null => { try { return f() ?? null; } catch { return null; } };

  const unregister = () => { offs.forEach((f) => tryOf(f)); offs = []; viaExplore = false; };
  const register = () => {
    unregister();
    const ex = M.explore;
    if (!active || !ex || typeof ex.addInteraction !== 'function' || ex.active === false || !explores()) return;
    viaExplore = true;
    for (const c of enterable()) {
      const at = { x: c.entry.x, y: c.entry.y ?? ui.ctx.world.groundHeight(c.entry.x, c.entry.z), z: c.entry.z };
      try {
        offs.push(ex.addInteraction({
          // Gameplay's entries answer to the drive controls in the kart, so only walking goes through explore.
          id: `map:track:${c.info.id}`, radius: c.radius + 4, label: `${ui.catalog.mode('race').name}: ${c.info.name}`, modes: c.gate ? ['foot'] : ['kart', 'foot'], priority: -0.5, heightTolerance: 20,
          pos: () => { if (c.entry.y === undefined && pose) at.y = pose.y; return at; },
          enabled: () => zone === c && quiet <= 0 && !busy(),
          activate: () => { ui.sfx('select'); void M.race(c.info.id, 'race'); },
        } as any));
      } catch (e) { console.warn('[map] interaction', e); unregister(); return; }
    }
  };
  /** explore offers interactions only to a human, and we need to read its choice. */
  const explores = () => { const ex = M.explore; return !!ex && typeof ex.addInteraction === 'function' && typeof ex.prompt === 'function' && ex.active !== false && (!race || race.sim.karts[race.focus]?.kind === 'player'); };

  /** explore's focused interaction. undefined = not exposed. */
  const explorePrompt = (): { id?: string; label: string } | null | undefined => {
    const ex = M.explore; if (!ex || ex.active === false || typeof ex.prompt !== 'function') return undefined;
    const v = tryOf(() => ex.prompt() as { id?: string; label?: string } | string | null);
    if (!v) return null;
    if (typeof v === 'string') return { label: v };
    return v.label ? { id: v.id, label: String(v.label) } : null;
  };
  const exKeys = () => { const m = pose?.mode ?? 'kart'; return { keyboard: m === 'aerial' ? 'Enter' : 'E', gamepad: m === 'kart' ? 'L3' : ui.input.glyph('confirm') }; };

  // explore draws its own prompt and hints; keep ours clear of them.
  let exHud: { root: HTMLElement; prompt: HTMLElement | null; hints: HTMLElement | null } | null = null;
  const findExHud = () => {
    if (exHud && !exHud.root.isConnected) exHud = null;
    if (!exHud && M.explore) { const root = ui.ctx.ui.querySelector<HTMLElement>('.ex-hud'); if (root) exHud = { root, prompt: root.querySelector('.ex-prompt'), hints: root.querySelector('.ex-hints') }; }
    return exHud;
  };
  const setPx = (n: HTMLElement, k: 'translate' | 'bottom', v: string) => { if (n.style[k] !== v) n.style[k] = v; };
  const over = (top: number, bottom: number) => (bottom > top - 12 ? Math.round(bottom - top + 12) : 0);
  const exDraws = () => { const H = findExHud(); return H && H.root.style.display !== 'none' ? H : null; };
  let ceiling = Infinity;
  const dodge = () => {
    const H = exDraws();
    // Offsets ignore transforms, so everything is measured against the resting layout.
    const hints = !!H?.hints && H.hints.childElementCount > 0 && Number(H.hints.style.opacity || 0) > 0.02;
    const ep = H?.prompt?.offsetHeight ? H.prompt : null;
    const up = hints ? over(H!.hints!.offsetTop, bl.offsetTop + bl.offsetHeight) : 0;
    setPx(bl, 'translate', up ? `0 ${-up}px` : '');
    ceiling = Infinity;
    if (vw <= 700 && prompts.length) {
      // Portrait: above the column and above the driver's helmet.
      const top = Math.min(vh * 0.55, bl.offsetTop - up - 8, ep ? ep.offsetTop - 8 : vh);
      setPx(pr, 'bottom', `${Math.round(bl.offsetTop - up - top + bl.offsetHeight)}px`);
      ceiling = top - pr.offsetHeight;
    } else {
      setPx(pr, 'bottom', '');
      // Out of the kart, keep extra choices next to the prompt explore draws for the same entry.
      const join = !!ep && prompts.length > 0 && (pose?.mode ?? 'kart') !== 'kart' && prHead.style.display !== 'none';
      toggle(pr, 'beside', join);
      if (join) setPx(pr, 'bottom', `${Math.round(bl.offsetTop - up + bl.offsetHeight - ep!.offsetTop + 12)}px`);
    }
    return hints;
  };

  const headIcon = (n: string) => { if (prIc.dataset.i !== n) { prIc.dataset.i = n; prIc.innerHTML = glyphSvg(n); } };
  const collect = (): Prompt[] => {
    let out: Prompt[] = [...ui.feed.prompts.values()].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));
    const ep = explorePrompt();
    const driving = (pose?.mode ?? 'kart') === 'kart';
    let mine = false;
    if (zone && quiet <= 0 && !busy() && !cruise?.offer) {
      const c = zone, id = c.info.id, theirs = viaExplore && !(c.gate && driving);
      mine = theirs ? ep?.id === `map:track:${id}` : !ep;
      if (mine) {
        out = out.filter((p) => p.id !== CRUISE_PROMPT);
        const lead: Prompt = { id: 'map:race', label: ui.catalog.mode('race').name, icon: 'track', action: theirs ? 'none' : 'interact', keys: theirs ? exKeys() : undefined, explore: theirs, onTrigger: () => void M.race(id, 'race') };
        out.unshift(...(theirs && exDraws()?.prompt ? [] : [lead]),
          { id: 'map:trial', label: ui.catalog.mode('timetrial').name, icon: 'timer', action: 'alt', onTrigger: () => void M.race(id, 'timetrial') },
          { id: 'map:route', label: 'See route', icon: 'route', action: 'alt2', onTrigger: () => ui.open('map', { select: id, route: 1 }) });
        text(prHeadT, c.info.name);
        text(prHeadS, [repeats(c.info.area, c.info.name) ? '' : c.info.area, c.closed ? `${c.info.laps} lap${c.info.laps === 1 ? '' : 's'}` : 'Point to point'].filter(Boolean).join(' · '));
        prHead.style.setProperty('--c', c.color); headIcon('track');
      }
    }
    const own = out.find((p) => p.id === CRUISE_PROMPT);
    const offered = cruise?.offer ? cruise.errand?.(cruise.offer) : undefined;
    if (own && offered) own.icon ??= errandKind(offered.objective.type, offered.theme)?.[1] ?? 'errand';
    else if (!own && K.stage && cruise?.offer) {
      // The bridge waits for a running clock, which staged captures stop.
      const e = cruise.errand?.(cruise.offer), id = cruise.offer;
      if (e) out.push({ id: 'map:offer', label: `Start ${e.name}`, detail: e.description, icon: errandKind(e.objective.type, e.theme)?.[1] ?? 'errand', onTrigger: () => M.roamService?.start?.(id) });
    }
    // Duels get their own header and wording.
    const di = out.findIndex((p) => p.id === CRUISE_PROMPT || p.id === 'map:offer');
    const foeDef = di >= 0 && !mine ? rivalOf(cruise, cruise?.offer ?? (cruise?.canRetry ? cruise.last?.id : null)) : undefined;
    if (foeDef) {
      const again = !cruise?.offer, won = !!tryOf(() => cruise?.status?.(foeDef.duel.id)?.grade);
      text(prHeadT, foeDef.name); text(prHeadS, again ? 'Duel · rematch' : won ? 'Duel · you beat them before' : 'Roaming rival wants a duel');
      prHead.style.setProperty('--c', rivalColor(K.pal)); headIcon('duel');
      out[di] = { ...out[di], label: again ? 'Rematch' : 'Accept duel', detail: again ? foeDef.duel.name : foeDef.duel.description, icon: 'duel' };
    }
    toggle(pr, 'is-duel', !!foeDef);
    show(prHead, mine || !!foeDef);
    if (ep) {
      out = out.filter((p) => p.explore || (p.action ?? 'interact') !== 'interact');
      if (!mine && !findExHud()?.prompt && !out.some((p) => p.id === ep.id || p.label === ep.label)) out.unshift({ id: `explore:${ep.id ?? ep.label}`, label: ep.label, action: 'none', keys: exKeys(), explore: true });
    }
    // One prompt per action.
    const seen = new Set<string>();
    return out.filter((p) => {
      const a = p.explore ? 'interact' : p.action === 'confirm' ? 'interact' : p.action ?? 'interact';
      if (a !== 'none' && seen.has(a)) return false;
      seen.add(a); return true;
    }).slice(0, 4);
  };
  // In the kart the D-pad steers, so move these choices onto the bumpers.
  let lent: [number, NavEvent['action']][] = [];
  const giveBack = () => { for (const [b, a] of lent) { if (a) ui.input.padPlay[b] = a; else delete ui.input.padPlay[b]; } lent = []; };
  const arrangePad = (list: Prompt[]) => {
    const want = (pose?.mode ?? 'kart') === 'kart' && list.some((p) => p.action === 'alt' || p.action === 'alt2');
    if (want === lent.length > 0) return;
    if (!want) { giveBack(); return; }
    const P = ui.input.padPlay;
    const bind = (b: number, a?: NavEvent['action']) => { lent.push([b, P[b]]); if (a) P[b] = a; else delete P[b]; };
    bind(4, 'alt'); bind(5, 'alt2');
    if (P[14] === 'alt') bind(14);
    if (P[15] === 'alt2') bind(15);
  };
  const glyph = (p: Prompt) => {
    const a = p.action ?? 'interact', own = ui.input.device === 'gamepad' ? p.keys?.gamepad : p.keys?.keyboard;
    if (own) return own;
    if (lent.length && ui.input.device === 'gamepad' && (a === 'alt' || a === 'alt2')) return ui.input.glyph(a === 'alt' ? 'tabPrev' : 'tabNext');
    return a === 'none' ? '' : ui.input.playGlyph(a);
  };
  let lastEp = '';
  const drawPrompts = () => {
    prompts = collect(); arrangePad(prompts);
    lastEp = explorePrompt()?.label ?? '';
    const s = `${ui.input.device}|${zone?.info.id}|${prompts.map((p) => `${p.id}|${p.label}|${p.detail}|${glyph(p)}`).join(';')}`;
    if (s === sig) return;
    sig = s; show(pr, prompts.length > 0);
    prList.replaceChildren(...prompts.map((p, i) => {
      const k = glyph(p);
      return h('button.mp-prompt', { type: 'button', tabindex: '-1', class: i === 0 && p.id !== 'map:trial' && p.id !== 'map:route' ? 'lead' : '', onclick: () => { const q = prompts[i] ?? p; q.onTrigger?.(); if (!q.id.startsWith('map:') && !q.explore) ui.ctx.events.emit('ui:promptTriggered', { id: q.id }); } },
        k ? h('kbd.sr-key', null, k) : null, p.icon && hasGlyph(p.icon) && !(p.id.startsWith('map:') && p.id !== 'map:offer' && k) ? h('span.mp-ic0', { html: glyphSvg(p.icon) }) : null,
        h('span.mp-pr-t', null, h('b', null, p.label), p.detail ? h('span', null, p.detail) : null));
    }));
    dodge();
  };

  // ---------- objective and status
  let segN = 0, wpSeen = false;
  const drawObj = (o: UiObjective | null) => {
    show(obj, !!o); if (!o) return;
    const run = cruise?.active, duel = rivalOf(cruise, run?.id), kind = run && errandKind(run.kind, cruise?.def?.theme), icn = duel ? 'duel' : kind?.[1] || 'goal';
    toggle(obj, 'is-duel', !!duel); text(objTag, duel ? `Duel · You vs ${duel.name}` : ''); show(objTag, !!duel);
    if (objIc.dataset.i !== icn) { objIc.dataset.i = icn; objIc.innerHTML = glyphSvg(icn); }
    let detail = (run?.target ? o.detail?.replace(/ · \d+ m\b/, '') : o.detail) ?? '';
    text(objT, o.title);
    const target = run?.gold ?? null;
    if (run) detail = detail.replace(/ · Gold pace$/, '');
    text(goldEl, target === null ? '' : `Gold ${run!.kind === 'stunts' ? `${target} pts` : fmtTime(target, 1)}`);
    toggle(goldEl, 'off', !!run && run.onGold === false);
    show(objTime, o.time !== undefined && o.time !== null);
    if (o.time !== undefined && o.time !== null) { text(objTime, fmtTime(o.time, 1)); toggle(objTime, 'low', o.time < 10); }
    const counted = o.goal !== undefined && o.goal > 0, tally = counted ? `${o.done ?? 0}/${o.goal}` : '';
    // Gameplay writes counts into the detail line and uses 0/1 for single targets.
    const big = run && (run.kind === 'gates' || run.kind === 'collect' || run.kind === 'claim' || (run.kind === 'chase' && o.goal! > 1));
    if (big) detail = detail.replace(/^(Gate|Collect|Claim) \d+\/\d+( · )?/, '').replace(/^(Catch the courier) \d+\/\d+/, '$1');
    if (run?.kind === 'claim' && detail) detail = `Hold the zones · ${detail}`;
    if (duel) detail = detail.replace('the courier', duel.name);
    if (run?.kind === 'stunts' && cruise?.def?.objective.line) detail += ' · Follow the line';
    let claim = 0;
    if (run?.kind === 'claim' && race) for (const e of race.sim.entities) if (e.alive && e.type === 'errandZone' && e.data.rival > claim) claim = e.data.rival;
    show(foe, claim > 0);
    if (claim > 0) { text(foeT, `Rival claiming a zone · ${Math.round(claim * 100)}%`); const tr = `scaleX(${claim.toFixed(2)})`; if (foeFill.style.transform !== tr) foeFill.style.transform = tr; }
    text(objD, detail); show(objD, !!detail);
    text(objN, run && !big && (o.goal! <= 1 || /\d\s*\/\s*\d/.test(o.detail ?? '')) ? '' : tally);
    show(objTime.parentElement!, !!(objN.textContent || (o.time !== undefined && o.time !== null)));
    // One segment per gate or pickup.
    const segs = counted && o.goal! > 1 && o.goal! <= 16 && run?.kind !== 'stunts' && run?.kind !== 'shadow' ? o.goal! : 0;
    if (segs !== segN) { segN = segs; objBar.replaceChildren(...(segs ? Array.from({ length: segs }, () => h('u')) : [objFill])); toggle(objBar, 'segs', segs > 0); }
    for (let i = 0; i < segs; i++) toggle(objBar.children[i], 'on', i < (o.done ?? 0));
    const f = run && (o.goal ?? 0) <= 1 && !o.progress ? undefined : o.progress ?? (counted ? (o.done ?? 0) / o.goal! : undefined);
    show(objBar.parentElement!, f !== undefined);
    if (f !== undefined) { const tr = `scaleX(${clamp(f, 0, 1).toFixed(3)})`; if (objFill.style.transform !== tr) objFill.style.transform = tr; }
  };
  const pills = (codes: string[]) => codes.map((c) => { const L = M.net.lineOfCode(c); return h('span.mp-st-pill', { style: `background:${L.color};color:${L.text}` }, c); });
  let stSig = '';
  const drawStatus = (p: PlayerPose, theirHints: boolean) => {
    const mode = K.stage?.mode ?? p.mode, ex = M.explore;
    const custom = tryOf(() => M.roamService?.modes?.())?.find((m) => m.id === mode);
    const [label, icon] = MODES[mode] ?? [prettify(mode), 'ride'];
    text(modeL, custom?.label ?? (mode === 'ride' ? rideName() : label));
    const icn = custom?.icon && hasGlyph(custom.icon) ? custom.icon : icon;
    if (modeIc.dataset.i !== icn) { modeIc.dataset.i = icn; modeIc.innerHTML = glyphSvg(icn); }
    const can = (!!ex && ex.active !== false && typeof ex.walk === 'function') || !!K.stage?.mode;
    const hint = !can ? '' : mode === 'kart' ? 'Get out' : mode === 'foot' ? '' : mode === 'aerial' ? 'Land' : 'Leave';
    text(modeHint, hint); text(modeKey, ui.input.device === 'gamepad' ? (mode === 'aerial' ? '↓' : 'L3') : mode === 'aerial' ? 'O' : 'V');
    const hinted = !!hint && !theirHints && !busy() && ui.input.device !== 'touch';
    show(modeHint.parentElement!, hinted);
    // Driving is the default, so a bare chip says nothing.
    show(modeEl, hinted || (mode !== 'kart' && mode !== 'drive'));

    let st = K.stage?.station ?? null;
    if (!st) {
      const tr = M.transit; let w: any = null;
      try { w = tr?.where?.() ?? null; } catch { w = null; }
      if (w && (w.station || w.train)) {
        const s = M.net.station(w.station), t = w.train ? M.trains().find((q) => q.id === w.train) : undefined;
        const lv = w.level ? String(w.level) : '';
        if (t) st = { name: t.next ? `Next: ${t.next.name}` : M.net.line(t.line).name, codes: [t.line], level: t.to ? `to ${t.to}` : M.net.line(t.line).name };
        else if (s) st = { name: s.name, codes: s.codes, level: /^[A-Z]{0,2}\d/.test(lv) ? `Level ${lv}` : lv && lv !== 'train' ? prettify(lv) : '', next: M.departures(s).slice(0, 2) };
        else if (w.station) st = { name: prettify(String(w.station)), codes: [], level: w.level ?? '' };
      }
    }
    const sg = st ? JSON.stringify([st.name, st.level, st.next?.map((n) => [n.to, n.eta < 30 ? 0 : Math.ceil(n.eta / 60)])]) : '';
    if (sg === stSig) return;
    stSig = sg; show(stEl, !!st);
    if (!st) return;
    stPills.replaceChildren(...pills(st.codes)); text(stName, st.name); text(stSub, st.level ?? '');
    stDeps.replaceChildren(...(st.next ?? []).map((n) => h('div', null, h('i', { style: `background:${M.net.line(n.line).color}` }), h('span', null, n.to), h('b', null, n.eta < 30 ? 'Now' : `${Math.ceil(n.eta / 60)} min`))));
  };
  const rideName = () => { const id = ui.ctx.game.traversal?.id ?? ''; return /mrt|train|transit/i.test(id) ? 'On the MRT' : /boat|bum/i.test(id) ? 'By boat' : /flyer|wheel/i.test(id) ? 'On the Flyer' : 'Riding'; };

  // ---------- minimap
  const drawMini = (p: PlayerPose) => {
    if (!size) return;
    const pal = K.pal, c = size / 2, scale = c / radius;
    K.base.draw(mg, { x: p.x, z: p.z, rotation: rot, scale, w: size, h: size }, dpr, K.stage ? Infinity : 3);
    const X = painter.xf.set({ x: p.x, z: p.z, rot, scale, w: size, h: size, ox: c, oy: c, dpr, u: clamp(size / 300, 0.55, 1.2) });
    const u = X.f.u, g = mg;
    g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(0, 0, size, size);
    const run = cruise?.active, w = run ? null : M.waypoint;
    for (const co of M.courseList()) painter.drawCourse(g, co, { thin: true, dim: !!w || !!run });
    drawEdge(g, X, M.edge, pal, { mini: true, alert: edgeOf(race)?.warning(race!.focus)?.level });
    if (w) painter.drawRoute(g, M.guidance(p), p, w);
    if (run && race) drawErrand(g, X, race.sim.entities, pal, c - 16 * u, M.keepLine(guideOf(cruise?.def)?.l));
    else for (const m of M.markers()) {
      if (m.rival || (m.ref && m.kind === 'collectible' && m.done)) continue;
      if (!inBox(X.box, m.x, m.z)) continue;
      const x = X.X(m.x, m.z), y = X.Y(m.x, m.z), d = Math.hypot(x - c, y - c);
      const edge = m.kind === 'track' ? c - 13 * u : c + 10;
      if (m.builtIn && m.layer !== 'mrt' && m.layer !== 'tracks' && (m.pri < 48 || !showsAt(m, scale, false))) continue;
      if (d > (m.kind === 'track' ? c * 2.6 : edge)) continue;
      const k = d > edge ? edge / d : 1, mx = c + (x - c) * k, my = c + (y - c) * k;
      if (m.radius) drawHint(g, x, y, m.radius * scale, markerColor(m, pal), pal);
      if (m.station) painter.drawStationDot(g, m.station, mx, my, 7 * u, false); else drawMarker(g, m, mx, my, (m.kind === 'track' ? 11 : 9) * u, pal);
    }
    if (!run) for (const r of M.rivals()) {
      let x = X.X(r.x, r.z), y = X.Y(r.x, r.z); const d = Math.hypot(x - c, y - c), lim = c - 18 * u;
      if (d > c * 2.2) continue;
      if (d > lim) { x = c + ((x - c) / d) * lim; y = c + ((y - c) / d) * lim; }
      drawRival(g, r, x, y, rot - r.heading, u, pal);
    }
    // North tick seated on the rim.
    north.style.transform = `translate(${(Math.sin(rot) * c).toFixed(1)}px,${(-Math.cos(rot) * c).toFixed(1)}px)`;
    if (w) {
      let x = X.X(w.x, w.z), y = X.Y(w.x, w.z); const d = Math.hypot(x - c, y - c), lim = c - 22 * u;
      if (d > lim) { x = c + ((x - c) / d) * lim; y = c + ((y - c) / d) * lim + 8; }
      drawPin(g, x, y, u * 1.05, pal);
    }
    drawPlayer(g, c, c, rot - p.heading, Math.max(1, u * 1.6), pal);
  };

  // ---------- per frame
  let aimA = '', goT = 0, wasCount = false;
  /** Bearing arrow and countdown for the running errand. */
  const drawAim = (p: PlayerPose, dt: number) => {
    const run = cruise?.active, t = run?.target;
    let n = '';
    if (run?.status === 'countdown') { n = String(Math.max(1, Math.ceil(run.countdown - 1e-6))); goT = 1; }
    else if (run && goT > 0) { goT -= dt; n = 'Go!'; }
    if (!!n !== wasCount) { wasCount = !!n; show(count, wasCount); }
    if (n) text(count, n);
    const areaRun = run?.kind === 'stunts' && !cruise?.def?.objective.line && run.targetDistance < (cruise?.def?.objective.area?.radius ?? 100);
    const on = !!t && !areaRun; aimOn = on;
    const far = on && !wpSeen; show(aim, far); show(objFoot, far || !!goldEl.textContent);
    if (!on || !t || !ui.feed.objective) return;
    // Relative to the view, so the arrow agrees with the screen.
    const e = ui.ctx.camera.matrixWorld.elements, a = (-wrapAngle(headingOf(t.x - p.x, t.z - p.z) - (K.stage?.freeze ? p.heading : headingOf(-e[8], -e[10])))).toFixed(2);
    if (a !== aimA) { aimA = a; aimTip.style.transform = `rotate(${a}rad)`; }
    text(aimDist, fmtDist(run!.targetDistance));
  };
  let aimOn = false, entrySeen: unknown = null, runSeen = '', arrived: string | null = null, offRace: (() => void) | null = null;

  const drawWp = (p: PlayerPose) => {
    const run = cruise?.active;
    const w: { x: number; y?: number; z: number; label?: string } | null | undefined = run ? (aimOn ? run.target : null) : M.waypoint;
    wpSeen = false;
    if (!w || run?.status === 'countdown') { show(wp, false); return; }
    const d = Math.hypot(w.x - p.x, w.z - p.z);
    toggle(wp, 'is-target', !!run); toggle(wp, 'is-duel', !!run && !!rivalOf(cruise, run.id));
    // Gameplay clears arrivals for the kart itself.
    if (!run && !(cruise && p.mode === 'kart') && d < (p.mode === 'foot' ? 8 : 30) && !K.stage && quiet <= 0) {
      if (!ui.feed.objective) { ui.service.setWaypoint(null); if (!zone) ui.toast({ text: 'You made it', sub: w.label, tone: 'good' }); show(wp, false); return; }
    }
    if (run) { wpY = w.y ?? p.y; wpKey = ''; }
    else { const key = `${w.x},${w.z}`; if (key !== wpKey) { wpKey = key; wpY = ui.ctx.world.groundHeight(w.x, w.z); } }
    show(wp, true);
    text(wpDist, fmtDist(d)); text(wpName, w.label ?? (run ? rivalOf(cruise, run.id)?.name ?? '' : ''));
    const cam = ui.ctx.camera;
    v3.set(w.x, wpY + clamp(d * 0.03, 3, 40), w.z).applyMatrix4(cam.matrixWorldInverse);
    const behind = v3.z > -0.5, side = v3.x;
    v3.set(w.x, wpY + clamp(d * 0.03, 3, 40), w.z).project(cam);
    let x = (v3.x * 0.5 + 0.5) * vw, y = (-v3.y * 0.5 + 0.5) * vh;
    const mx = Math.max(50, vw * 0.06), top = vh * (vw <= 700 ? 0.28 : 0.16), bot = Math.max(top, Math.min(vh * 0.68, ceiling - 60));
    const off = behind || x < mx || x > vw - mx;
    let ang = 0;
    if (behind) { ang = side > 0 ? 1 : -1; x = ang > 0 ? vw - mx : mx; y = vh * 0.45; }
    else if (off) ang = x < mx ? -1 : 1;
    x = clamp(x, mx, vw - mx); y = clamp(y, top, bot);
    wpSeen = !off; toggle(wp, 'is-off', off); toggle(wp, 'to-left', ang < 0);
    wp.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
  };

  const slow = (p: PlayerPose, dt: number) => {
    measure();
    show(br, ui.settings.value.showMinimap !== false);
    text(mapKey, ui.input.playGlyph('map'));
    sinceStreet += dt; quiet -= dt;
    // Place names, debounced.
    const a = districtAt(p.x, p.z)?.name ?? '', indoor = (ui.ctx.env.indoor ?? 0) > 0.6;
    const s = indoor || p.mode === 'aerial' || p.mode === 'ride' ? '' : M.city.streetAt(p.x, p.z, 28) ?? (M.city.streetAt(p.x, p.z, 60) === street ? street : '');
    holdArea = a === candArea ? holdArea + dt : 0; candArea = a;
    holdStreet = s === candStreet ? holdStreet + dt : 0; candStreet = s;
    if (M.settled && M.city.source === 'geo' && !M.city.detailed && airT < 4) airT += dt;
    else if (travelling <= 0) {
      if (a && a !== area && (holdArea > 1.2 || !area)) { area = a; street = s; if (!indoor && !cruise?.active) announce(a, s || undefined); }
      else if (s !== street && holdStreet > (s ? 0.6 : 2.5)) { street = s; if (s && sinceStreet > 7 && !K.stage?.freeze && !cruise?.active) announce(s, a || undefined); }
    }
    text(hereStreet, street || area || 'Singapore'); text(hereArea, street ? area : ''); show(hereArea, !!street && !repeats(area, street));

    // Track entries.
    cruise = M.cruise;
    let near: Course | null = null, nd = Infinity;
    // Gameplay decides when the player has stopped in one of its entries.
    const gate = cruise?.entry && !cruise.active ? M.courseOf(cruise.entry.trackId) : undefined;
    if (!busy() && (p.mode === 'kart' || p.mode === 'foot' || K.stage)) for (const c of enterable()) {
      if (c.gate && cruise && !(p.mode === 'foot' && viaExplore)) continue;
      const d = Math.hypot(c.entry.x - p.x, c.entry.z - p.z);
      if (d < (c === zone ? c.radius + 4 : c.radius) && d < nd && (c.entry.y === undefined || Math.abs(c.entry.y - p.y) < 12)) { near = c; nd = d; }
    }
    // After returning from a race, wait until the player has left the zone once.
    if (armed && near?.info.id !== armed) armed = null;
    if (armed) near = null;
    if (gate && p.mode === 'kart' && !M.roamService?.ownsTrackEntries && !busy()) { zone = gate; stopped = 0; near = gate; }
    stopped = near && p.speed < 6 ? stopped + dt : 0;
    zone = near && (near === zone || stopped > 0.25 || p.mode === 'foot' || K.stage) ? near : null;
    if (!viaExplore && explores() && enterable().length) register();
    drawStatus(p, dodge()); drawPrompts(); if (vw <= 700) dodge();
  };

  const ev = ui.ctx.events as any;
  const subs = [
    ui.on('announce', (a) => { if (a?.title) announce(a.title, a.sub); }),
    ui.on('travel', () => { travelling = 8; }),
    ui.on('travelled', () => { travelling = 0; quiet = 0.5; area = ''; street = ''; holdArea = 0; slowT = 0; armed = null; const pp = M.player(); if (pp) rot = pp.heading;}),
    ui.on('device', () => { sig = ''; slowT = 0; }),
    ui.on('screen', () => { slowT = 0; }),
    ui.on('settings', () => { feedV = -1; slowT = 0; setTimeout(() => { measure(); drawT = 0; }, 50); }),
    ev.on('transit:location', () => { slowT = 0; }),
    ev.on('explore:mode', () => { slowT = 0; const pp = M.player(); if (pp) rot = pp.heading; }),
  ];
  M.listeners.add(() => { if (zone) zone = M.course(zone.info.id) ?? null; if (viaExplore) register(); });

  return {
    el,
    onRaceStart(r, rd) {
      race = r; active = rd.view.mode === 'freeroam' && (r.track.def.inCity ?? true) !== false;
      show(el, active); if (!active) return;
      area = street = candArea = candStreet = ''; holdArea = holdStreet = 0; slowT = drawT = 0; feedV = -1; sig = stSig = '?'; wpKey = ''; zone = null; airT = 0; quiet = 0.3; travelling = 0;
      ann.classList.remove('is-on'); annLeft = 0; syncPlate(); size = 0; measure();
      const p = M.player(); rot = p?.heading ?? 0;
      // Dropped inside a zone (back from a race): stay quiet until we leave.
      cruise = M.cruise; goT = 0; aimA = '';
      entrySeen = null; runSeen = '';
      offRace?.(); offRace = r.on((e: any) => {
        const ty: string = e.type;
        if (ty === 'errand:lost') ui.toast({ text: 'Rival claimed a zone', tone: 'bad', duration: 2 });
        if (ty.startsWith('errand:') || ty.startsWith('roam:')) { slowT = 0; if (ty === 'roam:waypoint' && e.arrived && !K.stage) { const w = e.waypoint; if (!M.markers().some((m) => m.ref && Math.hypot(m.x - w.x, m.z - w.z) < 20)) arrived = w.label ?? ''; } }
      });
      armed = p ? enterable().find((c) => !c.gate && Math.hypot(c.entry.x - p.x, c.entry.z - p.z) < c.radius + 8)?.info.id ?? null : null;
      register();
    },
    onRaceEnd() { active = false; race = null; cruise = undefined; offRace?.(); offRace = null; zone = null; pose = null; unregister(); giveBack(); show(el, false); },
    frame(f: FrameInfo) {
      if (!active || !race) return;
      travelling -= f.dt || 0;
      if (travelling > 7.6 || (ui.root.classList.contains('hud-hidden') && !K.stage)) return;
      const p = (pose = M.player()); if (!p) return;
      if (K.stage) { armed = null; quiet = 0; }
      const dt = Math.min(f.dt || 0, 0.1);
      // Refresh at once when an offer changes, so a key press hits what is shown.
      if (cruise && (cruise.entry !== entrySeen || (cruise.active?.id ?? cruise.offer ?? '') !== runSeen)) { entrySeen = cruise.entry; runSeen = cruise.active?.id ?? cruise.offer ?? ''; slowT = 0; feedV = -1; }
      else if (viaExplore && (explorePrompt()?.label ?? '') !== lastEp) drawPrompts();
      if (ui.feed.version !== feedV) { feedV = ui.feed.version; drawObj(ui.feed.objective ?? cruise?.objective?.() ?? null); drawPrompts(); drawT = 0; }
      else if (ui.feed.objective) drawObj(ui.feed.objective);
      slowT -= dt; if (slowT <= 0) { slow(p, 0.2); slowT = 0.2; }
      if (arrived !== null) { if (!zone && !cruise?.offer && !cruise?.entry) ui.toast({ text: 'You made it', sub: arrived || undefined, tone: 'good' }); arrived = null; }
      drawAim(p, dt);
      if (annLeft > 0) { annLeft -= dt; syncPlate(); if (annLeft <= 0) ann.classList.remove('is-on'); }
      drawWp(p);
      // The map follows the view when out of the kart.
      let target = p.heading;
      if (p.mode !== 'kart' || ui.ctx.game.traversal) { const e = ui.ctx.camera.matrixWorld.elements; if (Math.hypot(e[8], e[10]) > 0.2) target = headingOf(-e[8], -e[10]); }
      if (K.stage?.freeze) target = p.heading;
      rot += wrapAngle(target - rot) * (dt ? 1 - Math.exp(-dt * 8) : 1);
      const want = cruise?.active ? 200 : p.mode === 'foot' ? 110 : p.mode === 'aerial' ? 450 : 230 + clamp(p.speed / 35, 0, 1) * 160;
      if (K.stage?.mode === 'foot') radius = 120; else radius += (want - radius) * (dt ? 1 - Math.exp(-dt * 1.5) : 1);
      drawT -= dt;
      if (drawT <= 0 && ui.settings.value.showMinimap !== false) { drawMini(p); drawT = 1 / 40; }
    },
    onAction(e: NavEvent) {
      if (!active) return false;
      const a = e.action === 'confirm' ? 'interact' : e.action;
      const p = prompts.find((q) => (q.action === 'confirm' ? 'interact' : q.action ?? 'interact') === a);
      if (!p) return false;
      if (p.onTrigger) { if (p.id === 'map:race' || p.id === 'map:trial') ui.sfx('select'); p.onTrigger(); }
      if (!p.id.startsWith('map:')) ui.ctx.events.emit('ui:promptTriggered', { id: p.id });
      return true;
    },
    dispose() { unregister(); giveBack(); subs.forEach((f) => f()); },
  };
}
