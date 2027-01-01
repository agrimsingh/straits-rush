import { isPhone } from '../phone/mode';
import { tuning } from '../sim/kart/tuning';
import { neutralInput, type KartInput, type KartMode } from '../sim/kart/types';
import { BINDING_PRESETS, DEFAULT_BINDINGS, FREEROAM_RESERVED_PAD, buildHints, isMeta, type Binding, type Bindings, type DriveAction, type InputAction } from './bindings';
import { Axis, Digital, isEditableTarget } from './controls';
import { PadSlots, Rumble, browserPads, buttonDown, type PadLike } from './gamepad';
import { DriftKeys, clamp01, rampAxis, shapeStick } from './shaping';
import type { ControlHint, InputDevice, InputSettings, InputSource, KartContext, MetaAction, TouchPort } from './types';

export * from './types';
export * from './bindings';

type Listener = (e: KeyLike) => void;
interface EventSource {
  addEventListener(type: string, fn: (e: Event) => void): void;
  removeEventListener(type: string, fn: (e: Event) => void): void;
}

interface KeyLike {
  code: string;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  target?: unknown;
  preventDefault?(): void;
}

export interface InputOptions {
  bindings?: Bindings;
  /** Injection points for tests. Defaults come from `window` and `navigator` when present. */
  target?: EventSource | null;
  getGamepads?: () => readonly (PadLike | null)[];
  now?: () => number;
}

const DRIVE_ACTIONS: readonly DriveAction[] = [
  'accelerate', 'brake', 'steerLeft', 'steerRight', 'pitchForward', 'pitchBack',
  'softSteer', 'drift', 'useItem', 'lookBack', 'recover',
];

function makeControls(): Record<DriveAction, Digital> {
  const c = {} as Record<DriveAction, Digital>;
  for (const a of DRIVE_ACTIONS) c[a] = new Digital();
  return c;
}

// Instances sharing a pad provider share one slot assignment.
let browserSlots: PadSlots | null = null;
const injectedSlots = new WeakMap<object, PadSlots>();
function slotsFor(provider?: () => readonly (PadLike | null)[]): PadSlots {
  if (!provider) return (browserSlots ??= new PadSlots(browserPads));
  let s = injectedSlots.get(provider);
  if (!s) injectedSlots.set(provider, (s = new PadSlots(provider)));
  return s;
}

function indexBindings<K>(b: Bindings, pick: (x: Binding) => readonly K[]): Map<K, Binding[]> {
  const m = new Map<K, Binding[]>();
  for (const x of b.actions) for (const k of pick(x)) m.set(k, [...(m.get(k) ?? []), x]);
  return m;
}

