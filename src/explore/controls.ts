import { clamp, damp } from '../core/math';
import type { RawInput } from '../core/world-types';

export type Action = 'interact' | 'toggle' | 'jump' | 'fly' | 'recenter' | 'recover' | 'land' | 'view';

/** Raw interpreted controls for one frame, before the manager decides what consumes them. */
export interface Controls {
  forward: number; left: number; up: number;
  yaw: number; pitch: number; zoom: number;
  run: boolean; jump: boolean; zoomHeld: boolean;
  pressed: Set<Action>;
  /** Seconds the toggle button has been held (gamepad long-press detection). */
  toggleUp: number | null;
  toggleDown: boolean;
  gamepad: boolean;
}

export const FOOT_KEYS: Record<string, Action> = { KeyE: 'interact', Enter: 'interact', NumpadEnter: 'interact', KeyV: 'toggle', Space: 'jump', KeyO: 'fly', KeyC: 'recenter', KeyT: 'view' };
export const KART_KEYS: Record<string, Action> = { KeyE: 'interact', KeyN: 'interact', KeyV: 'toggle', KeyO: 'fly' };
export const AIR_KEYS: Record<string, Action> = { KeyV: 'toggle', KeyO: 'fly', KeyN: 'interact', Enter: 'land', NumpadEnter: 'land' };

const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

export const newControls = (): Controls => ({ forward: 0, left: 0, up: 0, yaw: 0, pitch: 0, zoom: 0, run: false, jump: false, zoomHeld: false, pressed: new Set(), toggleUp: null, toggleDown: false, gamepad: false });

function stick(x: number, y: number, out: number[]) {
  const l = Math.hypot(x, y), dz = 0.14;
  if (l < dz) { out[0] = out[1] = 0; return out; }
  const k = Math.min(1, (l - dz) / (0.95 - dz)) / l;
  out[0] = x * k; out[1] = y * k;
  return out;
}

export type Layout = 'off' | 'kart' | 'foot' | 'ride' | 'aerial';

/** Reads keyboard, mouse and gamepad directly so exploration doesn't depend on the driving input adapter. */
export class Devices {
  readonly c = newControls();
  layout: Layout = 'off';
  sensitivity = 1;
  private keys = new Set<string>();
  private queue: string[] = [];
  private dx = 0; private dy = 0; private wheel = 0;
  private drag = false; private latch = false;
  private prev = new Array<boolean>(18).fill(false);
  private now = new Array<boolean>(18).fill(false);
  private l = [0, 0]; private r = [0, 0];
  private kYaw = 0; private kPitch = 0; private sYaw = 0; private sPitch = 0;
  private lookHeld = 0; private recHeld = 0; private togHeld = -1;
  private off: (() => void)[] = [];

