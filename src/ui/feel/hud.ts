/** Race-feel HUD. Presentation only; all motion runs on game time so stepped captures match play. */
import { isPhone } from '../../phone/mode';
import { phoneHud } from '../../phone/hud/hooks';
import type { RaceSession } from '../../core/world-types';
import { tuning } from '../../sim/kart/tuning';
import { guliSvg, itemSvg } from '../brand';
import { attr, fmtTime, frag, h, show, suffix, text, toggle } from '../core/dom';
import type { RaceReader, RaceView, SlotView } from '../core/raceView';
import type { Feature, Ui } from '../core/types';
import { CallGate, callFor, mergeCall, type Call } from './calls';
import { chargeOf, Detector, type Moment, type Observe } from './detect';
import { createGlideRow, GLIDE_CSS, type GlideFrame } from './glideMeter';
import { clamp, noise, outBack, outCubic, Spring, sweepHolds, wobble } from './motion';
import { CSS, HIDE_OLD } from './style';
import { fontFaces, modeAccent, pickTheme, registerTheme, themeVars, type FeelTheme } from './theme';


/** Cached style writer. */
function writer(el: HTMLElement | SVGElement) {
  let tr = '', op = '';
  return {
    t(v: string) { if (v !== tr) el.style.transform = tr = v; },
    o(v: number) { const s = v >= 0.995 ? '1' : v <= 0.005 ? '0' : v.toFixed(2); if (s !== op) el.style.opacity = op = s; },
  };
}
const f1 = (n: number) => n.toFixed(1), f3 = (n: number) => n.toFixed(3);
const d = (cls: string, s: string | number = '', tag = 'span') => h(`${tag}.fh-d${cls ? '.' + cls : ''}`, null, s);

function grain(): string {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); if (!g) return 'none';
  let s = 91; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 700; i++) {
    g.fillStyle = r() < 0.6 ? `rgba(0,0,0,${0.12 + r() * 0.3})` : `rgba(255,255,255,${0.08 + r() * 0.2})`;
    const z = 0.6 + r() * 1.6; g.fillRect(r() * 128, r() * 128, r() > 0.85 ? z * 4 : z, z);
  }
  return `url(${c.toDataURL()})`;
}

function asphalt(): string {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); if (!g) return 'none';
  let s = 77; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const im = g.createImageData(128, 128);
  for (let i = 0; i < im.data.length; i += 4) { const v = 30 + r() * 22 + (r() > 0.97 ? 40 : 0); im.data.set([v, v, v + 2, 255], i); }
  g.putImageData(im, 0, 0);
  return `url(${c.toDataURL('image/jpeg', 0.8)})`;
}

