/** In-race HUD. Timers run on game time so stepped captures match live play. */
import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import { Vector3 } from 'three';
import type { RaceSession } from '../../core/world-types';
import type { ControlHint } from '../../input/types';
import { guliSvg, iconSvg, itemSvg } from '../brand';
import { loadArt } from '../brand/vehicleArt';
import { attr, fmtDelta, fmtTime, frag, h, show, suffix, text, toggle } from '../core/dom';
import { gameplayOf, type RaceReader, type RaceView, type SlotView } from '../core/raceView';
import type { FeatureDef, Ui } from '../core/types';
import { createGlideMeter } from './glideMeter';
import './hud.css';
import { Minimap } from './minimap';
import { warmHud } from './warm';

type Tone = 'good' | 'bad' | 'info' | 'accent';
const CALLS: Record<string, [label: string, icon: string, tone: Tone, note?: string]> = {
  jump: ['Clean getaway!', 'bolt', 'accent', 'Jump Start'], jumpGood: ['Nice getaway', 'bolt', 'good', 'Jump Start'], stall: ['Too early. Engine flooded.', 'warn', 'bad'],
  choped: ['Sorry, choped!', 'shield', 'good'], blocked: ['Blocked!', 'shield', 'good'], hit: ['Direct hit!', 'target', 'accent'],
  trick: ['Trick!', 'up', 'accent'], draft: ['Slipstream!', 'wind', 'good'], shortcut: ['Shortcut!', 'route', 'good'],
  gate: ['Gate ahead', 'train', 'info'], gateRisk: ['Gate ahead. Push!', 'warn', 'bad'], cut: ['Doors closed', 'train', 'info'],
  recover: ['Skip’s got you.', 'boat', 'info'], missed: ['Missed checkpoint', 'warn', 'bad', 'Go back through it'],
};
const EFFECT_ITEM: Record<string, string> = { boost: 'kopi_boost', itemBoost: 'kopi_boost', invincible: 'showtime', guard: 'chope_lane', shield: 'chope_lane', pulling: 'tow_line' };
const THREAT_ITEM: Record<string, string> = { kart: 'showtime', invincibility: 'showtime', hunter: 'sky_toll', seeker: 'homing_kite', shot: 'takraw_ball', blast: 'ice_kacang', trap: 'durian_trap' };
/** [hint row, label, keyboard, gamepad] */
const KEYS = [['Accelerate', 'Accelerate', 'W', 'A'], ['Steer', 'Steer', 'A D', 'Left stick'], ['Brake / reverse', 'Brake', 'S', 'B'], ['Hop / drift / trick', 'Drift (hold)', 'Space', 'RB'], ['Use item', 'Use item', 'E', 'LB']];
const PAD: Record<string, Record<string, string>> = {
  playstation: { A: '✕', B: '○', X: '□', Y: '△', RB: 'R1', LB: 'L1', RT: 'R2', LT: 'L2' },
  swapped: { A: 'B', B: 'A', X: 'Y', Y: 'X', RB: 'R', LB: 'L', RT: 'ZR', LT: 'ZL' },
};

/** Staging hooks for review fixtures. */
export interface HudStage { pin?: boolean; ko?: 'pass' | 'cut' | 'watch'; call?: string; banner?: boolean; intro?: boolean; controls?: boolean; overtake?: boolean; coins?: number; split?: boolean; go?: boolean; speed?: boolean }
export interface HudApi { map: Minimap; stage(s: HudStage): void; cost: { ms: number; n: number } }