  constructor(private canvas: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: any, k: K | string, f: (e: any) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f, o); this.off.push(() => t.removeEventListener(k, f, o));
    };
    on(window, 'keydown', (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.repeat && this.queue.length < 16) this.queue.push(e.code);
      this.keys.add(e.code); this.c.gamepad = false;
    });
    on(window, 'keyup', (e: KeyboardEvent) => this.keys.delete(e.code));
    on(window, 'blur', () => this.clear());
    on(canvas, 'pointerdown', () => { this.drag = true; this.c.gamepad = false; });
    on(window, 'pointerup', () => { this.drag = false; });
    on(canvas, 'click', () => {
      if (!this.looking || document.pointerLockElement) return;
      try { (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* drag-look still works */ }
    });
    on(window, 'mousemove', (e: MouseEvent) => {
      if (!this.looking || !(this.drag || document.pointerLockElement === canvas)) return;
      // Some browsers emit a huge spike right after locking.
      if (Math.abs(e.movementX) > 600 || Math.abs(e.movementY) > 600) return;
      this.dx += e.movementX; this.dy += e.movementY;
    });
    on(canvas, 'wheel', (e: WheelEvent) => { if (this.looking) { this.wheel -= Math.sign(e.deltaY); e.preventDefault(); } }, { passive: false });
  }

  private get looking() { return this.layout !== 'off' && this.layout !== 'kart'; }
  get locked() { return document.pointerLockElement === this.canvas; }
  releaseMouse() { if (this.locked) document.exitPointerLock(); }
  private clear() { this.keys.clear(); this.queue.length = 0; this.drag = false; }

  setLayout(l: Layout) {
    this.layout = l;
    if (!this.looking) this.releaseMouse();
    this.togHeld = -1; this.recHeld = 0;
    this.dx = this.dy = this.wheel = 0;
  }

  private injected: Set<string> | null = null;
  private injAct = false;
  poll(dt: number, raw: RawInput | null = null): Controls {
    const c = this.c, L = this.layout;
    c.pressed.clear(); c.toggleUp = null;
    if (raw) {
      for (const key of raw.keys) if (!this.injected?.has(key)) this.queue.push(key);
      if (raw.interact && !this.injAct && L !== 'off' && dt > 0) c.pressed.add('interact');
      if (dt > 0) { this.injected = new Set(raw.keys); this.injAct = raw.interact; } else this.queue.length = 0;
      this.keys = new Set(raw.keys);
      if (L !== 'kart') { this.dx += raw.pointer.dx; this.dy += raw.pointer.dy; }
      c.gamepad = raw.gamepad;
    } else if (this.injected) { this.injected = null; this.injAct = false; this.keys.clear(); }
    const k = (...codes: string[]) => (codes.some((x) => this.keys.has(x)) ? 1 : 0);
    let pad: Gamepad | null = null;
    for (const g of navigator.getGamepads?.() ?? []) if (g?.connected) { pad = g; break; }
    const val = (i: number) => pad?.buttons[i]?.value ?? 0;
    for (let i = 0; i < 18; i++) { this.prev[i] = this.now[i]; this.now[i] = !!pad?.buttons[i]?.pressed; if (this.now[i] && !this.prev[i]) c.gamepad = true; }
    stick(pad?.axes[0] ?? 0, pad?.axes[1] ?? 0, this.l);
    stick(pad?.axes[2] ?? 0, pad?.axes[3] ?? 0, this.r);
    if (raw) { this.r[0] = raw.look.x; this.r[1] = raw.look.y; }
    if (Math.hypot(this.l[0], this.l[1]) > 0.5 || Math.hypot(this.r[0], this.r[1]) > 0.5) c.gamepad = true;
    const hit = (i: number) => this.now[i] && !this.prev[i];

    const map = L === 'off' ? null : L === 'kart' ? KART_KEYS : L === 'aerial' ? AIR_KEYS : FOOT_KEYS;
    if (map) {
      for (const code of this.queue) { const a = map[code]; if (a) c.pressed.add(a); }
      if (hit(PAD.DOWN)) c.pressed.add('fly');
      if (L !== 'kart') {
        if (hit(PAD.L3)) c.pressed.add('toggle');
        if (hit(PAD.R3)) c.pressed.add('recenter');
        if (L === 'foot' && hit(PAD.LB)) c.pressed.add('view');
        if (L === 'aerial') { if (hit(PAD.A)) c.pressed.add('land'); }
        else { if (hit(PAD.A)) c.pressed.add('interact'); if (hit(PAD.X)) c.pressed.add('jump'); }
      }
    }
    this.queue.length = 0;

    // Long presses: hold R or Y to recover. In the kart L3 distinguishes tap and hold.
    c.toggleDown = false;
    if (L === 'kart') {
      if (hit(PAD.L3)) { this.togHeld = 0; c.toggleDown = true; }
      else if (this.togHeld >= 0) {
        if (this.now[PAD.L3]) { this.togHeld += dt; if (this.togHeld > 0.45) { this.togHeld = -1; c.toggleUp = 1; } }
        else { this.togHeld = -1; c.toggleUp = 0; }
      }
    }
    if (L === 'foot' && (k('KeyR') || this.now[PAD.Y])) {
      const before = this.recHeld; this.recHeld += dt;
      if (before < 0.7 && this.recHeld >= 0.7) c.pressed.add('recover');
    } else this.recHeld = 0;

    c.forward = clamp(k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - this.l[1], -1, 1);
    c.left = clamp(k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight') - this.l[0], -1, 1);
    if (L === 'aerial') {
      c.up = clamp(k('Space', 'KeyE') - k('KeyC', 'KeyQ', 'KeyX') + val(PAD.RT) - val(PAD.LT), -1, 1);
      c.run = !!(k('ShiftLeft', 'ShiftRight') || this.now[PAD.RB]);
    } else {
      c.up = 0;
      // B latches running until the stick is released, freeing the thumb to look.
      if (hit(PAD.B) && L === 'foot') this.latch = !this.latch;
      if (L !== 'foot' || Math.hypot(c.forward, c.left) < 0.2) this.latch = false;
      c.run = !!(k('ShiftLeft', 'ShiftRight') || val(PAD.RT) > 0.3 || this.latch || (this.now[PAD.B] && L !== 'foot') || this.now[PAD.RB]);
    }
    c.jump = c.pressed.has('jump');
    c.zoom = this.wheel; this.wheel = 0;
    c.zoomHeld = L !== 'kart' && L !== 'off' && this.now[PAD.UP];

    // Keyboard and stick look ease in; mouse look is immediate.
    this.kYaw = damp(this.kYaw, k('KeyJ') - k('KeyL'), 14, dt);
    this.kPitch = damp(this.kPitch, k('KeyI') - k('KeyK'), 14, dt);
    const [rx, ry] = this.r, mag = Math.hypot(rx, ry);
    this.lookHeld = mag > 0.92 ? this.lookHeld + dt : 0;
    const boost = 1 + 0.6 * clamp((this.lookHeld - 0.25) / 0.6, 0, 1);
    const curve = Math.pow(mag, 0.8);
    this.sYaw = damp(this.sYaw, -rx * curve * 2.9 * boost, 22, dt);
    this.sPitch = damp(this.sPitch, -ry * curve * 1.9, 22, dt);
    const m = 0.0023 * this.sensitivity;
    c.yaw = -this.dx * m + (this.kYaw * 1.9 + this.sYaw) * dt * this.sensitivity;
    c.pitch = -this.dy * m + (this.kPitch * 1.2 + this.sPitch) * dt * this.sensitivity;
    this.dx = this.dy = 0;
    return c;
  }

  dispose() { this.releaseMouse(); for (const f of this.off) f(); }
}
