/** Phone HUD: lays out the race display, holds races in landscape and adapts menus to touch. */
import { Vector3 } from 'three';
import type { GameSystem, WorldContext } from '../../core/world-types';
import { h, toggle } from '../../ui/core/dom';
import type { GameFlow } from '../../ui/core/flow';
import type { Ui } from '../../ui/core/types';
import { PHONE_ORDER } from '../core/services';
import { phoneMode } from './content';
import { phoneHud } from './hooks';
import { PAUSE, planHud, threatAt, touchZones, type Box } from './plan';
import { insets } from './install';
import { canLock, isPortrait, lockEnv, lockLandscape, RotateHold } from './orientation';
import { ROTATE_ART } from './pageStyle';
import { guardSliders } from './slider';

type ShellLike = Ui & { flow: GameFlow };

/** Optional extras of the touch controls. */
interface TouchExtras { visible: boolean; release?(): void }

export default (): GameSystem => {
  const offs: (() => void)[] = [];
  let sync = () => {}, relayout = () => {}, hold: RotateHold | null = null;

  return {
    id: 'phone-hud', order: PHONE_ORDER.hud,
    init(ctx: WorldContext) {
      const ui = (window as unknown as { __ui?: ShellLike }).__ui;
      if (!ui || ui.ctx !== ctx) return;
      const flow = ui.flow, game = ctx.game, root = document.documentElement;
      const ac = new AbortController(), on = { signal: ac.signal };
      offs.push(() => ac.abort());


      // ---------- touch-first device
      if (!ctx.params.raw.has('device')) {
        ui.input.setDevice('touch');
        ui.input.onPadLost = ((was) => () => { ui.input.setDevice('touch'); was(); })(ui.input.onPadLost);
      }

      // ---------- rotate prompt
      const env = lockEnv(), lockable = canLock(env);
      const portrait = () => isPortrait(innerWidth, innerHeight);
      const copy = h('p.ph-rot-copy'), kick = h('p.ph-rot-kick');
      const hint = h('p.ph-rot-hint', null, 'If nothing happens, turn off rotation lock.');
      const lockBtn = h('button', { type: 'button', onclick: () => void lockLandscape(lockEnv()) }, 'Go fullscreen');
      const backBtn = h('button.alt', { type: 'button', onclick: () => hold?.cancel(portrait()) }, 'Back');
      lockBtn.hidden = !lockable;
      const rot = h('div.ph-rot', { role: 'alertdialog', 'aria-modal': 'true', 'aria-label': 'Rotate your phone' },
        h('div.ph-rot-art', { html: ROTATE_ART }), kick, h('h1', null, h('span', null, 'Rotate'), h('span', null, 'your phone')), copy, hint, h('div.ph-rot-acts', null, lockBtn, backBtn));
      document.body.appendChild(rot);
      offs.push(() => { rot.remove(); root.classList.remove('ph-held'); });

      const hd = (hold = new RotateHold({
        racing: () => !!ctx.race && ctx.params.hud,
        loading: () => ui.top === 'loading',
        paused: () => game.paused,
        pause: (p) => game.pause(p),
        menuOpen: () => !!ui.top && ui.top !== 'results' && ui.top !== 'standings',
      }, (shown, asking) => {
        toggle(rot, 'on', shown); toggle(root, 'ph-held', shown);
        if (shown) (ctx.services.get('phoneTouch') as TouchExtras | undefined)?.release?.();
        backBtn.hidden = !asking;
        kick.textContent = asking ? 'Grid is waiting' : 'Race paused';
        copy.textContent = asking ? 'Straits Rush races sideways. Turn your phone to start.' : 'Straits Rush races sideways. Turn your phone to carry on.';
      }));
      sync = () => hd.sync(portrait());

      // Launches wait for landscape. City modes never start.
      const gate = <A extends unknown[]>(fn: (...a: A) => Promise<void>) => async (...a: A) => {
        if (portrait() && !(await hd.whenLandscape(true))) return;
        return fn.apply(flow, a);
      };
      const launch = gate(flow.launch);
      flow.launch = (p) => { if (!phoneMode(ui.catalog.mode(p?.mode ?? flow.sel.mode).mode)) { if (p) p = { ...p, mode: 'race' }; else flow.setSel({ mode: 'race' }); } return launch(p); };
      flow.resumeCup = gate(flow.resumeCup);
      flow.next = gate(flow.next);
      flow.travel = async () => {};
      flow.returnToRoam = async () => flow.quit();

      // ---------- fullscreen on the first tap
      if (lockable) {
        const first = (e: Event) => {
          if (!e.isTrusted || (e instanceof PointerEvent && e.pointerType === 'mouse')) return;
          removeEventListener('pointerup', first, true);
          void lockLandscape(lockEnv());
        };
        addEventListener('pointerup', first, { capture: true, signal: ac.signal });
      }

      // ---------- HUD layout
      const probe = h('div', { style: 'position:fixed;visibility:hidden;pointer-events:none;padding:var(--phone-safe-t,0px) var(--phone-safe-r,0px) var(--phone-safe-b,0px) var(--phone-safe-l,0px)' });
      document.body.appendChild(probe);
      offs.push(() => probe.remove());
      const touch = () => ctx.services.get('phoneTouch') as TouchExtras | undefined;
      const set = (k: string, v: number) => ui.root.style.setProperty(k, `${v.toFixed(1)}px`);
      const put = (n: string, b: Box) => { set(`--ph-${n}-x`, b.x); set(`--ph-${n}-y`, b.y); set(`--ph-${n}-w`, b.w); };
      let spec = PAUSE, seen = '', lastPause: Box | null = null, leftW = 0, k = 0;
      const place = () => {
        const w = innerWidth, hh = innerHeight;
        if (isPortrait(w, hh)) return;
        const t = touch();
        if (t?.visible) {
          const r = ui.root.querySelector('[data-touch="pause"]')?.getBoundingClientRect();
          if (r && r.width > 0) lastPause = { x: r.left, y: r.top, w: r.width, h: r.height };
        }
        const pause = lastPause ?? touchZones(w, hh, insets, spec).pause;
        // While the controls are in charge their item button shows the held item.
        const owned = !!t && root.classList.contains('pt-on');
        // Long labels such as "Final stretch" widen the left cluster.
        const lw = k ? (ui.hudRoot.querySelector<HTMLElement>('.ph-left')?.offsetWidth ?? 0) / k : 0;
        if (lw > 0 && Math.abs(lw - leftW) > 6) leftW = Math.ceil(lw / 8) * 8;
        const sig = `${w},${hh},${leftW},${owned},${Math.round(pause.x)},${Math.round(pause.y)}`;
        if (sig === seen) return;
        seen = sig;
        const P = planHud(w, hh, insets, pause, leftW);
        k = P.k;
        const low = P.midTop && !owned && P.item.y === P.mid.y;
        toggle(ui.root, 'ph-midtop', P.midTop && !low);
        toggle(ui.root, 'ph-tight', P.tight);
        ui.root.style.setProperty('--k', `${P.k.toFixed(3)}px`);
        put('left', P.left); put('map', P.map); put('speed', P.speed); put('item', P.item); put('calls', P.calls);
        put('mid', low ? { ...P.mid, y: P.calls.y } : P.mid);
        set('--ph-col', 70 * P.k);
        set('--ph-fx-x', !owned && P.item.y > P.speed.y ? P.item.x - 6 * P.k : P.fx.x + P.fx.w); set('--ph-fx-y', P.fx.y);
      };
      relayout = () => {
        const cs = getComputedStyle(probe), px = (v: string) => parseFloat(v) || 0;
        insets.t = px(cs.paddingTop); insets.r = px(cs.paddingRight); insets.b = px(cs.paddingBottom); insets.l = px(cs.paddingLeft);
        spec = { size: px(cs.getPropertyValue('--phone-pause-size')) || PAUSE.size, right: cs.getPropertyValue('--phone-pause-r').trim() ? px(cs.getPropertyValue('--phone-pause-r')) : PAUSE.right };
        lastPause = null; seen = '';
        place();
      };
      relayout();

      const at = new Vector3();
      let drawn: Box[] = [];
      const measureControls = () => {
        drawn = [];
        if (!touch()?.visible) return;
        for (const e of ui.root.querySelectorAll<HTMLElement>('[data-touch]:not([data-touch="steer"]),[data-touch="steer"] > :first-child')) {
          const r = e.getBoundingClientRect();
          if (r.width > 0 && r.width < innerWidth * 0.4) drawn.push({ x: r.left, y: r.top, w: r.width, h: r.height });
        }
      };
      phoneHud.threat = (w, hh, side, lift) => {
        const r = ctx.race, p = r?.pose(r.focus)?.pos;
        if (!p) return threatAt(w, hh, side, lift, undefined, drawn);
        at.set(p.x, p.y + 0.6, p.z).project(ctx.camera);
        return threatAt(w, hh, side, lift, at.z < 1 ? [(at.x * 0.5 + 0.5) * w, (0.5 - at.y * 0.5) * hh] : undefined, drawn);
      };
      offs.push(() => { phoneHud.threat = undefined; });
      guardSliders(ui.root, ac.signal);

      // Position and lap share one row.
      const group = () => {
        const fh = ui.hudRoot.querySelector('.fh');
        if (!fh || fh.querySelector('.ph-left')) return;
        const pos = fh.querySelector('.fh-pos'), lap = fh.querySelector('.fh-lap');
        if (pos && lap) fh.appendChild(h('div.ph-left', null, pos, lap));
      };
      const own = new MutationObserver(place);
      own.observe(root, { attributes: true, attributeFilter: ['class'] });
      offs.push(() => own.disconnect());
      const mo = new MutationObserver(group);
      mo.observe(ui.hudRoot, { childList: true });
      group();
      offs.push(() => mo.disconnect());

      // ---------- menus
      const dress = () => {
        for (const wrap of ui.root.querySelectorAll<HTMLElement>('.sr-screen')) {
          const steps = wrap.querySelector('.im-driver .im-steps');
          if (steps && !steps.querySelector('.ph-back')) steps.prepend(h('button.ph-back', { type: 'button', tabindex: '-1', 'aria-label': 'Back', onclick: (e: Event) => { e.stopPropagation(); ui.input.emit('back'); } }, h('i', { 'aria-hidden': 'true' }, '‹'), 'Back'));
        }
      };
      const screens = ui.root.querySelector('.sr-screens');
      const so = new MutationObserver(dress);
      if (screens) so.observe(screens, { childList: true, subtree: false });
      offs.push(() => so.disconnect());
      offs.push(ui.on('screen', () => { dress(); sync(); }));
      dress();

      // A tap on the finish card skips ahead to the results.
      addEventListener('click', () => { if (flow.finishing && !ui.top) flow.skip(); }, on);

      const resized = () => { relayout(); sync(); };
      addEventListener('resize', resized, on);
      screen.orientation?.addEventListener?.('change', () => setTimeout(resized, 60), on);
      // Catches late mounts and controls that appear after the countdown.
      const timer = setInterval(() => { sync(); if (ctx.race) { place(); measureControls(); } if (ui.top) dress(); }, 250);
      offs.push(() => clearInterval(timer));
      offs.push(ctx.events.on('pause', ({ paused }) => { if (!paused && hd.shown) queueMicrotask(sync); }));
      sync();
    },
    onRaceStart() { relayout(); sync(); queueMicrotask(relayout); },
    onRaceEnd() { hold?.forget(); queueMicrotask(sync); },
    update() { if (hold?.shown) sync(); },
    dispose() { for (const f of offs.splice(0)) f(); hold = null; },
  };
};