const activeIn = (b: Binding, enabled: boolean) => !b.when || (b.when === 'drive') === enabled;
const num = (v: unknown, lo: number, hi: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : undefined;

const pick = (a: number, b: number) => (Math.abs(a) >= Math.abs(b) ? a : b);

class PlayerInput implements InputSource {
  readonly hints: readonly ControlHint[];
  lookBack = false;
  device: InputDevice;
  autoAccel = false;
  readonly touch?: TouchPort;

  private enabled = true;
  private disposed = false;
  private focused = true;
  private actions: MetaAction[] = [];
  private order = 0;

  private readonly keys: Map<string, Binding[]>;
  private readonly padMap: Map<number, Binding[]>;
  private readonly driftKeys = new DriftKeys();
  private readonly padDriftKeys = new DriftKeys();
  private inDrift = false;
  private driftWas = false;
  private sensitivity = 1;
  private deadzone: number | undefined;
  private rumbleOn = true;
  private invertPitch = false;
  private freeRoam = false;
  private readonly kb = makeControls();
  private readonly gp = makeControls();
  private readonly downKeys = new Set<string>();
  private readonly steerAxis: Axis;
  private readonly pitchAxis: Axis;
  private readonly padSteer: Axis;
  private readonly padPitch: Axis;
  private readonly stick = { steer: 0, pitch: 0 };
  private recoverTime = 0;

  private pad: PadLike | null = null;
  private padIndex = -1;
  private padPrev = new Set<number>();
  private readonly gpDown = {} as Record<DriveAction, boolean>;
  /** Buttons held across a (re)enable or reconnect that stay ignored until released. */
  private padBlocked = new Set<number>();
  private readonly rumbler = new Rumble();

  /** Whether keyboard pitch shares keys with accelerate / brake, as in the default layout. */
  private readonly sharedFwd: boolean;
  private readonly sharedBack: boolean;
  private fwdHeld = 0;
  private mode: KartMode | null = null;
  /** Keyboard accelerate held since before a glide started does not pitch. */
  private staleGlideKey = false;

  private readonly slots: PadSlots;
  private readonly bindings: Bindings;
  private readonly now: () => number;
  private readonly unlisten: (() => void)[] = [];

  constructor(private readonly slot: number, o: InputOptions) {
    this.bindings = o.bindings ?? DEFAULT_BINDINGS;
    this.hints = buildHints(this.bindings);
    const keysOf = (a: InputAction) => this.bindings.actions.filter((x) => x.action === a).flatMap((x) => x.keys);
    this.sharedFwd = keysOf('pitchForward').some((k) => keysOf('accelerate').includes(k));
    this.sharedBack = keysOf('pitchBack').some((k) => keysOf('brake').includes(k));
    this.keys = indexBindings(this.bindings, (x) => x.keys);
    this.padMap = indexBindings(this.bindings, (x) => x.pad);
    this.slots = slotsFor(o.getGamepads);
    this.now = o.now ?? (() => (typeof performance !== 'undefined' ? performance.now() : 0));
    this.steerAxis = new Axis(this.kb.steerLeft, this.kb.steerRight);
    this.pitchAxis = new Axis(this.kb.pitchForward, this.kb.pitchBack);
    this.padSteer = new Axis(this.gp.steerLeft, this.gp.steerRight);
    this.padPitch = new Axis(this.gp.pitchForward, this.gp.pitchBack);

    this.pollPad();
    this.device = this.pad || slot > 0 ? 'gamepad' : 'keyboard';
    if (slot === 0 && isPhone()) {
      const self = this;
      this.touch = {
        feed: null, onRelease: null,
        get focused() { return self.focused; },
        get sensitivity() { return self.sensitivity; },
        get invertPitch() { return self.invertPitch; },
        get rumble() { return self.rumbleOn; },
        action: (a) => this.emit(a),
      };
    }

    const target = o.target !== undefined ? o.target : typeof window !== 'undefined' ? window : null;
    if (target) {
      const on = (src: EventSource, type: string, fn: Listener) => {
        const l = (e: Event) => fn(e as KeyboardEvent);
        src.addEventListener(type, l);
        this.unlisten.push(() => src.removeEventListener(type, l));
      };
      if (slot === 0) {
        on(target, 'keydown', (e) => this.onKeyDown(e));
        on(target, 'keyup', (e) => this.onKeyUp(e));
      }
      on(target, 'blur', () => this.onBlur());
      on(target, 'focus', () => (this.focused = true));
      on(target, 'pointerdown', () => (this.focused = true));
      on(target, 'gamepadconnected', () => this.pollPad());
      on(target, 'gamepaddisconnected', () => this.pollPad());
      if (o.target === undefined && typeof document !== 'undefined') {
        on(document, 'visibilitychange', () => (document.hidden ? this.onBlur() : (this.focused = true)));
      }
    }
  }

  // ------------------------------------------------------------ events

  private emit(a: MetaAction): void {
    if (a === 'toggleAutoAccel') this.autoAccel = !this.autoAccel;
    // Bound the queue for consumers that never poll.
    if (this.actions.length < 32) this.actions.push(a);
  }

  private onKeyDown(e: KeyLike): void {
    this.focused = true;
    // macOS drops keyup events while Cmd is held.
    if (e.metaKey) this.releaseKeys();
    if (e.ctrlKey || e.metaKey || e.altKey || isEditableTarget(e)) return;
    const bound = this.keys.get(e.code);
    if (!bound) return;
    if (this.enabled) e.preventDefault?.();
    if (e.repeat || this.downKeys.has(e.code)) return;
    this.downKeys.add(e.code);
    this.device = 'keyboard';
    for (const b of bound) {
      if (!activeIn(b, this.enabled)) continue;
      if (isMeta(b.action)) this.emit(b.action);
      else if (this.enabled) this.kb[b.action].press(++this.order);
    }
  }

  private onKeyUp(e: KeyLike): void {
    if (!this.downKeys.delete(e.code)) return;
    const bound = this.keys.get(e.code) ?? [];
    if (this.enabled && !isEditableTarget(e)) e.preventDefault?.();
    for (const { action: a } of bound) {
      if (isMeta(a)) continue;
      let other = false;
      for (const k of this.downKeys) if (this.keys.get(k)?.some((b) => b.action === a)) other = true;
      if (!other) this.kb[a].release();
    }
  }

  private releaseKeys(): void {
    this.downKeys.clear();
    for (const a of DRIVE_ACTIONS) this.kb[a].reset();
    this.steerAxis.value = this.pitchAxis.value = 0;
    this.staleGlideKey = false;
  }

  private releaseAll(): void {
    this.releaseKeys();
    for (const a of DRIVE_ACTIONS) this.gp[a].reset();
    this.padSteer.value = this.padPitch.value = 0;
    this.stick.steer = this.stick.pitch = 0;
    this.recoverTime = 0;
    this.lookBack = false;
    this.touch?.onRelease?.();
  }

  private onBlur(): void {
    this.focused = false;
    this.releaseAll();
    this.rumbler.stop(this.pad);
  }

  // ------------------------------------------------------------ gamepad

  private pollPad(): void {
    if (this.disposed) return;
    const t = tuning.input;
    const pad = this.slots.get(this.slot);
    if (!pad) {
      if (this.pad) this.dropPad();
      return;
    }
    if (this.pad && pad.index !== this.padIndex) this.dropPad();
    const fresh = !this.pad;
    this.pad = pad;
    this.padIndex = pad.index;
    if (fresh) this.device = 'gamepad';

    for (const [i, bound] of this.padMap) {
      const down = buttonDown(pad, i, t.triggerThreshold);
      const was = this.padPrev.has(i);
      if (down === was) continue;
      if (down) {
        this.padPrev.add(i);
        this.device = 'gamepad';
        this.focused = true;
        if (!this.reserved(i)) for (const b of bound) if (isMeta(b.action) && activeIn(b, this.enabled)) this.emit(b.action);
      } else {
        this.padPrev.delete(i);
        this.padBlocked.delete(i);
      }
    }

    if (!this.enabled) return;
    for (const a of DRIVE_ACTIONS) this.gpDown[a] = false;
    for (const i of this.padPrev) {
      if (this.padBlocked.has(i) || this.reserved(i)) continue;
      for (const b of this.padMap.get(i) ?? []) if (!isMeta(b.action) && activeIn(b, true)) this.gpDown[b.action] = true;
    }
    for (const a of DRIVE_ACTIONS) {
      if (this.gpDown[a]) this.gp[a].press(++this.order);
      else this.gp[a].release();
    }

    const ax = pad.axes[this.bindings.stickX] ?? 0;
    const ay = pad.axes[this.bindings.stickY] ?? 0;
    const prev = Math.max(Math.abs(this.stick.steer), Math.abs(this.stick.pitch));
    shapeStick(ax, ay, t, this.stick, this.deadzone ?? t.deadzone, this.sensitivity);
    const cur = Math.max(Math.abs(this.stick.steer), Math.abs(this.stick.pitch));
    // Only a fresh push claims the device, so a drifting stick can't steal it from the keyboard.
    if (cur >= t.deviceSwitchStick && prev < t.deviceSwitchStick) {
      this.device = 'gamepad';
      this.focused = true;
    }
  }

  private reserved(i: number): boolean {
    return this.freeRoam && FREEROAM_RESERVED_PAD.includes(i);
  }

  private dropPad(): void {
    this.pad = null;
    this.padIndex = -1;
    this.padPrev.clear();
    this.padBlocked.clear();
    for (const a of DRIVE_ACTIONS) this.gp[a].reset();
    this.padSteer.value = this.padPitch.value = 0;
    this.stick.steer = this.stick.pitch = 0;
    this.rumbler.stop(null);
    if (this.slot === 0) this.device = 'keyboard';
  }

  // ------------------------------------------------------------ InputSource

  syncKart(kart: Readonly<KartContext>): void {
    if (kart.mode === 'glide' && this.mode !== 'glide') this.staleGlideKey = this.kb.accelerate.held;
    this.mode = kart.mode;
    const inDrift = !!kart.driftDir;
    if (inDrift && !this.inDrift) {
      this.driftKeys.enter(this.steerAxis.value, kart.driftDir ?? 0);
      this.padDriftKeys.enter(this.padSteer.value, kart.driftDir ?? 0);
    }
    this.inDrift = inDrift;
  }

  applySettings(s: InputSettings): void {
    this.sensitivity = num(s.steerSensitivity, 0.5, 1.5) ?? 1;
    this.deadzone = num(s.deadzone, 0, 0.5);
    this.invertPitch = s.invertPitch === true;
    const rumble = s.rumble !== false;
    if (this.rumbleOn && !rumble) this.rumbler.stop(this.pad);
    this.rumbleOn = rumble;
  }

  setFreeRoam(on: boolean): void {
    this.freeRoam = on;
  }

  sample(dt: number): KartInput {
    const out = neutralInput();
    this.pollPad();
    if (!this.enabled || this.disposed) return out;
    const t = tuning.input;
    const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 0;
    const { kb, gp } = this;

    let accel = kb.accelerate.take();
    let brake = kb.brake.take();
    const padAccel = gp.accelerate.take();
    const padBrake = gp.brake.take();

    // Evaluate both sides: `||` would leave the other latch pending.
    const kbDrift = kb.drift.take(true);
    const gpDrift = gp.drift.take(true);
    out.drift = kbDrift || gpDrift;
    const kbItem = kb.useItem.take(true);
    const gpItem = gp.useItem.take(true);
    out.useItem = kbItem || gpItem;
    const kbLook = kb.lookBack.take();
    const gpLook = gp.lookBack.take();
    this.lookBack = kbLook || gpLook;

    const kbRec = kb.recover.held;
    const gpRec = gp.recover.held;
    this.recoverTime = kbRec || gpRec ? this.recoverTime + step : 0;
    out.recover = this.recoverTime > 0 && this.recoverTime >= (gpRec ? t.recoverHoldPad : t.recoverHoldKey);

    const drifting = out.drift;
    const up = drifting ? t.keyDriftRampUp : t.keyRampUp;
    const kick = drifting ? t.keyDriftKick : t.keyKick;
    const scale = kb.softSteer.held ? (drifting ? t.softSteerDrift : t.softSteer) : 1;
    const sens = this.sensitivity;
    const hopStart = drifting && !this.driftWas && this.mode !== 'glide';
    this.driftWas = drifting;
    const ramp = (axis: Axis, s: number, soft: boolean, eased: DriftKeys) => {
      const d = axis.direction();
      // The hop takes its drift direction from this sample, so drop steering left over from a key already released.
      if (hopStart && axis.value * d <= 0) axis.value = 0;
      if (this.inDrift && drifting) return (axis.value = eased.step(d, step * sens, soft, t));
      return (axis.value = rampAxis(axis.value, d * clamp01(s), step, up * sens, t.keyRampDown, t.keyRampReverse, kick));
    };
    const rampPitch = (axis: Axis, dir: number) =>
      (axis.value = rampAxis(axis.value, dir, step, t.keyPitchRamp, t.keyRampDown, t.keyRampReverse, 0));
    out.steer = pick(ramp(this.steerAxis, scale, kb.softSteer.held, this.driftKeys), pick(ramp(this.padSteer, 1, false, this.padDriftKeys), this.stick.steer));

    let kPitch = this.pitchAxis.direction();
    const pPitch = this.padPitch.direction();

    // Keys held for cruising must not turn every throw into a forward throw.
    this.fwdHeld = kb.pitchForward.held ? this.fwdHeld + step : 0;
    const cruising = this.sharedFwd && !this.autoAccel && this.fwdHeld > t.itemAimTapWindow;
    const kAim = kPitch > 0 && cruising ? 0 : kPitch;
    const { steer: sx, pitch: sy } = this.stick;
    const sAim = Math.abs(sy) >= Math.max(t.itemAimThreshold, Math.abs(sx)) && sy !== 0 ? (sy > 0 ? 1 : -1) : 0;
    out.itemAim = kAim || pPitch || sAim;

    if (!kb.accelerate.held) this.staleGlideKey = false;
    if (this.mode !== null && (kPitch > 0 ? this.sharedFwd : this.sharedBack)) {
      if (this.mode !== 'glide' || (kPitch > 0 && this.staleGlideKey)) kPitch = 0;
    }
    if (this.mode === 'glide' && this.sharedBack) brake = false;
    // W/S pitch during a glide, so keyboard throttle latches on.
    if (this.mode === 'glide' && t.glideThrottle && this.sharedFwd && this.device === 'keyboard' && this.focused) accel = true;
    out.pitch = pick(rampPitch(this.pitchAxis, kPitch), pick(rampPitch(this.padPitch, pPitch), this.stick.pitch));
    if (this.invertPitch && out.pitch !== 0) out.pitch = -out.pitch;

    out.brake = brake || padBrake ? 1 : 0;
    out.throttle = accel || padAccel ? 1 : 0;
    if (this.autoAccel && this.focused && out.brake === 0 && this.mode !== 'countdown' && (this.slot === 0 || this.pad)) out.throttle = 1;
    if (this.touch?.feed) this.touch.feed(out, step);
    return out;
  }

  pollActions(): MetaAction[] {
    this.pollPad();
    const a = this.actions;
    this.actions = [];
    return a;
  }

  rumble(strong: number, weak: number, ms: number): void {
    if (!this.enabled || !this.rumbleOn || this.disposed || !this.focused || this.device !== 'gamepad') return;
    const pad = this.slots.get(this.slot);
    if (pad) this.rumbler.play(pad, strong, weak, ms, this.now(), tuning.input);
  }

  setEnabled(on: boolean): void {
    if (this.disposed || on === this.enabled) return;
    this.pollPad();
    this.enabled = on;
    this.releaseAll();
    if (!on) {
      this.rumbler.stop(this.pad);
      return;
    }
    // The button that closed a menu must not also hop or fire an item.
    for (const i of this.padPrev) {
      const bound = (this.padMap.get(i) ?? []).map((b) => b.action);
      if (bound.some((a) => a === 'drift' || a === 'useItem' || a === 'recover')) this.padBlocked.add(i);
    }
  }

  dispose(): void {
    this.rumbler.stop(this.pad);
    this.releaseAll();
    this.disposed = true;
    this.actions = [];
    this.pad = null;
    for (const off of this.unlisten.splice(0)) off();
  }
}

/** Keyboard and gamepad input for one local player (`slot` 0 = first; only slot 0 reads the keyboard). */
export function createInput(slot = 0, options: InputOptions = {}): InputSource {
  return new PlayerInput(slot, options.bindings ? options : { ...options, bindings: urlPreset() });
}

function urlPreset(): Bindings {
  if (typeof location === 'undefined') return DEFAULT_BINDINGS;
  const name = new URLSearchParams(location.search).get('padpreset') ?? '';
  return Object.prototype.hasOwnProperty.call(BINDING_PRESETS, name) ? BINDING_PRESETS[name] : DEFAULT_BINDINGS;
}