const ic = (n: string) => frag(iconSvg(n));
const RING = '<svg class="hd-ring" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28"/><circle class="hd-ring-v" cx="32" cy="32" r="28" pathLength="100" transform="rotate(-90 32 32)"/></svg>';
const UTURN = '<svg class="hd-uturn" viewBox="0 0 48 48" fill="currentColor"><path d="M42 46V20a15 15 0 0 0-30 0v8H3l13.5 16L30 28h-9v-8a6 6 0 0 1 12 0v26z"/></svg>';
const ease = (k: number) => 1 - (1 - k) * (1 - k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
const known = (d: unknown): d is number => typeof d === 'number' && Number.isFinite(d);
const segWord = (v: RaceView | null) => (v?.sprint ? 'Section' : 'Lap');

class Anim {
  private age = Infinity;
  constructor(readonly el: HTMLElement, private dur: number) {}
  go() { this.age = 0; }
  stop() { this.age = Infinity; this.el.style.transform = ''; }
  /** Progress 0..1 while running, -1 when idle. */
  step(dt: number, still: boolean) {
    if (this.age >= this.dur) return -1;
    this.age = still ? this.dur : this.age + dt;
    return Math.min(1, this.age / this.dur);
  }
}

export default { id: 'hud', order: 0, create(ui: Ui) {
  const cat = ui.catalog, P = ui.ctx.params;
  const svgCache = new Map<string, string>();
  const item = (id: string, n = 1) => { const k = `${id}:${n}`; let s = svgCache.get(k); if (!s) svgCache.set(k, (s = itemSvg(id, cat, n))); return s; };
  const pool = cat.rouletteItems.map((i) => i.id);

  // ---------- DOM
  const slot = (c: string) => {
    const face = h('div.hd-face'), badge = h('b.hd-count.sr-mono');
    return { el: h(`div.hd-slot.${c}`, null, face, badge), face, badge, key: '', id: '', n: 0, seed: 0, rolling: false, pop: new Anim(face, 0.22) };
  };
  const slots = [slot('hd-slot--main'), slot('hd-slot--spare')];
  const slide = new Anim(slots[0].face, 0.16);
  const effects = [0, 1].map(() => { const ring = frag(RING), face = h('div.hd-fx-face'); return { el: h('div.hd-fx', null, ring, face), arc: ring.lastElementChild as SVGElement, face, key: '', q: -1 }; });
  const items = h('div.hd-items', null, slots.map((s) => s.el));
  const tl = h('div.hd-tl', null, items, h('div.hd-fxs', null, effects.map((f) => f.el)));

  const lapLabel = h('span.hd-label'), lapNum = h('b.sr-display'), lapOf = h('span.hd-of.sr-display');
  const lap = h('div.hd-plate.hd-lap', null, lapLabel, h('div', null, lapNum, lapOf));
  const coinNum = h('b.hd-coin-n.sr-display'), coinOf = h('span.hd-of.sr-display'), coinGain = h('span.hd-coin-d.sr-mono');
  const coins = h('div.hd-coins', null, h('span.hd-guli', { html: guliSvg() }), h('div', null, coinNum, coinOf), h('span.hd-full', null, ic('bolt'), 'Max'), coinGain);
  const coinPop = new Anim(coinNum, 0.25);
  const assist = h('div.hd-chip', null, ic('assist'), 'Steering assist');
  const bl = h('div.hd-bl', null, assist, coins, lap);

  const timer = h('div.hd-plate.hd-timer.sr-mono');
  const pause = h('button.hd-pause', { type: 'button', 'aria-label': 'Pause', tabindex: '-1', html: iconSvg('pause'), onclick: () => { pause.blur(); ui.flow.pause(); }, onpointerdown: (e: Event) => e.stopPropagation() });
  const splits = h('div.hd-splits'), trRow = h('div.hd-tr-row', null, timer, pause);
  const tr = h('div.hd-tr', null, trRow, splits);

  const map = new Minimap();
  const posN = h('span.sr-display'), posS = h('span.hd-pos-s.sr-display'), posTier = h('span.hd-pos-tier');
  const dock = h('div.hd-dock');
  const pos = h('div.hd-pos', null, h('div.hd-pos-in', null, posN, posS), posTier, h('span.hd-pos-move', null, h('i.hd-tri')), dock), posPop = new Anim(pos.firstElementChild as HTMLElement, 0.22);
  const koText = h('b.hd-ko-t'), koSub = h('span.hd-ko-s'), koSeats = h('span.hd-ko-seats'), strip = h('div.hd-seats');
  const ko = h('div.hd-plate.hd-ko', null, h('div.hd-ko-row', null, ic('train'), koText), koSub, strip, koSeats);

  // Spectator bar after elimination.
  const wBtn = (cls: string, label: string, on: () => void, ...kids: Node[]) => {
    const b = h(`button.hd-wbtn.${cls}`, { type: 'button', 'aria-label': label, tabindex: '-1', onclick: () => { b.blur(); on(); }, onpointerdown: (e: Event) => e.stopPropagation() }, ...kids);
    return b;
  };
  const wPrevK = h('kbd.sr-key'), wNextK = h('kbd.sr-key'), wDoneK = h('kbd.sr-key'), wName = h('b.hd-watch-n'), wLab = h('span.hd-label', null, 'Watching');
  const watchBar = h('div.hd-watch', null,
    wBtn('hd-wprev', 'Previous racer', () => ui.flow.watch?.(-1), wPrevK, ic('left')),
    h('div.hd-watch-who', null, wLab, wName),
    wBtn('hd-wnext', 'Next racer', () => ui.flow.watch?.(1), ic('right'), wNextK),
    wBtn('hd-wdone', 'Results', () => ui.flow.showResults?.(), wDoneK, h('span', null, 'Results')));
  const fillWatch = () => { const pad = ui.input.device === 'gamepad'; text(wPrevK, '←'); text(wNextK, '→'); text(wDoneK, pad ? ui.input.playGlyph('interact') : 'Enter'); };
  fillWatch();
  const dVal = h('b.sr-mono'), dLab = h('span.hd-label');
  const delta = h('div.hd-plate.hd-delta', null, dLab, h('div', null, h('i.hd-tri'), dVal));
  const pacer = h('div.hd-chip.hd-pacer', null, h('i.hd-spin'), 'Preparing the pacer…');
  const spN = h('b.sr-mono'), spBar = h('i');
  const speed = h('div.hd-plate.hd-speed', null, h('div', null, spN, h('span.hd-label', null, 'km/h')), h('span.hd-speed-bar', null, spBar));
  const glide = createGlideMeter(P.raw);
  const br = h('div.hd-br', null, map.el, pacer, ko, speed, glide?.el, pos, delta);

  const lamps = [0, 1, 2].map(() => h('i.hd-lamp', null, h('b')));
  const countN = h('div.hd-count-n.sr-display'), gantry = h('div.hd-gantry', null, h('div.hd-lamps', null, lamps), countN), countPop = new Anim(countN, 0.4);
  const banT = h('div.hd-ban-t.sr-display'), banS = h('div.hd-ban-s.sr-mono'), banner = h('div.hd-banner', null, banT, banS);
  const wrongDir = h('span.hd-wrong-d'), wrong = h('div.hd-wrong', null, frag(UTURN), h('div', null, h('div.hd-wrong-t.sr-display', null, 'Wrong way'), wrongDir));
  const calls = h('div.hd-calls'), top = h('div.hd-top', null, gantry, banner, wrong, calls);

  const threats = [0, 1].map(() => {
    const face = h('div.hd-th-face'), arrow = h('i.hd-th-arrow'), pulse = h('i.hd-th-pulse'), dist = h('span.hd-th-d.sr-mono');
    return { el: h('div.hd-threat', null, pulse, arrow, h('div.hd-th-body', null, face), dist), face, arrow, pulse, dist, key: '', phase: 0, d: -1, rot: 999 };
  });

  const finT = h('div.hd-fin-t.sr-display'), finN = h('span.sr-display'), finS = h('span.hd-fin-s.sr-display'), finL = h('div.hd-fin-l'), finTime = h('div.hd-fin-time.sr-mono');
  const finIn = h('div.hd-fin-in', null, finT, h('div.hd-fin-p', null, finN, finS), finTime, finL);
  const finish = h('div.hd-finish', null, finIn);
  const iK = h('div.hd-intro-k'), iT = h('div.hd-intro-t.sr-display'), iA = h('div.hd-intro-a');
  const intro = h('div.hd-intro', null, iK, iT, iA);
  const ctrl = h('div.hd-plate.hd-ctrl');

  const body = h('div.hd-body', null, tl, bl, tr, br, watchBar, h('div.hd-threats', null, threats.map((t) => t.el)));
  const tags = [0, 1, 2].map(() => { const n = h('span'), tag = h('div.hd-tag', null, h('div.hd-tag-in', null, ic('up'), n)); body.prepend(tag); return { el: tag, n, kart: -1, life: 0, docked: false }; });
  const el = h('div.hd', { style: 'display:none' }, body, top, intro, ctrl, finish);

  // ---------- state
  let stage: HudStage = {};
  let race: RaceSession | null = null, roam = false, trial = false, now = 0, fresh = true, hasItems = false, focus = -1, still = false, manual = false;
  let lapDelta: number | null = null, lapBest = false, lapBannerUp = false, lastRecover = -9, slotMoved = false;
  let shownPlace = 0, pendPlace = 0, pendT = 0, posFlash = 0;
  let lastLap = 0, lapKey = '', lastCoins = 0, coinT = 0, coinSum = 0, banAge = 0, banDur = 0, countShown = -2, sawCount = false, goT = 0, finAge = -1, introAge = -1;
  let ctrlAge = 0, ctrlOn = false, W = innerWidth, H = innerHeight;
  let koCut = -1, koKey = '', stripKey = '', koPass = -9, koPlace = -1, koSeatN = -2, koGate = -2, dQ = Infinity, kmh = -1;
  const queue: { el: HTMLElement; t: number; dur: number; key: string; prio: number }[] = [];
  const V = new Vector3();

  const api: HudApi = { map, cost: { ms: 0, n: 0 }, stage(s) { reset(); stage = { pin: true, ...s }; if (stage.controls) fillCtrl(); } };
  ui.provide('raceHud', api);

  function clearCalls() { for (const q of queue) q.el.remove(); queue.length = 0; }
  function callout(key: string, prio = 1, dur = 1.7, note?: string) {
    const c = CALLS[key]; if (!c || finAge >= 0 || queue.some((q) => q.key === key)) return;
    if (queue.length >= 2) { const low = queue.reduce((a, b) => (b.prio < a.prio ? b : a)); if (low.prio > prio) return; low.el.remove(); queue.splice(queue.indexOf(low), 1); }
    const sub = note ?? c[3];
    const e = h(`div.hd-call.hd-call--${c[2]}`, null, ic(c[1]), h('b', null, c[0]), sub && h('span', null, sub));
    calls.appendChild(e); queue.push({ el: e, t: 0, dur, key, prio });
  }
  function showBanner(t: string, s: string, kind: string, dur: number) {
    lapBannerUp = false; text(banT, t); text(banS, s); attr(banner, 'data-k', kind); banAge = 0; banDur = dur; show(banner, true);
  }
  const hideBanner = () => { banDur = 0; lapBannerUp = false; show(banner, false); };
  const flashSplit = (d: number, n: number) => showBanner(fmtDelta(d), `Split ${n}`, d < 0 ? 'gain' : 'loss', 1.6);
  function addSplit(label: string, time: number, d: number | null, best = false) {
    splits.prepend(h('div.hd-split', null, h('span', null, best && ic('bolt'), label), h('span.sr-mono', null, fmtTime(time)), known(d) && h(`b.sr-mono.${d < 0 ? 'sr-gain' : 'sr-loss'}`, null, h('i.hd-tri'), fmtDelta(d))));
    while (splits.childElementCount > 3) splits.lastElementChild!.remove();
  }
  const bannerSub = (t: number) => fmtTime(t) + (lapDelta !== null ? '   ' + fmtDelta(lapDelta) : lapBest ? '   Best yet' : '');
  const clearLapDelta = () => { lapDelta = null; lapBest = false; };

  function onEvent(e: any) {
    if (!race) return;
    const me = race.focus, v = ui.view;
    if (e.kart !== undefined && e.kart !== me) return;
    switch (e.type) {
      case 'rocketStart': callout(e.quality === 'burnout' ? 'stall' : e.quality === 'perfect' ? 'jump' : 'jumpGood', 3, 2.2); break;
      case 'trick': callout('trick', 1, 1.2); break;
      case 'shortcut': {
        const c = race.track.def.shortcuts?.find((s) => s.id === e.shortcut);
        if (c && (!c.kind || c.kind === 'shortcut' || c.kind === 'hidden')) callout('shortcut', 1);
        break;
      }
      case 'boost': if (e.source === 'slipstream') callout('draft', 1, 1.4); break;
      case 'fall': case 'stuck': case 'respawn': if (now - lastRecover > 4) { lastRecover = now; callout('recover', 2, 2.2); } break;
      case 'hit': if (!hasItems && e.blocked) callout('blocked', 2); break;
      case 'item:event':
        if (e.racer === me) {
          if (e.kind === 'blocked' && e.by !== 'protected' && e.by !== 'showtime') callout(String(e.by ?? '').includes('chope') ? 'choped' : 'blocked', 3);
          else if (e.kind === 'slotMoved') slotMoved = true;
        } else if (e.kind === 'hit' && e.target === me && e.tier !== 'nudge') callout('hit', 1, 1.5, v?.karts[e.racer]?.name);
        break;
      case 'race:event': if (e.kind === 'missedCheckpoint') callout('missed', 3, 2.6); break;
      case 'knockout:pass': {
        const K = race.sim.services?.knockout;
        passBanner(e.gate + 1, K?.legs ?? v?.knockout?.legs ?? 4, e.arrival, K?.gates?.[e.gate + 1]?.seats);
        break;
      }
      case 'knockout:cut': {
        const out: number[] = e.out ?? [];
        if (!v || !out.length) break;
        const names = out.map((i) => v.karts[i]?.name).filter(Boolean);
        if (out.includes(me)) { if (watching()) callout('cut', 3, 2.4, `${v.karts[me].name} is out`); break; }
        cutBanner(out.length, e.cutoff, names, (race.sim.services?.knockout?.legs ?? 0) === e.gate + 2);
        break;
      }
      case 'knockout:warn': {
        const st = race.sim.services?.knockout?.racers?.[me]?.status;
        if (!watching()) callout(st === 'risk' ? 'gateRisk' : 'gate', 2, 2.2, `Top ${e.cutoff} · ${e.seatsLeft} ${e.seatsLeft === 1 ? 'seat' : 'seats'}`);
        break;
      }
      case 'clock:split': if (known(e.delta) && !(lapBannerUp && banAge < 1.5)) flashSplit(e.delta, e.index + 1); break;
      case 'clock:lap': {
        // The engine stamps its own clock over `time`, so take the lap from the racer.
        const t = (gameplayOf(race.sim)?.racers[me]?.lapTimes ?? race.sim.karts[me].progress.lapTimes)[e.lap];
        if (!known(t)) break;
        lapDelta = known(e.delta) ? e.delta : null;
        lapBest = !!e.best && (e.lap > 0 || lapDelta !== null);
        addSplit(`${segWord(v)} ${e.lap + 1}`, t, lapDelta, lapBest);
        if (lapBannerUp && banAge < 0.3) { text(banS, bannerSub(t)); clearLapDelta(); }
        break;
      }
    }
  }

  function fillCtrl() {
    const pad = ui.input.device === 'gamepad', swap = PAD[ui.input.padStyle] ?? {};
    const hints: readonly ControlHint[] = ui.svc('kartInput')?.hints ?? [];
    ctrl.replaceChildren(...KEYS.filter((k) => k[0] !== 'Use item' || ui.view?.itemsOn).map(([row, label, key, btn]) => {
      const hint = hints.find((x) => x.action === row), opts = ((pad ? hint?.gamepad : hint?.keyboard) ?? (pad ? btn : key)).split(' / ');
      const raw = !pad && opts.includes(key) ? key : opts[0];
      return h('span', null, h('kbd.sr-key', null, pad ? swap[raw] ?? raw.replace('Left stick', 'L stick') : raw), label);
    }));
  }
  const watching = () => (ui.flow.watching ?? -1) >= 0 || stage.ko === 'watch';
  const onKey = (e: KeyboardEvent) => {
    if ((ui.flow.watching ?? -1) < 0 || ui.top || e.repeat) return;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') ui.flow.watch?.(-1);
    else if (e.code === 'ArrowRight' || e.code === 'KeyD') ui.flow.watch?.(1);
  };
  addEventListener('keydown', onKey);
  const offDev = ui.on('device', () => { fillWatch(); if (ctrlOn || stage.controls) fillCtrl(); });
  const onSize = () => { W = innerWidth; H = innerHeight; };
  addEventListener('resize', onSize);

  function reset() {
    now = 0; fresh = true; shownPlace = pendPlace = pendT = posFlash = 0; lastLap = lastCoins = coinT = coinSum = 0; lapKey = '';
    countShown = -2; sawCount = false; goT = 0; finAge = introAge = -1; lastRecover = -9; slotMoved = ctrlOn = false; stage = {};
    koSeatN = koGate = -2; koCut = koPlace = kmh = -1; koKey = stripKey = ''; koPass = -9; dQ = Infinity;
    glide?.reset(); clearLapDelta(); clearCalls(); hideBanner(); splits.replaceChildren();
    attr(pos, 'data-ko', ''); attr(pos, 'data-d', ''); toggle(el, 'is-done', false); toggle(coins, 'is-hit', false);
    for (const x of [watchBar, gantry, wrong, finish, intro, ctrl, coinGain]) show(x, false);
    for (const s of slots) { s.key = s.id = ''; s.n = 0; s.face.innerHTML = ''; s.rolling = false; }
    for (const a of [slots[0].pop, slots[1].pop, slide, coinPop, posPop, countPop]) a.stop();
    for (const f of effects) { f.key = ''; f.q = -1; show(f.el, false); }
    for (const t of tags) { t.life = 0; show(t.el, false); }
    for (const t of threats) { t.key = ''; show(t.el, false); }
  }

  function start(r: RaceSession, reader: RaceReader) {
    reset(); race = r; focus = r.focus;
    const v = reader.view; roam = v.mode === 'freeroam'; trial = v.mode === 'timetrial';
    hasItems = !!r.sim.services?.items;
    el.dataset.mode = v.mode; toggle(el, 'is-roam', roam); onSize();
    (roam ? el : trRow).appendChild(pause);
    show(body, !roam); show(top, !roam); show(el, true);
    if (roam) return;
    map.build(r, el); r.on(onEvent);
    if (P.hud && !P.manual) void ui.ctx.track?.(warmHud(el, async () => { await loadArt(ui); return { icons: pool.map((id) => itemSvg(id, cat, 1)), ring: RING, callIcon: iconSvg('up') }; }));
    const def = r.track.def, t = cat.track(def.id), series = ui.flow.series;
    text(iK, `${series ? `${series.cup.name} · Race ${series.round + 1}/${series.rounds}` : cat.mode(v.mode).name} · ${cat.speedClass(r.config.speedClass ?? 'standard').name}`);
    text(iT, t?.name ?? def.name); text(iA, [t?.area || def.params?.area, t?.tagline || def.params?.tagline].filter(Boolean).join(' — '));
    if (v.phase !== 'countdown' && v.phase !== 'intro') return;
    introAge = 0;
    if (P.autoplay || P.manual || r.config.options?.autoplay || v.kart.kind !== 'player' || ui.input.device === 'touch') return;
    const seen = ui.records.flag('hud.controls', 0);
    if (seen < 3) { ctrlOn = true; ctrlAge = 0; ctrl.style.opacity = ''; ui.records.setFlag('hud.controls', seen + 1); fillCtrl(); }
  }

  // ---------- per frame
  function popStep(a: Anim, dt: number, amt: number) {
    const k = a.step(dt, still);
    if (k >= 0) a.el.style.transform = k >= 1 ? '' : `scale(${(1 + amt * (1 - ease(k))).toFixed(3)})`;
  }
  function fade(e: HTMLElement, t: number, dur: number, rise: boolean, dt: number) {
    const s = e.style;
    if (still) { if (s.opacity) s.opacity = s.transform = ''; return; }
    const leaving = t > dur - 0.3;
    if (!leaving && t - dt > 0.2) return;
    const o = ease(clamp01(leaving ? (dur - t) / 0.3 : t / 0.2));
    s.opacity = o.toFixed(2);
    s.transform = rise ? `translateY(${((1 - o) * 12).toFixed(1)}px)` : `scale(${(leaving ? 1 : 1.35 - 0.35 * o).toFixed(3)})`;
  }

  function update(dt: number, v: RaceView) {
    const r = race!, S = ui.settings.value;
    if (r.focus !== focus) { focus = r.focus; fresh = true; koKey = ''; glide?.reset(); }
    now += dt;
    const waiting = v.phase === 'countdown' || v.phase === 'intro';

    // countdown
    let c = -1;
    if (waiting) { sawCount = true; if (v.phase === 'countdown' && v.countdown <= 3 && v.countdown > 0) c = Math.ceil(v.countdown - 1e-6); }
    else if (sawCount) { sawCount = false; goT = 1.1; }
    if (goT > 0) { goT -= dt; if (goT > 0) c = 0; }
    if (stage.go) c = 0;
    if (c !== countShown) {
      countShown = c; show(gantry, c >= 0); gantry.style.opacity = '';
      if (c >= 0) {
        text(countN, c ? c : 'GO!'); toggle(gantry, 'is-go', c === 0);
        lamps.forEach((l, i) => toggle(l, 'is-on', c === 0 || i < 4 - c));
        countPop.go();
      }
    }
    if (c === 0 && !still && goT < 0.25) gantry.style.opacity = (goT / 0.25).toFixed(2);
    popStep(countPop, dt, 0.6);

    // intro and controls
    const introOn = !!stage.intro || (introAge >= 0 && waiting && (v.phase === 'intro' || v.countdown > 1));
    show(intro, introOn);
    if (introOn) {
      introAge += dt;
      const k = still ? 1 : ease(clamp01(v.phase === 'countdown' ? Math.min(introAge / 0.25, (v.countdown - 1) / 0.5) : introAge / 0.3));
      intro.style.opacity = k.toFixed(2); intro.style.transform = k < 1 ? `translateX(${((1 - k) * -60).toFixed(1)}px)` : '';
    }
    if (ctrlOn && !waiting && (ctrlAge += dt) > 8) ctrlOn = false;
    show(ctrl, ctrlOn || !!stage.controls);
    if (ctrlOn && !still && ctrlAge > 7.5) ctrl.style.opacity = clamp01((8 - ctrlAge) / 0.5).toFixed(2);

    // finish
    const spect = watching();
    show(watchBar, spect);
    if (spect) { text(wName, v.me.name); if (fresh) watchBar.style.setProperty('--c', v.me.color); }
    if ((v.finished || v.me.out) && !spect) {
      if (finAge < 0) showFinish(v, r);
      if (finAge < 0.5) {
        finAge = still ? 1 : finAge + dt; const k = Math.min(1, finAge / 0.5);
        finIn.style.opacity = k.toFixed(2); finIn.style.transform = `scale(${(1.5 - 0.5 * ease(k)).toFixed(3)})`;
      }
      show(ctrl, false);
      return;
    }
    if (finAge >= 0) { finAge = -1; toggle(el, 'is-done', false); show(finish, false); }

    // items
    show(items, v.itemsOn); show(slots[1].el, !trial);
    updateSlot(0, v.slots[0], v); updateSlot(1, v.slots[1], v);
    const sk = slide.step(dt, still);
    if (sk >= 0) { const o = 1 - ease(sk); slide.el.style.transform = sk >= 1 ? '' : `translate(calc(var(--u) * ${(o * 116).toFixed(1)}), calc(var(--u) * ${(o * -16).toFixed(1)})) scale(${(1 - 0.38 * o).toFixed(3)})`; }
    popStep(slots[0].pop, dt, 0.3); popStep(slots[1].pop, dt, 0.3);
    let used = 0;
    for (const e of v.effects) {
      if (used > 1) break;
      if (!EFFECT_ITEM[e.kind] || e.total > 60) continue;
      const id = e.item && cat.hasItem(e.item) ? e.item : EFFECT_ITEM[e.kind], f = effects[used++];
      if (f.key !== id) { f.key = id; f.face.innerHTML = item(id); f.el.style.setProperty('--c', e.kind === 'invincible' ? 'var(--sr-beacon)' : cat.item(id).color); show(f.el, true); }
      const q = Math.round(100 * clamp01(e.time / e.total));
      if (q !== f.q) { f.q = q; f.arc.style.strokeDasharray = `${q} 100`; }
      toggle(f.el, 'is-ending', e.time < 1.2 && e.kind !== 'boost' && e.kind !== 'itemBoost');
    }
    for (; used < 2; used++) if (effects[used].key) { effects[used].key = ''; show(effects[used].el, false); }

    // lap
    const K = v.knockout, n = K ? K.leg : v.lap, of = K ? K.legs : v.laps, last = K ? n === of : v.finalLap;
    const label = K ? 'Leg' : last ? (v.sprint ? 'Final stretch' : 'Final lap') : segWord(v);
    const key = `${label}${n}/${of}`;
    if (key !== lapKey) { lapKey = key; text(lapLabel, label); text(lapNum, n); text(lapOf, `/${of}`); toggle(lap, 'is-final', last); }
    const seg = K ? K.leg : v.lap;
    if (seg !== lastLap) {
      if (!fresh && seg > lastLap) { if (!K) lapBanner(v); else if (!r.sim.services?.knockout) passBanner(seg - 1, of, v.place, K.cutoff > 1 ? K.cutoff : undefined); }
      lastLap = seg;
    }

    // guli
    show(coins, !trial);
    if (!trial && (v.coins !== lastCoins || fresh)) {
      const d = fresh ? stage.coins ?? 0 : v.coins - lastCoins;
      text(coinNum, v.coins); text(coinOf, `/${v.coinCap}`); toggle(coins, 'is-full', v.coins >= v.coinCap);
      if (d) {
        coinSum = coinT > 0 && Math.sign(coinSum) === Math.sign(d) ? coinSum + d : d;
        coinT = stage.pin ? Infinity : d < 0 ? 1.8 : 0.9; coinPop.go();
        text(coinGain, (coinSum > 0 ? '+' : '−') + Math.abs(coinSum)); toggle(coins, 'is-hit', coinSum < 0); show(coinGain, true);
      }
      lastCoins = v.coins;
    }
    if (coinT > 0) { coinT -= dt; if (coinT <= 0) { show(coinGain, false); toggle(coins, 'is-hit', false); } }
    popStep(coinPop, dt, 0.35);
    show(assist, v.assist && !spect);

    const timed = S.showTimer || trial;
    show(timer, timed); if (timed) text(timer, fmtTime(v.clock));

    // position
    const many = v.total > 1 && !trial;
    show(pos, many);
    if (many) {
      if (fresh) setPlace(v.place);
      else if (v.place !== shownPlace) {
        if (v.place !== pendPlace) { pendPlace = v.place; pendT = 0; }
        pendT += dt;
        const closing = (1 - v.progress) * r.track.length * Math.max(1, r.sim.status.laps) < v.topSpeed * 3;
        if (pendT >= 0.25 || closing || manual) {
          if (v.clock > 4) bump(shownPlace, v.place, v);
          markMove(v.place < shownPlace, 1); setPlace(v.place); posPop.go();
        }
      } else pendT = 0;
      if (posFlash > 0) { posFlash -= dt; if (posFlash <= 0) attr(pos, 'data-d', ''); }
      popStep(posPop, dt, 0.28);
    }

    // knockout
    show(ko, !!K);
    if (K) {
      const final = K.final ?? K.cutoff <= 1, gap = K.cutoff - v.place;
      const s = K.status && K.status !== 'out' ? K.status : gap > 1 || (final && gap === 0) ? 'safe' : gap >= 0 ? 'edge' : 'risk';
      const m = !final && known(K.margin) && Math.abs(K.margin) < 30 && !waiting ? Math.round(Math.abs(K.margin) * 10) / 10 : -1;
      const ck = `${K.cutoff}|${v.place}|${s}|${m}|${K.alive}|${v.finished}`;
      if (ck !== koKey) {
        koKey = ck; koCut = K.cutoff; koPlace = v.place;
        const cush = m >= 0 ? ` · ${m.toFixed(1)}s ${K.margin! < 0 ? 'behind' : 'clear'}` : '';
        text(koText, final ? (K.alive ? `Final · ${K.alive} left` : 'Win to board') : `Survive: top ${K.cutoff}`);
        text(koSub, v.finished ? '✓ Finished' : s === 'safe' ? (final ? '✓ Leading' : `✓ Safe${cush || (gap > 0 ? ` by ${gap}` : '')}`) : s === 'edge' ? `! On the edge${cush}` : gap < 0 ? `✕ ${-gap} ${gap === -1 ? 'place' : 'places'} to gain` : '✕ At risk');
        attr(ko, 'data-s', s); attr(pos, 'data-ko', s);
      }
      const seats = K.seatsLeft ?? -1, secs = K.timeToGate !== undefined && K.timeToGate < 10 ? Math.max(0, Math.ceil(K.timeToGate)) : -1;
      if (seats !== koSeatN || secs !== koGate || fresh) {
        koSeatN = seats; koGate = secs; show(koSeats, seats >= 0 || secs >= 0);
        text(koSeats, [seats >= 0 ? `${seats} ${seats === 1 ? 'seat' : 'seats'} left` : '', secs >= 0 ? `${final ? 'Finish' : 'Gate'} in ${secs}s` : ''].filter(Boolean).join(' · '));
      }
      const thru = K.through ?? [], taken = seats >= 0 ? K.cutoff - seats : thru.length;
      const sk = final || K.cutoff > 12 ? '' : `${K.leg}|${K.cutoff}|${taken}|${thru.join()}|${v.place}`;
      if (sk !== stripKey || fresh) {
        stripKey = sk; show(strip, !!sk);
        if (sk) {
          while (strip.childElementCount > K.cutoff) strip.lastElementChild!.remove();
          while (strip.childElementCount < K.cutoff) strip.appendChild(h('i'));
          for (let i = 0; i < K.cutoff; i++) {
            const c = strip.children[i] as HTMLElement, who = v.karts[thru[i]];
            attr(c, 'data-f', i < taken ? (thru[i] === v.me.index ? 'me' : 'on') : i === v.place - 1 ? 'aim' : '');
            c.style.setProperty('--c', who?.color ?? 'var(--sr-mist)');
          }
        }
      }
    } else if (koCut !== -1 || koPlace !== -1) { koCut = koPlace = -1; koKey = ''; attr(pos, 'data-ko', ''); }

    // clock run
    const run = trial ? r.sim.services?.clockRun : null;
    show(delta, v.delta !== null && !waiting);
    if (v.delta !== null) {
      const q = Math.round(v.delta * 100);
      if (q !== dQ) { dQ = q; text(dVal, fmtDelta(q / 100)); attr(delta, 'data-d', q < 0 ? 'up' : q > 0 ? 'down' : 'even'); toggle(delta, 'is-long', Math.abs(q) >= 1000); }
      text(dLab, run?.source === 'pacer' ? 'vs pacer' : run?.source === 'mine' ? 'vs your best' : 'vs Echo');
    }
    show(pacer, run?.pacerState === 'building' && v.delta === null);

    const sp = S.showSpeed || !!stage.speed;
    show(speed, sp);
    if (sp) {
      const m = Math.abs(v.speed), k = Math.round(m * 3.6);
      if (k !== kmh) { kmh = k; text(spN, k); spBar.style.transform = `scaleX(${Math.min(1, m / (v.topSpeed * 1.4)).toFixed(2)})`; }
      toggle(speed, 'is-boost', v.boosting);
    }
    glide?.update(r.sim, r.focus, dt, !!ui.hudRoot?.classList.contains('fh-on'), !!S.reducedMotion || !!stage.pin);
    show(map.el, S.showMinimap);
    if (S.showMinimap) map.draw(r, v, dt, fresh || manual);
    if (fresh && stage.pin) applyStage(v);
    fresh = false;
    tickTags(dt, v);
    tickTop(dt, v, !waiting);
  }

  function updateSlot(i: number, sv: SlotView | null, v: RaceView) {
    const s = slots[i];
    if (sv?.rolling) {
      if (!s.rolling) {
        s.seed = i * 3 + Math.floor(now); toggle(s.el, 'is-rolling', true); toggle(s.el, 'has', true); toggle(s.el, 'multi', false); s.rolling = true; s.id = ''; s.key = '';
        if (i === 0 && slotMoved) { slide.go(); slotMoved = false; }
      }
      const step = Math.floor(16 * ease(sv.roll)), key = 'r' + step;
      if (key !== s.key && pool.length) { s.key = key; s.face.innerHTML = item(pool[(step + s.seed) % pool.length]); }
      return;
    }
    const id = sv?.id ?? '', n = sv?.count ?? 0;
    if (id === s.id && n === s.n && !s.rolling && !fresh) return;
    const charges = id ? cat.item(id).charges : 0, shown = charges > 1 ? n : 1, key = id ? `${id}:${shown}` : '';
    if (key !== s.key) { s.key = key; s.face.innerHTML = id ? item(id, shown) : ''; }
    toggle(s.el, 'is-rolling', false); toggle(s.el, 'has', !!id); toggle(s.el, 'multi', !!id && (charges > 1 || n > 1)); if (id) text(s.badge, n);
    if (id && !fresh && (id !== s.id || s.rolling)) {
      if (i === 0 && (slotMoved || (!s.rolling && id === slots[1].id && !v.slots[1]))) { s.pop.stop(); slide.go(); } else s.pop.go();
    }
    if (i === 0) slotMoved = false;
    s.id = id; s.n = n; s.rolling = false;
  }

  function showFinish(v: RaceView, r: RaceSession) {
    finAge = 0; goT = 0; countShown = -1; toggle(el, 'is-done', true); show(finish, true); show(gantry, false); hideBanner(); clearCalls();
    const pl = v.place, solo = v.total <= 1, bare = solo || v.me.out, time = fmtTime(v.me.time ?? v.clock);
    const run = r.sim.services?.clockRun, res = run?.result, gap: number | null = known(res?.delta) ? res.delta : v.delta;
    attr(finish, 'data-p', v.me.out ? 'out' : solo ? 'solo' : String(Math.min(pl, 4)));
    text(finT, v.me.out ? 'Left behind' : 'Finish!');
    text(finN, bare ? time : pl); text(finS, bare ? '' : suffix(pl)); text(finTime, bare ? '' : time);
    if (v.me.out && v.knockout?.status) { text(finN, `Leg ${v.knockout.leg}/${v.knockout.legs}`); }
    text(finL, v.me.out ? 'The last train has gone'
      : solo ? (res?.outcome?.firstPacerWin ? 'Pacer beaten!' : res?.outcome?.personalBest ? 'Personal best!' : gap !== null ? `${fmtDelta(gap)} against the ${run?.source === 'pacer' ? 'pacer' : 'Echo'}` : 'Run complete')
      : pl === 1 ? 'Shiok! First across the line.' : pl <= 3 ? 'You’re on the podium' : pl <= Math.ceil(v.total * 0.6) ? 'Solid drive. The podium’s close.' : 'Long day at the office. Go again?');
  }

  function setPlace(p: number) { shownPlace = pendPlace = p; pendT = 0; text(posN, p); text(posS, suffix(p)); attr(pos, 'data-p', String(Math.min(p, 4))); text(posTier, p === 1 ? 'Leader' : p <= 3 ? 'Podium' : ''); }
  function markMove(up: boolean, t: number) { posFlash = t; attr(pos, 'data-d', up ? 'up' : 'down'); }

  function passBanner(leg: number, legs: number, arrival: number, next?: number) {
    const fin = leg + 1 >= legs;
    koPass = now;
    showBanner(fin ? 'Final leg!' : `Leg ${leg} cleared`, `${arrival}${suffix(arrival)} through · ${fin ? 'Race for the win' : next ? `Next: top ${next}` : `Leg ${leg + 1}/${legs}`}`, fin ? 'final' : 'pass', 2.6);
  }
  function cutBanner(n: number, left: number, names: string[], fin: boolean) {
    const list = names.length > 3 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
    // Keep the player's own pass on screen and add the cut beneath it.
    if (banDur > 0 && now - koPass < 2) { callout('cut', 3, 2.6, list || `${n} out`); return; }
    showBanner(`${n} out`, `${list ? list + ' · ' : ''}${left} ${fin ? 'in the final' : 'left'}`, 'cut', 2.4);
  }

  function lapBanner(v: RaceView) {
    const t = v.me.lapTimes[v.lap - 2];
    if (trial && t && !race!.sim.services?.clockRun) addSplit(`${segWord(v)} ${v.lap - 1}`, t, null);
    showBanner(v.finalLap ? (v.sprint ? 'Final stretch!' : 'Final lap!') : `${segWord(v)} ${v.lap}/${v.laps}`, t ? bannerSub(t) : '', v.finalLap ? 'final' : 'lap', v.finalLap ? 3 : 2.2);
    lapBannerUp = true; clearLapDelta();
  }

  function onScreen(idx: number, v: RaceView, margin = 0.85) {
    const p = race!.pose(idx)?.pos ?? v.karts[idx].state.pos;
    V.set(p.x, p.y + 2.2, p.z).project(ui.ctx.camera);
    return V.z < 1 && V.z > -1 && Math.abs(V.x) < margin && Math.abs(V.y) < 0.8;
  }

  function applyStage(v: RaceView) {
    const rivals = v.order.filter((k) => k !== v.me);
    if (stage.call) for (const c of stage.call.split(',')) callout(c, 3, Infinity, c === 'hit' ? rivals[0]?.name : undefined);
    if (stage.banner) lapBanner(v);
    if (stage.ko === 'pass') passBanner(1, 4, 4, 6);
    if (stage.ko === 'cut') cutBanner(3, 6, rivals.slice(-3).map((k) => k.name), false);
    if (stage.split) { addSplit('Lap 1', 69.412, 0.31); flashSplit(-0.71, 8); }
    if (banDur) banDur = Infinity;
    if (stage.overtake && rivals.length) {
      markMove(true, Infinity);
      const near = rivals.filter((k) => onScreen(k.index, v, 0.6)).pop();
      bump(v.place + 1, v.place, v, (near ?? rivals[0]).index, !!near);
      for (const t of tags) if (t.life > 0) t.life = Infinity;
    }
  }

  /** Tag the rival in a place change: over the kart when visible, beside the numeral otherwise. */
  function bump(prev: number, cur: number, v: RaceView, other?: number, world?: boolean) {
    const gained = cur < prev;
    const idx = other ?? v.order[gained ? cur : prev - 1]?.index;
    if (idx === undefined || idx === v.me.index || !v.karts[idx]) return;
    const free = world ?? onScreen(idx, v);
    const t = tags.find((x) => x.life > 0 && (x.kart === idx || (!free && x.docked))) ?? tags.reduce((a, b) => (b.life < a.life ? b : a));
    t.kart = idx; t.life = 1.8; t.docked = !free;
    (free ? body : dock).prepend(t.el); t.el.style.transform = t.el.style.opacity = '';
    text(t.n, v.karts[idx].name); toggle(t.el, 'is-down', !gained); t.el.style.setProperty('--c', v.karts[idx].color);
  }

  function tickTags(dt: number, v: RaceView) {
    for (const t of tags) {
      if (t.life <= 0) continue;
      t.life -= dt;
      const vis = t.life > 0 && (t.docked || onScreen(t.kart, v));
      show(t.el, vis); if (!vis) continue;
      if (!t.docked) t.el.style.transform = `translate3d(${((V.x * 0.5 + 0.5) * W).toFixed(1)}px,${((-V.y * 0.5 + 0.5) * H).toFixed(1)}px,0)`;
      if (t.life < 0.4) t.el.style.opacity = (t.life / 0.4).toFixed(2);
    }
  }

  function tickTop(dt: number, v: RaceView, live: boolean) {
    if (banDur > 0) {
      banAge += dt;
      if (banAge > banDur) hideBanner(); else fade(banner, banAge, banDur, false, dt);
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i]; q.t += dt;
      if (q.t > q.dur) { q.el.remove(); queue.splice(i, 1); } else fade(q.el, q.t, q.dur, true, dt);
    }
    const w = live && v.wrongWay && countShown < 0 && !watching();
    show(wrong, w);
    if (w) { const left = v.wrongWayTurn >= 0; toggle(wrong, 'is-right', !left); text(wrongDir, left ? 'Turn around to the left' : 'Turn around to the right'); }

    // Threats flank the player's kart on the side they come from.
    const tall = W < H * 0.8;
    let first = 0;
    for (let i = 0; i < 2; i++) {
      const t = threats[i], th = live ? v.threats[i] : undefined;
      if (!th || (th.eta > 2.5 && th.rank > 1)) { if (t.key) { t.key = ''; show(t.el, false); } continue; }
      const key = th.item || th.kind || '?';
      if (key !== t.key) { t.key = key; show(t.el, true); t.face.innerHTML = item(cat.hasItem(th.item) ? th.item : THREAT_ITEM[th.kind] ?? th.kind); attr(t.el, 'data-r', String(Math.min(2, th.rank))); }
      const sx = -Math.sin(th.bearing), sy = -Math.cos(th.bearing), ax = Math.abs(sx), lift = clamp01((1 - sy) / 1.6);
      const side = first ? -first : ax < 0.2 ? -1 : Math.sign(sx);
      first = side;
      const off = tall ? W * 0.35 : Math.min(W * 0.27, H * (0.38 + 0.1 * ax));
      let x = W / 2 + side * off, y = H * (tall ? 0.62 - 0.05 * lift : 0.85 - 0.18 * lift);
      if (isPhone() && phoneHud.threat) [x, y] = phoneHud.threat(W, H, side, lift);
      t.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      const rot = Math.round((Math.atan2(sx, -sy) * 57.3) / 3) * 3;
      if (rot !== t.rot) { t.rot = rot; t.arrow.style.transform = `rotate(${rot}deg)`; toggle(t.el, 'is-ahead', sy < -0.5); }
      t.phase += dt * (2 + clamp01(1 - th.eta / 3) * 6);
      t.pulse.style.transform = `scale(${(1 + 0.22 * (still ? 0.6 : Math.abs(Math.sin(t.phase * 3)))).toFixed(2)})`;
      const d = Math.round(th.distance);
      if (d !== t.d) { t.d = d; text(t.dist, d > 0 ? `${d} m` : ''); }
    }
  }

  const measure = P.raw.has('hudperf');
  return {
    el,
    onRaceStart: start,
    onAction(e) {
      if ((ui.flow.watching ?? -1) < 0) return;
      if (e.action === 'alt' || e.action === 'alt2') { ui.flow.watch?.(e.action === 'alt' ? -1 : 1); return true; }
      if (e.action === 'interact' || e.action === 'confirm') { ui.flow.showResults?.(); return true; }
    },
    onRaceEnd() { race = null; show(el, false); },
    frame(f, v) {
      if (!v || !race || roam) return;
      manual = !!(ui.ctx.game as any).manual;
      still = manual || !!stage.pin || ui.settings.value.reducedMotion;
      toggle(el, 'is-still', manual || !!stage.pin);
      // A long jump leaves stale one-off messages behind.
      if (f.dt > 2.5 && !stage.pin) clearCalls();
      const t0 = measure ? performance.now() : 0;
      update(f.dt, v);
      if (measure) { api.cost.ms += performance.now() - t0; api.cost.n++; }
    },
    dispose() { offDev(); removeEventListener('keydown', onKey); removeEventListener('resize', onSize); },
  };
} } satisfies FeatureDef;
