import { assistLevel, assistMoves } from '../../../sim/kart/moves/assist';
import type { ControlHint, InputDevice } from '../../../input/types';
import { isSpeedClass, launchQuality, SPEED_CLASSES, tuning, type KartEvent, type KartState } from '../../../sim/kart';
import { CLASS_NAMES, GAME_TITLE, HUD_CSS, PALETTE, TIER_NAMES } from './hud-style';
import { Minimap, type MapPath } from './minimap';
import type { MoveHint } from './move-hints';

export type HudScreen = 'title' | 'play' | 'pause' | 'finish';

export interface FinishInfo {
  rank: number;
  field: number;
  total: number;
  laps: readonly number[];
  line: string;
}

const className = (id?: string) => CLASS_NAMES[id ?? 'standard'] ?? CLASS_NAMES.standard;
const pct = (v: number) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(1)}%`;

export interface HudFrame {
  kart: KartState;
  karts: readonly KartState[];
  /** Seconds until GO, 0 once racing. */
  timeToGo: number;
  rank: number;
  lap: number;
  lapTime: number;
  bestLap: number;
  wrongWay: boolean;
  device: InputDevice;
  hints: readonly ControlHint[];
  autoAccel: boolean;
  /** False when a bot or replay drives. */
  human?: boolean;
  assist: boolean;
  debug?: string;
  /** Speed class in use, and the one the next race will use. */
  speedClass?: string;
  nextClass?: string;
}

export interface HudActions {
  start(): void;
  resume(): void;
  restart(): void;
  toggleAutoAccel(): void;
  toggleAssist(): void;
  /** Without this the speed-class choice is hidden. */
  setClass?(id: string): void;
}

export interface StageHud {
  readonly root: HTMLElement;
  setScreen(s: HudScreen): void;
  setVisible(v: boolean): void;
  update(f: HudFrame, dt: number): void;
  onEvent(e: KartEvent): void;
  callout(text: string, colour?: string, seconds?: number): void;
  go(): void;
  showHints(): void;
  menuMove(d: number): void;
  menuActivate(): void;
  menuAdjust?(d: number): void;
  hint?(h: MoveHint): void;
  readonly hintBusy?: boolean;
  finish?(info: FinishInfo): void;
  reset(): void;
  dispose(): void;
}

/** Rows worth showing in the compact in-race hint card, in order. */
const HINT_ROWS: [RegExp, string | null][] = [
  [/^accel/i, null],
  [/^brake/i, null],
  [/^steer$/i, null],
  [/drift/i, null],
  [/gentle steer/i, null],
  [/item$/i, 'Free boost'],
  [/recover/i, null],
  [/auto-?acc/i, null],
  [/^pause/i, null],
];

function compactHints(all: readonly ControlHint[], device: InputDevice): { key: string; label: string }[] {
  const out: { key: string; label: string }[] = [];
  for (const [re, rename] of HINT_ROWS) {
    const h = all.find((x) => re.test(x.action));
    const key = h?.[device];
    if (!h || !key || key === '—') continue;
    out.push({ key: key.split(' / ').slice(0, 2).join(' / '), label: rename ?? h.action });
  }
  return out;
}

export function formatTime(t: number): string {
  const cs = Math.floor(Math.max(0, t) * 100);
  const m = Math.floor(cs / 6000);
  const s = Math.floor((cs % 6000) / 100);
  return `${m}:${String(s).padStart(2, '0')}.${String(cs % 100).padStart(2, '0')}`;
}

/** Spark, Flare, Surge. */
const DEFAULT_TIERS = [0xffc233, 0xff3d7f, 0x19e3c1];
const cssHex = (c: number) => '#' + c.toString(16).padStart(6, '0');

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent?: HTMLElement, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  parent?.appendChild(e);
  return e;
}
const setText = (e: HTMLElement, s: string) => {
  if (e.textContent !== s) e.textContent = s;
};
const show = (e: HTMLElement, on: boolean) => {
  if (e.hidden === on) e.hidden = !on;
};
const op = (e: HTMLElement, v: number) => {
  const s = v >= 1 ? '1' : Math.max(0, v).toFixed(2);
  if (e.style.opacity !== s) e.style.opacity = s;
};

export function createHud(host: HTMLElement, actions: HudActions, paths: readonly MapPath[], subtitle: string, tiers: readonly number[] = DEFAULT_TIERS): StageHud {
  const tierColour = (level: number) => cssHex(tiers[level - 1] ?? 0xf3ede1);
  const style = el('style', '', host, HUD_CSS);
  const root = el('div', 'gbs-hud', host);
  root.dataset.gbs = 'hud';

  // play overlay
  const play = el('div', '', root);
  play.style.cssText = 'position:absolute;inset:0';
  const tl = el('div', 'gbs-tl', play);
  const pos = el('div', '', el('div', 'gbs-panel gbs-pos', tl));
  const rank = el('b', '', pos);
  const field = el('span', '', pos);
  const grid = el('div', 'gbs-panel gbs-grid', tl);
  const cell = (label: string) => {
    el('span', '', grid, label);
    return el('b', '', grid);
  };
  const lap = cell('Lap');
  const lapTime = cell('Time');
  const best = cell('Best');

  const map = new Minimap(paths);
  map.canvas.className = 'gbs-map';
  play.appendChild(map.canvas);

  const corner = el('div', 'gbs-corner', play);
  const status = el('div', 'gbs-status', corner);
  const br = el('div', 'gbs-panel gbs-br', corner);
  const row = el('div', 'gbs-row', br);
  const sp = el('div', '', row);
  const speed = el('span', 'gbs-speed', sp);
  el('span', 'gbs-unit', sp, 'km/h');
  const cw = el('div', 'gbs-coins', br);
  el('i', '', cw);
  el('em', '', cw, 'Guli');
  const coins = el('span', '', cw);
  const tier = el('span', 'gbs-tier', cw);
  const charge = el('div', 'gbs-charge', br);
  const bars = [0, 1, 2].map(() => el('i', '', el('div', '', charge)));
  const draftBar = el('div', 'gbs-draft', br);
  const draftFill = el('i', '', draftBar);
  show(draftBar, false);

  const modePill = el('div', 'gbs-pill gbs-on', status);
  const assistPill = el('div', 'gbs-pill', status);
  modePill.dataset.gbs = 'mode';
  assistPill.dataset.gbs = 'assist';
  const tip = el('div', 'gbs-panel gbs-tip', play);
  const tipTitle = el('b', '', tip);
  const tipText = el('span', '', tip);
  show(tip, false);

  const hints = el('div', 'gbs-panel gbs-hints', play);
  const top = el('div', 'gbs-top', play);
  const count = el('div', 'gbs-count', top);
  const gauge = el('div', 'gbs-gauge', top);
  const gOk = el('div', 'gbs-gauge-ok', gauge);
  const gBest = el('div', 'gbs-gauge-best', gauge);
  const gBad = el('div', 'gbs-gauge-bad', gauge);
  const gFill = el('div', 'gbs-gauge-fill', gauge);
  const gMark = el('div', 'gbs-gauge-mark', gauge);
  show(gauge, false);
  const sub = el('div', 'gbs-sub', top);
  const call = el('div', 'gbs-callout', top);
  const wrong = el('div', 'gbs-wrong', play, '! Wrong way');
  const dbg = el('div', 'gbs-panel gbs-debug', play);

  // Keep buttons from holding focus, so Space/Enter never re-fire them.
  const button = (parent: HTMLElement, cls: string, fn: () => void) => {
    const b = el('button', cls, parent);
    b.type = 'button';
    b.tabIndex = -1;
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', fn);
    return b;
  };

  const title = el('div', 'gbs-screen', root);
  const h1 = el('h1', 'gbs-title', title);
  h1.setAttribute('aria-label', GAME_TITLE);
  for (const w of GAME_TITLE.split(' ')) el('span', '', h1, w + ' ');
  el('div', 'gbs-tag', title, subtitle);
  const classRow = el('div', 'gbs-classes', title);
  el('span', '', classRow, 'Speed class');
  const classBtns = el('div', '', classRow);
  const classItems = SPEED_CLASSES.map((id) => {
    const b = button(classBtns, 'gbs-btn', () => actions.setClass?.(id));
    b.textContent = className(id);
    return { id, b };
  });
  const hasClasses = !!actions.setClass && !!tuning.classes.enabled;
  show(classRow, hasClasses);
  let current = 'standard';
  const stepClass = (d: number, wrapAround: boolean) => {
    if (!hasClasses || !isSpeedClass(current)) return;
    const n = SPEED_CLASSES.length;
    const i = SPEED_CLASSES.indexOf(current) + d;
    current = SPEED_CLASSES[wrapAround ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
    actions.setClass!(current);
  };
  el('span', '', button(title, 'gbs-btn gbs-start', () => actions.start()), 'Start driving');
  const note = el('div', 'gbs-note', title);

  const veil = el('div', 'gbs-veil', root);
  const menu = el('div', 'gbs-panel gbs-menu', veil);
  el('h2', '', menu, 'Paused');
  const cycle = () => stepClass(1, true);
  const items = (
    [
      ['Resume', actions.resume],
      ['Restart', actions.restart],
      ['Auto-accelerate', actions.toggleAutoAccel],
      ['Steering assist', actions.toggleAssist],
      ['Speed class', cycle],
    ] as const
  ).filter((r) => (r[1] !== actions.toggleAssist || assistMoves.length > 0) && (r[1] !== cycle || hasClasses)).map(([label, fn], i) => {
    const b = button(menu, 'gbs-btn', () => {
      sel = i;
      fn();
    });
    b.addEventListener('mouseenter', () => {
      sel = i;
      paintSel();
    });
    return { b, fn: fn as () => void, label: el('span', '', b, label), v: el('span', '', b) };
  });
  let sel = 0;
  const paintSel = () => items.forEach((it, i) => it.b.classList.toggle('gbs-sel', i === sel));

  const endVeil = el('div', 'gbs-veil', root);
  const end = el('div', 'gbs-panel gbs-menu gbs-finish', endVeil);
  const endTitle = el('h2', '', end);
  const endLine = el('p', '', end);
  const times = el('div', 'gbs-times', end);
  const endItems = ([['Retry', actions.restart], ['Keep driving', actions.resume]] as const).map(([label, fn], i) => {
    const b = button(end, 'gbs-btn', () => {
      endSel = i;
      fn();
    });
    b.textContent = label;
    b.addEventListener('mouseenter', () => {
      endSel = i;
      paintEnd();
    });
    return b;
  });
  let endSel = 0;
  const paintEnd = () => endItems.forEach((b, i) => b.classList.toggle('gbs-sel', i === endSel));

  let screen: HudScreen = 'title';
  let callLeft = 0;
  let callTotal = 1;
  let goLeft = 0;
  let hintLeft = 0;
  let tipHint: MoveHint | null = null;
  let tipLeft = 0;
  let tipKey = '';
  let clock = 0;
  let lastStart = -10;
  let lastKind = '';
  let assistHold = 0;
  let hintKey = '';
  let hintSrc: readonly ControlHint[] | null = null;
  let haveHints = false;
  let accName = '';
  let mapClock = 0;

  const callout = (text: string, colour = PALETTE.sail, seconds = tuning.stage.calloutSeconds) => {
    call.textContent = text;
    call.style.color = colour;
    callLeft = callTotal = Math.max(0.1, seconds);
  };

  function fillHints(f: HudFrame): string {
    if (f.device !== hintKey || f.hints !== hintSrc) {
      if (hintKey && f.device !== hintKey) hintLeft = tuning.stage.hintSeconds;
      hintKey = f.device;
      hintSrc = f.hints;
      hints.replaceChildren();
      const list = compactHints(f.hints, f.device);
      for (const h of list) {
        el('span', 'gbs-key', hints, h.key);
        el('span', '', hints, h.label);
      }
      haveHints = list.length > 0;
      accName = (f.hints.find((h) => /accel/i.test(h.action))?.[f.device] ?? 'accelerate').split(' / ')[0];
    }
    return accName;
  }

  function drawTip(f: HudFrame) {
    if (!tipHint || tipKey === f.device) return;
    tipKey = f.device;
    setText(tipTitle, tipHint.title);
    tipText.replaceChildren();
    for (const part of tipHint.text.split(/(\{\w+\})/)) {
      const m = /^\{(\w+)\}$/.exec(part);
      if (!m) {
        tipText.append(part);
        continue;
      }
      const key = f.hints.find((h) => h.action.toLowerCase().includes(m[1]))?.[f.device];
      if (key && key !== '—') el('span', 'gbs-key', tipText, key.split(' / ')[0]);
      else tipText.append(m[1]);
    }
  }

  function span(e: HTMLElement, a: number, b: number, full: number) {
    e.style.left = pct(a / full);
    e.style.width = pct(Math.max(0, b - a) / full);
  }

  function setScreen(s: HudScreen) {
    if (s === 'finish' && screen !== 'finish') {
      endSel = 0;
      paintEnd();
    }
    show(endVeil, s === 'finish');
    if (s === 'pause' && screen !== 'pause') {
      sel = 0;
      paintSel();
    }
    screen = s;
    root.dataset.screen = s;
    show(title, s === 'title');
    show(play, s !== 'title');
    show(veil, s === 'pause');
  }
  setScreen('title');

  return {
    root,
    setScreen,
    setVisible: (v) => show(root, v),
    callout,
    go() {
      goLeft = 1;
    },
    showHints() {
      hintLeft = tuning.stage.hintSeconds;
    },
    menuAdjust(d) {
      if (screen === 'title' || (screen === 'pause' && items[sel]?.fn === cycle)) stepClass(d, false);
    },
    hint(h) {
      tipHint = h;
      tipKey = '';
      tipLeft = tuning.stage.moveHintSeconds;
    },
    get hintBusy() {
      return tipLeft > 0;
    },
    finish(info) {
      endTitle.textContent = info.field > 1 ? `Finished ${info.rank} of ${info.field}` : 'Finished';
      endLine.textContent = info.line;
      times.replaceChildren();
      const best = Math.min(...info.laps);
      info.laps.forEach((t, i) => {
        el('span', '', times, `Lap ${i + 1}${info.laps.length > 1 && t === best ? ' · best' : ''}`);
        el('b', '', times, formatTime(t));
      });
      el('span', 'gbs-total', times, 'Total');
      el('b', 'gbs-total', times, formatTime(info.total));
    },
    menuMove(d) {
      if (screen === 'finish') {
        endSel = (endSel + d + endItems.length) % endItems.length;
        paintEnd();
        return;
      }
      sel = (sel + d + items.length) % items.length;
      paintSel();
    },
    menuActivate() {
      if (screen === 'finish') return endItems[endSel].click();
      items[sel].b.click();
    },
    reset() {
      callLeft = goLeft = tipLeft = assistHold = 0;
      lastStart = -10;
      mapClock = 0;
      hintLeft = tuning.stage.hintSeconds;
    },
    onEvent(e) {
      const start = (kind: string, text: string) => {
        // Rail hops re-enter the same move; announce once.
        if (kind === lastKind && clock - lastStart < 2) return;
        lastKind = kind;
        lastStart = clock;
        callout(text, PALETTE.sail, 1.2);
      };
      switch (e.type) {
        case 'glideStart':
          start('glide', 'Swiftwing out');
          break;
        case 'railStart':
          start('rail', 'Rail grind');
          break;
        case 'wallRideStart':
          start('wall', 'Wall ride');
          break;
        case 'railEnd':
        case 'wallRideEnd':
          lastStart = clock;
          if (e.type === 'wallRideEnd' && e.level === 0) callout('Out of grip. Jump sooner!', PALETTE.coral);
          break;
        case 'glideEnd':
          if (e.level === 1) callout('Clipped a wall', PALETTE.coral);
          break;
        case 'splash':
          if (e.level !== 2 && e.value > 0.4) start('water', 'Splash!');
          break;
        case 'hop':
          if (e.level > 0 && e.source === 'none') callout('Charge jump', tierColour(e.level), 0.8);
          break;
        case 'launch':
          callout('Clean getaway!', PALETTE.beacon);
          break;
        case 'stall':
          callout('Too early. Engine flooded.', PALETTE.coral, 1.8);
          break;
        case 'trick':
          callout('Nice trick!', PALETTE.sail);
          break;
        case 'recoverStart':
          lastKind = 'recover';
          callout("Skip's got you.", PALETTE.beacon, Math.max(1.5, e.value * 0.9));
          break;
        case 'boostStart':
          if (e.source === 'drift') callout(`${TIER_NAMES[e.level - 1] ?? 'Drift'} boost`, tierColour(e.level));
          else if (e.source === 'item') callout('Kopi boost', PALETTE.beacon, 0.9);
          else if (e.source === 'pad') callout('Surge Strip', PALETTE.beacon, 0.9);
          else if (e.source === 'draft') callout('Slipstream boost', PALETTE.sail);
          else if (e.source === 'rail') callout('Rail boost', tierColour(e.level));
          else if (e.source === 'wall') callout('Wall boost', tierColour(e.level));
          else if (e.source === 'glide') callout('Glide boost', PALETTE.sail);
          else if (e.source === 'trick' && e.level > 0) callout(`${TIER_NAMES[e.level - 1] ?? 'Jump'} jump boost`, tierColour(e.level));
          else if (e.source === 'launch' && goLeft <= 0 && lastKind === 'recover') callout('Quick recovery boost', PALETTE.beacon);
          break;
        default:
          break;
      }
    },
    update(f, dt) {
      const t = tuning.stage;
      current = f.nextClass ?? f.speedClass ?? 'standard';
      if (screen === 'title') {
        for (const c of classItems) c.b.classList.toggle('gbs-sel', c.id === current);
        const pad = f.device === 'gamepad';
        setText(note, (pad ? 'Press A to start' : 'Click or press Enter to start') + (hasClasses ? ' · ← → change class' : ''));
        return;
      }
      if (screen === 'finish') return;
      if (screen === 'pause') {
        const ci = items.find((i) => i.fn === cycle);
        if (ci) {
          setText(ci.v, `‹ ${className(current)} ›`);
          setText(items[1].label, current !== (f.speedClass ?? 'standard') ? `Restart in ${className(current)}` : 'Restart');
        }
        setText(items[2].v, f.autoAccel ? 'On' : 'Off');
        if (items[3]) setText(items[3].v, f.assist ? 'On' : 'Off');
        return;
      }
      const k = f.kart;
      clock += dt;
      const accKey = fillHints(f);
      setText(rank, String(f.rank));
      setText(field, `/ ${f.karts.length}`);
      // The counter keeps running past the final lap: this is a practice track.
      setText(lap, f.lap > t.laps ? String(f.lap) : `${f.lap} / ${t.laps}`);
      setText(lapTime, formatTime(f.lapTime));
      setText(best, f.bestLap > 0 ? formatTime(f.bestLap) : '–');
      setText(speed, String(Math.round(Math.abs(k.speed) * 3.6)));
      setText(coins, `${k.coins}/${tuning.coins.max}`);
      // Rails, wall rides and charge jumps charge in ext, one third per tier.
      const moveCharge = k.driftDir === 0 ? (k.ext.moveCharge ?? 0) : 0;
      const moveLevel = k.driftDir === 0 ? Math.min(3, Math.round(k.ext.moveLevel ?? 0)) : 0;
      const moving = moveCharge > 0.001 || moveLevel > 0;
      const charging = k.driftDir !== 0 || moving;
      const cLevel: number = moving ? moveLevel : k.driftLevel;
      const cFrac = moving ? (moveLevel >= 3 ? 1 : Math.max(0, Math.min(1, moveCharge * 3 - moveLevel))) : k.chargeFrac;
      const chargeBoost = !charging && k.boostTime > 0 && k.boostLevel > 0 && (k.boostSource === 'drift' || k.boostSource === 'rail' || k.boostSource === 'wall' || k.boostSource === 'trick');
      const lvl = charging ? cLevel : chargeBoost ? k.boostLevel : 0;
      const drafting = k.drafting || k.draftCharge > 0.02;
      show(draftBar, drafting);
      if (drafting) draftFill.style.transform = `scaleX(${Math.min(1, k.draftCharge).toFixed(3)})`;

      const mode = k.mode === 'glide' ? 'Gliding' : k.mode === 'rail' ? 'Rail' : k.mode === 'wall' ? 'Wall ride' : moving ? 'Charging jump' : k.drafting ? 'In slipstream' : k.onWater && k.mode === 'ground' ? 'On water' : '';
      show(modePill, !!mode);
      if (mode) setText(modePill, mode);
      assistHold = assistLevel(k) > 0.05 ? 0.4 : Math.max(0, assistHold - dt);
      show(assistPill, k.assist);
      if (k.assist) {
        setText(assistPill, assistHold > 0 ? '◆ Assisting' : '◇ Assist on');
        assistPill.classList.toggle('gbs-live', assistHold > 0);
      }

      tipLeft = Math.max(0, tipLeft - dt);
      show(tip, tipLeft > 0);
      if (tipLeft > 0) {
        drawTip(f);
        op(tip, Math.min(tipLeft / 0.5, (t.moveHintSeconds - tipLeft) / 0.25));
      }
      setText(tier, TIER_NAMES[lvl - 1] ?? '');
      if (lvl) tier.style.color = tierColour(lvl);
      sp.style.color = k.boostTime > 0 && k.boostSource !== 'coin' ? PALETTE.channel : '';

      const maxTier = k.assist && !moving ? tuning.drift.assistMaxLevel : 3;
      bars.forEach((b, i) => {
        let fill = 0;
        let col = 'rgba(255,255,255,.6)';
        if (charging) {
          fill = i < cLevel ? 1 : i === cLevel && i < maxTier ? cFrac : 0;
          if (i < cLevel) col = tierColour(i + 1);
          else if (cLevel > 0) col = tierColour(cLevel) + '88';
        } else if (chargeBoost && i < k.boostLevel) {
          fill = k.boostTime / Math.max(0.01, k.boostTotal);
          col = tierColour(k.boostLevel);
        }
        b.style.transform = `scaleX(${fill.toFixed(3)})`;
        b.style.background = col;
      });
      op(charge, charging || chargeBoost ? 1 : 0.4);

      mapClock -= dt;
      if (mapClock <= 0) {
        map.draw(f.karts.map((q) => q.pos));
        mapClock = 1 / 30;
      }

      const counting = f.timeToGo > 0;
      goLeft = Math.max(0, goLeft - dt);
      show(count, counting || goLeft > 0);
      const coached = counting && !f.autoAccel && f.human !== false;
      show(sub, coached);
      const gauged = coached && typeof k.launchHold === 'number';
      show(gauge, gauged);
      if (counting) {
        const n = Math.ceil(f.timeToGo);
        const age = n - f.timeToGo;
        setText(count, n <= 3 ? String(n) : '');
        count.classList.remove('gbs-go');
        count.style.transform = `scale(${(1 + 0.35 * Math.max(0, 1 - age * 5)).toFixed(3)})`;
        const L = tuning.launch;
        const ease = k.cls?.launchEase ?? 0;
        const held = k.launchHold ?? 0;
        // What pressing now would add up to by GO.
        const reach = held + f.timeToGo;
        const now = gauged ? reach >= L.latest && (ease > 0 || reach <= L.stallStart) : f.timeToGo <= Math.min(L.earliest, L.stallStart) && f.timeToGo >= L.latest;
        const q = launchQuality(gauged ? Math.max(held, k.launchCharge) : k.launchCharge, tuning, ease);
        if (gauged) {
          const full = L.stallStart * 1.2;
          const best = ease > 0 ? Math.max(L.latest, L.ideal - (L.ideal - L.perfectFrom) * ease) : L.perfectFrom;
          const top = ease > 0 ? full : L.stallStart;
          span(gOk, L.latest, best, full);
          span(gBest, best, top, full);
          span(gBad, top, full, full);
          gFill.style.width = pct(held / full);
          show(gMark, reach <= full);
          gMark.style.left = pct(reach / full);
        }
        let text = `Jump Start: hold ${accKey} just after 2`;
        let cls = 'gbs-sub';
        if (q < 0) {
          text = '! Too early. Let go!';
          cls += ' gbs-bad';
        } else if (k.launchCharge >= L.latest) {
          text = '✓ Locked in. Keep holding.';
          cls += ' gbs-now';
        } else if (now) {
          text = `» Hold ${accKey} now!`;
          cls += ' gbs-now';
        }
        setText(sub, text);
        if (sub.className !== cls) sub.className = cls;
      } else if (goLeft > 0) {
        setText(count, 'GO!');
        count.classList.add('gbs-go');
        count.style.transform = `scale(${(1 + 0.4 * Math.max(0, (goLeft - 0.8) * 5)).toFixed(3)})`;
      }
      op(count, counting ? 1 : Math.min(1, goLeft * 3));

      callLeft = Math.max(0, callLeft - dt);
      show(call, callLeft > 0);
      if (callLeft > 0) {
        op(call, callLeft / 0.3);
        call.style.transform = `scale(${(1 + 0.2 * Math.max(0, 1 - (callTotal - callLeft) * 6)).toFixed(3)})`;
      }
      show(wrong, f.wrongWay);

      if (!counting) hintLeft = Math.max(0, hintLeft - dt);
      show(hints, haveHints && hintLeft > 0 && f.human !== false);
      op(hints, hintLeft / 1.5);

      show(dbg, !!f.debug);
      if (f.debug) setText(dbg, f.debug);
    },
    dispose() {
      root.remove();
      style.remove();
    },
  };
}
