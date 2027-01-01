import { Vector3 } from 'three';
import { isMobileDevice, type NavLike } from '../../core/browser';
import type { GameSystem, RaceSession, WorldContext } from '../../core/world-types';
import type { InputSource, TouchPort } from '../../input/types';
import { tuning } from '../../sim/kart/tuning';
import type { KartInput } from '../../sim/kart/types';
import type { Settings } from '../../ui/core/settings';
import { itemSvg } from '../../ui/brand';
import type { Catalog } from '../../ui/core/catalog';
import { load, save } from '../../ui/core/storage';
import { PHONE_ORDER, type PhoneTouch } from '../core/services';
import { isTrial, scopeAssist } from './defaults';
import { Coach, type Lesson, type LessonState } from './coach';
import { driveView, TouchDrive, type DrivePrefs, type TouchButton } from './model';
import { bendAhead, kartRead, playerOf, readKart } from './read';
import { bindShell, findShell, requestPause, type ShellLike } from './shell';
import { TouchView } from './view';

/** What `phoneTouch` offers beyond the shared contract. */
export interface PhoneTouchControls extends PhoneTouch {
  /** Release every held control. */
  release(): void;
  /** Hide the controls regardless of race state. */
  setHidden(on: boolean): void;
  /** Current touch steering, + left. */
  readonly steer: number;
}

interface UiLike { readonly capturing?: boolean; readonly screen?: string | null; readonly ending?: boolean; readonly device?: string }
const SEEN = 'phone.touch.coach';
const NONE: LessonState = {}, OFF: LessonState = { done: true };