export function createFeelHud(ui: Ui): Feature {
  const T = tuning.feelHud, cat = ui.catalog, host = ui.hudRoot;
  let theme: FeelTheme = pickTheme(ui.ctx.params.raw.get('feelTheme'));
  const style = h('style', { 'data-feel': 'hud' });
  document.head.appendChild(style);

  const icons = new Map<string, string>();
  const icon = (id: string, n = 1) => { const k = `${id}:${n}`; let s = icons.get(k); if (!s) icons.set(k, (s = itemSvg(id, cat, n))); return s; };
  const pool = cat.rouletteItems.map((i) => i.id);

  // ---------- DOM
  const slot = (cls: string) => {
    const face = h('div.fh-face'), n = d('');
    const el = h(`div.fh-slot.${cls}.empty`, null, h('div.fh-slot-bg'), h('div.fh-slot-in', null, face), h('div.fh-b.fh-count', null, n));
    return { el, face, n, w: writer(el), fw: writer(face), pop: new Spring(), id: '', count: 0, key: '', rolling: false, step: -1 };
  };
  const slots = [slot('fh-first'), slot('fh-spare')];
  const itemName = h('span.fh-l'), nameTag = h('div.fh-b.fh-name', null, itemName);
  const items = h('div.fh-c.fh-items', null, h('div.fh-main', null, slots[0].el, nameTag), slots[1].el);

  const callsEl = h('div.fh-c.fh-calls');

  const burst = frag(`<svg class="fh-burst" viewBox="0 0 100 100"><path d="${theme.shape.burst}"/></svg>`);
  const ghost = d('fh-num.fh-free.fh-ghost'), num = d('fh-num.fh-free'), suf = d('fh-suf.fh-free');
  const posN = h('div.fh-pos-n', null, burst, ghost, num, suf);
  const moveN = h('span.fh-l'), ofN = h('span.fh-l'), tierN = h('span.fh-l'), whoN = h('span.fh-l');
  const tier = h('div.fh-b.fh-tier', null, tierN), who = whoN;
  const pos = h('div.fh-c.fh-pos', null, posN, h('div.fh-pos-row', null, h('div.fh-b.fh-move', null, h('i.fh-tri'), moveN, who), tier, h('div.fh-b.fh-of', null, ofN)));
  const posW = writer(posN), ghostW = writer(ghost), burstW = writer(burst);

  const coinN = d('', 0, 'b'), coinOf = d('', '', 'i'), coinGain = d('fh-free.fh-cgain');
  const coins = h('div.fh-b.fh-coins', null, h('span.fh-guli', { html: guliSvg() }), coinN, coinOf, h('span.fh-b.fh-l.fh-max', null, 'Max'), coinGain);
  const lapL = h('span.fh-l'), lapN = d('', '', 'b'), lapOf = d('', '', 'i');
  const lapBox = h('div.fh-b.fh-lap-n', null, lapL, lapN, lapOf);
  const clock = d(''), clockBox = h('div.fh-time', null, clock), prog = h('i');
  const lap = h('div.fh-c.fh-lap', null, coins, h('div.fh-lap-row', null, lapBox, h('div.fh-b.fh-lap-side', null, clockBox, h('div.fh-prog', null, prog))));
  const coinW = writer(coins), lapW = writer(lapBox), progW = writer(prog);

  const digits = h('div.fh-d.fh-free.fh-kmh', null, '0');
  const stateT = h('span.fh-l');
  const segs = [0, 1, 2].map(() => { const b = h('b'), fl = h('u'), el = h('div.fh-seg', null, b, fl); return { el, w: writer(b), f: writer(fl), flash: 0 }; });
  const streaks = [4, 13, 22].map((y) => { const el = h('i', { style: `top:calc(var(--p) * ${y});width:100%` }); return { el, w: writer(el) }; });
  const meter = h('div.fh-meter', null, segs.map((s) => s.el), h('div.fh-streaks', null, streaks.map((s) => s.el)));
  // Only the meter moves, so the digits stay steady.
  const rig = h('div.fh-road', null, meter);
  const speed = h('div.fh-c.fh-speed', null, h('div.fh-read', null, digits, h('div.fh-unit', null, h('div.fh-b.fh-state', null, stateT), h('span.fh-l.fh-kmhl', null, 'km/h'))), rig), rigW = writer(rig);
  const glide = createGlideRow(ui.ctx.params.raw, host, speed, rig), glideF: GlideFrame = { still: false, px: 1, shake: 1, theme };

  const el = h('div.fh', { style: 'display:none' }, ['a', 'b', 'c', 'd'].map((k) => h(`div.fh-shade.${k}`)), items, callsEl, pos, lap, speed);
  host.style.setProperty('--fh-grain', grain());
  const sharedTar = ui.root.style.getPropertyValue('--asphalt');
  host.style.setProperty('--fh-asphalt', sharedTar || asphalt());
  const corners = [items, pos, lap, speed].map((e, i) => ({ w: writer(e), x: i % 2 ? 1 : -1, y: i < 2 ? -1 : 1 }));
  let mode = 'race';

  function applyTheme() {
    const S = ui.settings.value;
    style.textContent = fontFaces(theme) + HIDE_OLD + CSS + (glide ? GLIDE_CSS : '');
    glide?.theme(theme, !!S.colorSafe);
    for (const [k, v] of Object.entries(themeVars(theme, S))) host.style.setProperty(k, v);
    burst.firstElementChild!.setAttribute('d', theme.shape.burst);
    toggle(el, 'open', theme.shape.openLabels && !S.highContrast);
    toggle(el, 'road', theme.shape.road); toggle(el, 'hc', !!S.highContrast);
    el.style.setProperty('--fh-mode', modeAccent(theme, mode));
    for (const f of theme.fonts) void document.fonts?.load(`${f.style} ${f.weight.split(' ').pop()} 40px '${f.family}'`).catch(() => {});
  }
  applyTheme();
  const offSettings = ui.settings.on((k) => {
    if (k === '*' || k === 'colorSafe' || k === 'highContrast') applyTheme();
    onSize();
  });

  // ---------- state
  let race: RaceSession | null = null, det = new Detector(T), gate = new CallGate(T), off: (() => void) | null = null;
  let now = 0, focus = -1, fresh = true, px = 1, still = false, shake = 1, kick = 1, roll = 1;
  let shown = 0, posAge = 9, posDir = 0, moveT = 0, kmh = -1, kmhT = 0, lastCoins = 0, coinT = 0, coinSum = 0, lapKey = '', lastSpeed = 0, wasBoost = false, progQ = -1, clockQ = -1;
  const rx = new Spring(), ry = new Spring(), rr = new Spring(), rs = new Spring(), fill = new Spring(), coinS = new Spring(), lapS = new Spring();
  type Live = { c: Call; el: HTMLElement; t: HTMLElement; s: HTMLElement; sb: HTMLElement; w: ReturnType<typeof writer>; sw: ReturnType<typeof writer>; age: number; dur: number };
  let whoT = 0, enterAge = 0, swept = false, reveal = '';
  /** `hold` clears the screen for the countdown sweep, `in` fades the shared parts in, `swept` keeps the title card moved. */
  function sweepState(s: '' | 'hold' | 'in' | 'swept', a = 1) {
    if (s) attr(host, 'data-sweep', s); else if (host.hasAttribute('data-sweep')) host.removeAttribute('data-sweep');
    const v = s === 'in' ? a.toFixed(2) : '';
    if (v !== reveal) { reveal = v; if (v) host.style.setProperty('--fh-in', v); else host.style.removeProperty('--fh-in'); }
  }
  const held = () => {
    const st = race?.sim.status, c = ui.svc('cameraFx');
    return !!st && st.phase !== 'racing' && st.countdown > 1 && sweepHolds(c?.shot, c?.shotProgress, T.sweepRevealAt);
  };
  const live: Live[] = [];
  const cost = { ms: 0, n: 0 }, log: { t: number; kind: string; value: number; tag?: string }[] = [];
  const measure = ui.ctx.params.raw.has('hudperf');
  function onSize() {
    const tall = innerWidth / innerHeight <= 0.8;
    const base = tall ? clamp(innerWidth / 650, 0.5, 1) : Math.max(0.6, Math.min(1.6, Math.min(innerWidth / 1920, innerHeight / 1080))) * 1.2;
    px = base * (ui.settings.value.hudScale || 1);
    host.style.setProperty('--p', tall ? `calc(${base}px * var(--hud-scale, 1))` : 'calc(var(--u) * 1.2)');
    if (isPhone() && phoneHud.unit) px = phoneHud.unit(innerWidth, innerHeight);
  }
  onSize();
  addEventListener('resize', onSize);

  const obs: Observe = { karts: [], entities: [], me: 0, place: 1, at: () => -1, clock: 0, topSpeed: 28, live: false, ranked: false };

  function reset() {
    det.reset(); gate.reset(); clearCalls(); glide?.reset();
    now = 0; fresh = true; whoT = 0; enterAge = 0; show(who, false); shown = 0; posAge = 9; moveT = 0; kmh = progQ = clockQ = -1; coinT = coinSum = 0; lapKey = ''; lastSpeed = 0; wasBoost = false;
    for (const s of [rx, ry, rr, rs, fill, coinS, lapS]) s.snap(0);
    for (const s of slots) { s.id = s.key = ''; s.count = 0; s.rolling = false; s.face.innerHTML = ''; s.pop.snap(0); }
    pos.removeAttribute('data-m'); pos.removeAttribute('data-ko');
  }

  // ---------- callouts
  function clearCalls() { for (const l of live) l.el.remove(); live.length = 0; }
  function paint(l: Live, v: RaceView) {
    text(l.t, l.c.title); text(l.s, l.c.sub); show(l.sb, !!l.c.sub); attr(l.el, 'data-t', l.c.tone);
    const who = l.c.other >= 0 && l.c.sub ? v.karts[l.c.other]?.color : '';
    l.sb.style.setProperty('--who', who || 'transparent');
  }
  function call(c: Call, v: RaceView) {
    const same = live.find((l) => l.c.key === c.key);
    if (same) { same.c = mergeCall(same.c, c); same.age = Math.min(same.age, theme.motion.enter * 0.5); paint(same, v); return; }
    const max = Math.max(1, Math.round(T.callMax));
    if (live.length >= max) {
      const low = live.reduce((a, b) => (b.c.prio < a.c.prio || (b.c.prio === a.c.prio && b.age > a.age) ? b : a));
      if (low.c.prio > c.prio && low.age < T.callMinHold) return;
      if (low.c.prio > c.prio + 1) return;
      low.el.remove(); live.splice(live.indexOf(low), 1);
    }
    const t = d(''), s = h('span.fh-l'), sb = h('div.fh-b.fh-call-s', null, s);
    const e = h('div.fh-call', null, h('div.fh-b.fh-call-t', null, t), sb);
    const l: Live = { c, el: e, t, s, sb, w: writer(e), sw: writer(sb), age: 0, dur: T.callTime + (c.prio >= 4 ? 0.3 : 0) };
    paint(l, v); callsEl.prepend(e); live.unshift(l);
  }
  function tickCalls(dt: number) {
    const M = theme.motion;
    for (let i = live.length - 1; i >= 0; i--) {
      const l = live[i]; l.age += dt;
      if (l.age >= l.dur) { l.el.remove(); live.splice(i, 1); continue; }
      if (still) { l.w.t('none'); l.w.o(1); l.sw.t('none'); l.sw.o(1); continue; }
      const a = clamp(l.age / M.enter), z = clamp((l.dur - l.age) / 0.14), P = M.play;
      const sub = clamp((l.age - 0.07 * P) / M.enter);
      l.sw.o(clamp(sub * 2)); l.sw.t(sub < 1 ? `translateX(${f1((1 - outBack(sub, M.overshoot)) * -30 * px)}px)` : 'none');
      if (l.c.tone === 'loss' && l.age < 0.36) {
        // Bad news drops in and rattles.
        const k = l.age / 0.36, r = (1 - k) * shake;
        l.w.t(`translate(${f1(Math.sin(k * 28) * 12 * r * px)}px,${f1((1 - outCubic(clamp(k * 3))) * -24 * px)}px) scale(${f3(1.3 - 0.3 * outCubic(clamp(k * 2.5)))})`);
        l.w.o(clamp(k * 6));
      } else if (a < 1) {
        const k = outBack(a, M.overshoot), st = (1 - outCubic(a)) * 0.35 * P;
        l.w.t(`translateX(${f1((1 - k) * -M.travel * px)}px) scale(${f3(1.15 - 0.15 * outCubic(a) + st)},${f3(1.15 - 0.15 * outCubic(a) - st * 0.5)}) rotate(${f1((1 - k) * -6 * P)}deg)`);
        l.w.o(clamp(a * 2.5));
      } else if (z < 1) { l.w.t(`translateX(${f1((1 - z) * -M.travel * 0.6 * px)}px)`); l.w.o(z); }
      else { l.w.t(i > 0 ? 'scale(0.86)' : 'none'); l.w.o(i > 0 ? 0.85 : 1); }
    }
  }

  // ---------- reactions
  function jolt(x: number, y: number, r: number, s: number) {
    if (still) return;
    const k = T.kickScale;
    rx.kick(x * k * shake); ry.kick(y * k * shake); rr.kick(r * k * shake); rs.kick(s * k * kick);
  }
  function react(m: Moment, v: RaceView, staged = false) {
    log.push({ t: +v.clock.toFixed(2), kind: m.kind, value: +m.value.toFixed(2), tag: m.tag });
    if (log.length > 200) log.shift();
    switch (m.kind) {
      case 'drift': { const s = segs[m.value - 1]; if (s) s.flash = 1; jolt(-160, -120, -30 * (v.kart.drift.dir || 1), 1.6 + m.value * 0.6); break; }
      case 'hit': jolt(700, 300, 160, -3); break;
      case 'crash': jolt(500, 350, -120, -2.5); break;
      case 'air': jolt(0, 420, 0, -1.5); break;
      case 'near': jolt(-300, 0, -60, 1.5); break;
      case 'struck': jolt(0, -200, 0, 2); break;
    }
    const name = (i: number) => v.karts[i]?.name ?? '';
    const c = ui.settings.value.showCallouts === false ? null : staged ? callFor(m, name) : gate.admit(m, now, name);
    if (c) call(c, v);
    if (m.kind === 'overtake' || m.kind === 'passed') {
      // Whoever changed places is named beside the counter when no callout names them.
      const r = v.karts[m.other];
      if (r && m.other !== v.me.index && (!c || !live.some((l) => l.c === c || l.c.key === c.key))) {
        whoT = 1.8; moveT = Math.max(moveT, 1.8); attr(pos, 'data-m', m.kind === 'passed' ? 'down' : 'up'); text(moveN, m.value); text(whoN, r.name); show(who, true);
      } else if (m.kind === 'overtake') { whoT = 0; show(who, false); }
    }
  }

  function onEvent(e: any) {
    if (!race) return;
    det.event(e, race.focus);
    if (e.kart !== race.focus) return;
    if (e.type === 'boost' && e.source !== 'coins') { jolt(-420, -160, -40, 3.2); for (const s of segs) s.flash = 0.8; }
    else if (e.type === 'land' && e.airTime < T.airMinTime) jolt(0, Math.min(260, e.impact * 14), 0, 0);
    else if (e.type === 'bump') jolt(Math.min(400, e.impact * 40), 0, 60, 0);
    else if (e.type === 'wallHit' && e.impact < T.wallHitSpeed) jolt(250, 100, -50, 0);
    else if (e.type === 'shortcut') {
      const c = race.track.def.shortcuts?.find((s) => s.id === e.shortcut);
      if (c && (!c.kind || c.kind === 'shortcut' || c.kind === 'hidden')) pendingCut = true;
    }
  }
  let pendingCut = false;

  // ---------- per frame
  function updateSlot(i: number, sv: SlotView | null) {
    const s = slots[i];
    if (sv?.rolling) {
      if (!s.rolling) { s.rolling = true; s.id = ''; s.step = -1; toggle(s.el, 'roll', true); toggle(s.el, 'has', true); toggle(s.el, 'empty', false); toggle(s.el, 'multi', false); s.el.style.removeProperty('--ic'); if (!i) show(nameTag, false); }
      const q = 16 * (1 - (1 - sv.roll) ** 2), n = Math.floor(q);
      if (n !== s.step && pool.length) { s.step = n; s.key = 'r'; s.face.innerHTML = icon(pool[(n + i * 3) % pool.length]); }
      s.fw.t(still ? 'none' : `translateY(${f1((0.5 - (q - n)) * 30 * px)}px)`);
      return;
    }
    const id = sv?.id ?? '', n = sv?.count ?? 0;
    if (id === s.id && n === s.count && !s.rolling && !fresh) return;
    const info = id ? cat.item(id) : null, charges = info?.charges ?? 0, vis = charges > 1 ? n : 1, key = id ? `${id}:${vis}` : '';
    if (key !== s.key) { s.key = key; s.face.innerHTML = id ? icon(id, vis) : ''; }
    s.fw.t('none');
    toggle(s.el, 'roll', false); toggle(s.el, 'has', !!id); toggle(s.el, 'empty', !id); toggle(s.el, 'multi', !!id && (charges > 1 || n > 1));
    if (info) { text(s.n, n); s.el.style.setProperty('--ic', info.color); }
    if (!i) { show(nameTag, !!info); if (info) text(itemName, info.name); }
    if (!fresh && !still) s.pop.kick(id && (id !== s.id || s.rolling) ? 7 : id ? 3 : -4);
    s.id = id; s.count = n; s.rolling = false;
  }

  function updatePos(dt: number, v: RaceView) {
    const p = det.place || v.place;
    if (p !== shown) {
      if (shown && !fresh) {
        posDir = p < shown ? 1 : -1; posAge = 0; moveT = 1.4;
        text(ghost, shown); text(moveN, Math.abs(shown - p)); attr(pos, 'data-m', posDir > 0 ? 'up' : 'down');
      }
      shown = p; text(num, p); text(suf, suffix(p)); attr(pos, 'data-p', String(Math.min(p, 4)));
      text(tierN, p === 1 ? 'Leader' : 'Podium'); show(tier, p <= 3);
    }
    text(ofN, `of ${v.total}`);
    const K = v.knockout;
    if (K) {
      const gap = K.cutoff - v.place, fin = K.final ?? K.cutoff <= 1;
      attr(pos, 'data-ko', K.status && K.status !== 'out' ? K.status : gap > 1 || (fin && gap === 0) ? 'safe' : gap >= 0 ? 'edge' : 'risk');
    } else if (pos.hasAttribute('data-ko')) pos.removeAttribute('data-ko');
    if (whoT > 0 && (whoT -= dt) <= 0) show(who, false);
    if (moveT > 0 && (moveT -= dt) <= 0) pos.removeAttribute('data-m');
    toggle(pos, 'flash', moveT > 0.8);
    if (posAge < T.posSnapTime && !still) {
      posAge += dt;
      const k = clamp(posAge / T.posSnapTime);
      if (posDir > 0) {
        const b = outBack(k, theme.motion.overshoot * 1.6);
        const sc = 1.5 - 0.5 * outCubic(k), q = wobble(k) * 0.18 * theme.motion.play;
        posW.t(`translateY(${f1((1 - b) * 70 * px)}px) scale(${f3(sc - q)},${f3(sc + q)}) rotate(${f1(wobble(k, 1) * -8 * theme.motion.play)}deg)`);
        burstW.o(1 - k * k); burstW.t(`translateX(${f1((1 - outCubic(k)) * 60 * px)}px) scaleX(${f3(0.5 + 0.6 * outCubic(k))})`);
      } else {
        posW.t(`translate(${f1(noise(posAge, 1) * 10 * (1 - k) * shake * px)}px,${f1((1 - outCubic(k)) * -50 * px)}px) scale(${f3(0.8 + 0.2 * outCubic(k))})`);
        burstW.o(0);
      }
      ghostW.o((1 - k) * 0.6); ghostW.t(`translateY(${f1(outCubic(k) * -90 * posDir * px)}px) skewX(var(--fh-dk))`);
    } else if (posAge !== 9) { posAge = 9; posW.t('none'); burstW.o(0); ghostW.o(0); }
  }

  function updateLap(dt: number, v: RaceView, trial: boolean) {
    const K = v.knockout, n = K ? K.leg : v.lap, of = K ? K.legs : v.laps, last = K ? n === of : v.finalLap;
    const key = `${n}/${of}/${last}`;
    if (key !== lapKey) {
      if (lapKey && !fresh && !still) lapS.kick(5);
      lapKey = key; text(lapL, K ? 'Leg' : last ? (v.sprint ? 'Final stretch' : 'Final lap') : v.sprint ? 'Section' : 'Lap'); text(lapN, n); text(lapOf, `/${of}`); toggle(lap, 'final', last);
    }
    const timed = ui.settings.value.showTimer || trial;
    show(clockBox, timed);
    const cq = Math.floor(v.clock * 1000);
    if (timed && cq !== clockQ) { clockQ = cq; text(clock, fmtTime(v.clock)); }
    const pq = Math.round(v.progress * 200);
    if (pq !== progQ) { progQ = pq; progW.t(`scaleX(${pq / 200})`); }
    show(coins, !trial);
    if (!trial && (v.coins !== lastCoins || fresh)) {
      const dlt = fresh ? 0 : v.coins - lastCoins;
      lastCoins = v.coins; text(coinN, v.coins); text(coinOf, `/${v.coinCap}`); toggle(coins, 'full', v.coins >= v.coinCap);
      if (dlt) {
        coinSum = coinT > 0 && Math.sign(coinSum) === Math.sign(dlt) ? coinSum + dlt : dlt;
        coinT = dlt < 0 ? 1.5 : 0.8; text(coinGain, (coinSum > 0 ? '+' : '−') + Math.abs(coinSum)); toggle(coins, 'hit', coinSum < 0);
        if (!still) coinS.kick(dlt < 0 ? -5 : 4);
      }
    }
    if (coinT > 0 && (coinT -= dt) <= 0) toggle(coins, 'hit', false);
    show(coinGain, coinT > 0);
    const a = coinS.step(dt, 6, 0.4), b = lapS.step(dt, 6, 0.4);
    const P = theme.motion.play;
    coinW.t(a ? `translateY(${f1(-a * 60 * P * px)}px) scale(${f3(1 + a)})` : 'none'); lapW.t(b ? `scale(${f3(1 + b + b * P * 0.6)},${f3(1 + b - b * P * 0.6)})` : 'none');
  }

  function updateSpeed(dt: number, v: RaceView) {
    const on = !!ui.settings.value.showSpeed;
    let gliding = false;
    if (glide) { glideF.still = still; glideF.px = px; glideF.shake = shake; glideF.theme = theme; gliding = glide.update(race!.sim, race!.focus, dt, !on, glideF); }
    show(speed, on || gliding);
    const k = v.kart, sp = Math.abs(v.speed), top = Math.max(1, v.topSpeed);
    const n = Math.min(999, Math.round(sp * 3.6));
    kmhT -= dt;
    if (n !== kmh && (kmhT <= 0 || kmh < 0)) { kmh = n; kmhT = T.speedRefreshTime; text(digits, n); }

    const b = k.boost, boosting = b.time > 0 && b.source !== 'coins';
    const charging = k.drift.active || k.drift.level > 0;
    let mode = 'idle', target = 0, tone = '', label = '';
    const boostTone = b.source === 'drift' && b.level ? `t${b.level}` : b.source === 'slipstream' ? 'info' : 'boost';
    if (charging) {
      mode = 'charge'; target = chargeOf(k, tuning.drift.chargeThresholds);
      tone = k.drift.level ? `t${k.drift.level}` : 'paper';
      label = k.mode === 'rail' ? 'Rail' : k.mode === 'wall' ? 'Wall' : 'Drift';
    } else if (boosting) {
      mode = 'boost'; target = 3 * clamp(b.time / Math.max(T.boostFullTime, b.duration, 0.1)); tone = boostTone; label = 'Boost';
    } else if (k.slipstream > 0.12) { mode = 'draft'; target = 3 * clamp(k.slipstream); tone = 'info'; label = 'Draft'; }
    if (det.air >= T.airLiveTime) { tone = 'paper'; label = `Air ${det.air.toFixed(1)}`; }
    attr(meter, 'data-m', mode);
    if (tone) { attr(speed, 'data-s', tone); text(stateT, label); } else if (speed.hasAttribute('data-s')) speed.removeAttribute('data-s');
    if (boosting !== wasBoost || boosting) {
      toggle(speed, 'hot', boosting);
      if (boosting) { const c = `var(--fh-${boostTone})`; if (speed.style.getPropertyValue('--f2') !== c) speed.style.setProperty('--f2', c); }
      else speed.style.removeProperty('--f2');
      wasBoost = boosting;
    }
    fill.target = target;
    if (still || (mode === 'boost' && fill.x > target && fill.x - target < 0.2)) fill.snap(target); else fill.step(dt, 9, 0.7);
    for (let i = 0; i < 3; i++) {
      const s = segs[i], f = clamp(fill.x - i);
      s.w.t(`scaleX(${f3(f)})`); toggle(s.el, 'done', i < k.drift.level);
      if (s.flash > 0) s.flash = still ? 0 : Math.max(0, s.flash - dt * 4);
      s.f.o(s.flash);
    }
    streaks.forEach((s, i) => {
      if (!boosting || still) { s.w.o(0); return; }
      const ph = (now * (3.1 + i * 0.7) + i * 0.37) % 1;
      s.w.o((1 - ph) * 0.9); s.w.t(`translateX(${f1(-ph * 60 * px)}px) scaleX(${f3(0.3 + 0.6 * (1 - ph))})`);
    });

    // Body of the cluster: leans into turns, squats under acceleration, buzzes on boost.
    if (still) { rigW.t('none'); lastSpeed = v.speed; return; }
    const acc = dt > 0 ? clamp((v.speed - lastSpeed) / dt, -60, 60) : 0;
    lastSpeed = v.speed;
    const turn = clamp(k.yawRate / 1.2, -1, 1);
    rr.target = -turn * T.leanDeg * roll * (k.drift.active ? 1.4 : 1);
    rx.target = -turn * T.leanDeg * 2 * roll;
    ry.target = clamp(acc * 0.1, -2, 3) * kick;
    rs.target = boosting ? 0.03 * kick : 0;
    const hz = T.springHz, dp = T.springDamp;
    const buzz = boosting ? T.rumblePx * shake : 0;
    const x = rx.step(dt, hz, dp) + noise(now, 1) * buzz, y = ry.step(dt, hz, dp) + noise(now, 2) * buzz;
    rigW.t(`translate(${f1(x * px)}px,${f1(y * px)}px) rotate(${rr.step(dt, hz, dp).toFixed(2)}deg) scale(${f3(1 + clamp(rs.step(dt, hz, dp), -0.06, 0.08))})`);
  }

  function update(dt: number, v: RaceView) {
    const r = race!, S = ui.settings.value;
    const C = ui.svc('cameraFx')?.comfort?.();
    still = !!S.reducedMotion || !!C?.reducedMotion;
    shake = Math.min(S.cameraShake ?? 1, C?.shake ?? 1); kick = C?.fovKick ?? 1; roll = C?.roll ?? 1;
    if (r.focus !== focus) { focus = r.focus; reset(); }
    if (dt > 2.5) { clearCalls(); dt = 0; }
    now += dt;
    const spect = (ui.flow.watching ?? -1) >= 0, done = (v.finished || v.me.out) && !spect;
    show(el, !done);
    if (done) { sweepState(''); return; }
    const trial = v.mode === 'timetrial', ranked = v.total > 1 && !trial;
    obs.karts = r.sim.karts; obs.entities = r.sim.entities; obs.me = r.focus; obs.place = v.place; obs.clock = v.clock;
    obs.topSpeed = v.topSpeed; obs.live = v.phase === 'racing' && !v.finished; obs.ranked = ranked;
    obs.closing = (1 - v.progress) * r.track.length * Math.max(1, r.sim.status.laps) < v.topSpeed * 3;
    obs.at = (p) => v.order[p - 1]?.index ?? -1;
    for (const m of det.step(dt, obs)) react(m, v);
    if (pendingCut) { pendingCut = false; react({ kind: 'cut', value: 0, other: -1 }, v); }

    show(items, v.itemsOn); show(slots[1].el, !trial);
    if (v.itemsOn) for (let i = 0; i < 2; i++) { updateSlot(i, v.slots[i]); const s = slots[i].pop.step(dt, 6, 0.35); slots[i].w.t(s ? `scale(${f3(1 + s)}) rotate(${f1(s * 50 * theme.motion.play)}deg)` : 'none'); }
    show(pos, ranked);
    if (ranked !== host.hasAttribute('data-ranked')) host.toggleAttribute('data-ranked', ranked);
    if (ranked) updatePos(dt, v);
    updateLap(dt, v, trial);
    updateSpeed(dt, v);
    if (live.length && S.showCallouts === false) clearCalls();
    tickCalls(dt);
    const hold = held();
    if (hold) { swept = true; enterAge = 0; }
    if (enterAge <= 0.6) {
      if (!hold) enterAge = still ? 1 : enterAge + dt;
      corners.forEach((c, i) => {
        const k = clamp((enterAge - i * 0.05 * theme.motion.play) / 0.36);
        if (k >= 1) { c.w.t('none'); c.w.o(1); return; }
        const o = (1 - outBack(k, theme.motion.overshoot * 0.6)) * 80 * px;
        c.w.t(`translate(${f1(c.x * o)}px,${f1(c.y * o * 0.4)}px)`); c.w.o(clamp(k * 2.5));
      });
    }
    if (swept) {
      if (hold) sweepState('hold');
      else if (enterAge < 0.4) sweepState('in', outCubic(clamp(enterAge / 0.4)));
      else if (v.phase === 'countdown' || v.phase === 'intro') sweepState('swept');
      else { swept = false; sweepState(''); }
    }
    fresh = false;
  }

  ui.provide('feelHud', {
    cost, log, registerTheme, glide: glide?.meter ?? null,
    setTheme(id: string | FeelTheme) { if (typeof id !== 'string') registerTheme(id); theme = pickTheme(typeof id === 'string' ? id : id.id); applyTheme(); },
    /** Review hook: play a moment. */
    fire(m: Partial<Moment> & { kind: Moment['kind'] }) { if (ui.view) react({ value: m.kind === 'drift' ? 3 : 2, other: -1, ...m }, ui.view, true); },
  });

  return {
    el,
    onRaceStart(r: RaceSession, reader: RaceReader) {
      off?.(); off = null; race = null; pendingCut = false; log.length = 0; swept = false; sweepState('');
      if (reader.view.mode === 'freeroam') { host.classList.remove('fh-on'); show(el, false); return; }
      mode = reader.view.mode; el.style.setProperty('--fh-mode', modeAccent(theme, mode));
      race = r; focus = r.focus; det = new Detector(T, !!r.sim.services?.items); reset(); onSize();
      off = r.on(onEvent);
      host.classList.add('fh-on'); show(el, true);
      if (held()) { swept = true; sweepState('hold'); for (const c of corners) c.w.o(0); }
    },
    onRaceEnd() { off?.(); off = null; race = null; clearCalls(); swept = false; sweepState(''); host.classList.remove('fh-on'); show(el, false); },
    frame(f, v) {
      if (!v || !race) return;
      const t0 = measure ? performance.now() : 0;
      update(f.dt, v);
      if (measure) { cost.ms += performance.now() - t0; cost.n++; }
    },
    dispose() { glide?.dispose(); offSettings(); removeEventListener('resize', onSize); style.remove(); sweepState(''); host.classList.remove('fh-on'); },
  };
}