export default function touchSystem(): GameSystem {
  let ctx: WorldContext;
  let race: RaceSession | null = null;
  let src: InputSource | undefined, port: TouchPort | undefined;
  let ui: TouchView | null = null, shell: ShellLike | null = null, unbind = () => {}, coach: Coach;
  const drive = new TouchDrive(), view = driveView(), read = kartRead();
  const prefs: DrivePrefs = { autoAccel: true, focused: true, sensitivity: 1, invertPitch: false };
  const look = { autoAccel: true, invert: false, contrast: false, safe: false, calm: false, kx: 0, ky: 0 };
  const at = new Vector3();
  let coaching = true, bendT = 0;
  let visible = false, hidden = false, parked = false, fallbackAuto = true, buzzAt = 0, revealed = false, owned = false;
  const offs: (() => void)[] = [];

  const settings = () => ctx.services.get<Settings>('uiSettings');
  const menu = () => ctx.services.get<UiLike>('ui');

  const service: PhoneTouchControls = {
    get visible() { return visible; },
    get steer() { return drive.steer; },
    get autoAccel() { return src ? src.autoAccel : fallbackAuto; },
    set autoAccel(on: boolean) { fallbackAuto = !!on; if (src) src.autoAccel = !!on; },
    release: () => release(),
    setHidden(on) { hidden = on; sync(); },
  };

  function release() { if (ui) ui.releaseAll(); else drive.releaseAll(); }
  function buzz(ms: number) {
    if (!port?.rumble || !navigator.vibrate || navigator.userActivation?.hasBeenActive === false) return;
    const t = performance.now();
    if (t - buzzAt < 80) return;
    buzzAt = t;
    try { navigator.vibrate(ms); } catch { /* unsupported */ }
  }

  function wanted(): boolean {
    if (!race || hidden || parked || ctx.race !== race) return false;
    const g = ctx.game, m = menu();
    if (g.paused || g.traversal || !ctx.params.hud || m?.capturing || m?.screen || m?.ending) return false;
    const k = playerOf(race.sim);
    if (!k || race.sim.karts[race.focus] !== k) return false;
    readKart(race.sim, k, view, read);
    if (read.done || view.phase === 'intro') return false;
    if (!revealed) {
      // Stay out of the way of the opening camera sweep.
      const cam = ctx.services.get<{ shot?: string; shotProgress?: number }>('cameraFx');
      if (view.phase === 'countdown' && view.countdown > 1 && cam?.shot === 'intro' && (cam.shotProgress ?? 0) < tuning.feelHud.sweepRevealAt) return false;
      if (view.phase !== 'countdown' || view.countdown <= 1 || cam?.shot === 'intro' || ui?.active) revealed = true;
    }
    return true;
  }
  function sync() {
    const on = wanted();
    if (on === visible) return;
    visible = on;
    ui?.show(on);
    if (!on) drive.releaseAll();
  }

  function feed(out: KartInput, dt: number) {
    if (!race) return;
    sync();
    if (!visible) return;
    prefs.autoAccel = service.autoAccel; prefs.focused = port!.focused; prefs.sensitivity = port!.sensitivity; prefs.invertPitch = port!.invertPitch;
    drive.feed(out, dt, view, prefs);
  }

  const icons = new Map<string, string>();
  function art(id: string) { let s = icons.get(id); if (!s) icons.set(id, (s = itemSvg(id, shell?.catalog, 1))); return s; }

  function touched(w: TouchButton | 'steer') {
    if (w === 'item' && read.item && !read.rolling) coach.finish('item');
    if (w === 'drift' && view.canTrick) coach.finish('trick');
    else if (w === 'drift' && view.mode === 'glide' && Math.abs(drive.steer) > 0.4) coach.finish('shift');
    if (w !== 'steer') buzz(8);
  }

  return {
    id: 'phone-touch',
    order: PHONE_ORDER.touch,
    inSandbox: false,
    init(c) {
      ctx = c;
      src = c.services.get<InputSource>('kartInput');
      port = src?.touch;
      if (port) { port.feed = feed; port.onRelease = release; }
      c.services.provide('phoneTouch', service);

      shell = findShell();
      if (shell) unbind = bindShell(shell);
      const real = isMobileDevice(navigator as NavLike);
      if (shell && real && !c.params.raw.has('device')) shell.input.setDevice('touch');

      const flag = c.params.raw.get('touchHints');
      const kept = flag === '1' || flag === '0' ? {} : load<Partial<Record<Lesson, LessonState>>>(SEEN, {}) ?? {};
      coach = new Coach({
        get: (l) => (flag === '0' ? OFF : kept[l] ?? NONE),
        put: (l, st) => { kept[l] = st; save(SEEN, kept); },
      }, (at, tag, text) => ui?.hint(at, tag, text));

      const host = shell?.root ?? c.ui;
      ui = new TouchView(host, shell ? shell.hudRoot.nextSibling : null, { drive, view, touched, art, pause: () => { release(); requestPause(c, shell); sync(); } });

      offs.push(c.events.on('pause', ({ paused }) => { if (paused) release(); sync(); }));
      offs.push((c.events as any).on('ui:screen', () => sync()));
      // A gamepad in use puts the touch controls away until the glass is touched again.
      const ac = new AbortController();
      addEventListener('pointerdown', (e) => { if (parked && e.pointerType !== 'mouse') { parked = false; sync(); } }, { capture: true, signal: ac.signal });
      offs.push(() => ac.abort());
    },
    onRaceStart(r) {
      race = r; revealed = false; parked = false;
      drive.reset(); coach.reset(); ui?.reset(); coaching = coach.busy; bendT = 0; view.bend = 0;
      const k = playerOf(r.sim), s = settings(), trial = isTrial(r.sim.config.mode);
      owned = !!k && !hidden; document.documentElement.classList.toggle('pt-on', owned);
      if (shell) scopeAssist(shell.settings, trial);
      const fromMenu = !!shell?.flow.fromMenu;
      if (!fromMenu) {
        service.autoAccel = s ? s.cruiseThrottle !== false : true;
        // Races opened straight from the address carry no assist choice.
        if (k && !trial && !r.sim.config.racers?.[k.id]) k.assist = s ? !!s.steerAssist : true;
      }
      r.on((e) => {
        if (!visible || !('kart' in e) || e.kart !== r.focus) return;
        if (e.type === 'driftLevel') buzz(14);
        else if (e.type === 'hit' && !e.blocked) buzz(40);
        else if (e.type === 'boost' && e.source === 'drift') buzz(22);
      });
    },
    onRaceEnd() {
      race = null; sync(); drive.reset(); ui?.reset(); icons.clear();
    },
    lateUpdate(f) {
      if (!race || !ui) return;
      if (!parked && src?.device === 'gamepad' && menu()?.device === 'gamepad' && !ui.active) parked = true;
      // The HUD leaves the held item to these controls while this class is set.
      const own = !hidden && !parked && race.sim.karts[race.focus]?.kind === 'player';
      if (own !== owned) { owned = own; document.documentElement.classList.toggle('pt-on', own); }
      sync();
      if (!visible) return;
      const s = settings();
      look.autoAccel = service.autoAccel; look.invert = !!s?.invertPitch; look.contrast = !!s?.highContrast; look.safe = !!s?.colorSafe; look.calm = !!s?.reducedMotion;
      if (coaching) {
        const k = race.sim.karts[race.focus];
        if ((bendT -= f.dt) <= 0) { bendT = 0.2; view.bend = coach.wants('drift') ? bendAhead(race.sim, k) : 0; coaching = coach.busy; }
        if (drive.aimed) { drive.aimed = false; coach.finish('aim'); }
        coach.step(f.dt, view, !!read.item && !read.rolling, look.autoAccel, drive.steer, drive.pitch, look.invert);
      }
      if (view.driftDir) {
        // Just behind the rear wheels on screen.
        const p = race.pose(race.focus).pos, cam = ctx.camera, e = cam.matrixWorld.elements;
        const n = Math.hypot(e[8], e[10]) || 1;
        at.set(p.x + (e[8] / n) * 1.1, p.y, p.z + (e[10] / n) * 1.1).project(cam);
        look.kx = (at.x * 0.5 + 0.5) * innerWidth; look.ky = (0.5 - at.y * 0.5) * innerHeight + 10;
      }
      ui.frame(f.dt, read, look);
    },
    onResize() { ui?.resized(); },
    dispose() {
      for (const off of offs.splice(0)) off();
      unbind();
      if (port) { port.feed = null; port.onRelease = null; }
      ui?.dispose(); ui = null;
      document.documentElement.classList.remove('pt-on');
    },
  };
}
