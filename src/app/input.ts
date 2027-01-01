import type { RawInput } from '../core/world-types';
import { emptyInput } from '../sim/types';
import { clamp } from '../core/math';

export class Input {
  readonly keys = new Set<string>();
  readonly state: RawInput = { kart: emptyInput(), keys: this.keys, look: { x: 0, y: 0 }, interact: false, pause: false, gamepad: false, pointer: { dx: 0, dy: 0 } };
  private acc = { dx: 0, dy: 0 };
  constructor(el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    el.addEventListener('pointermove', (e) => { if (e.buttons || document.pointerLockElement) { this.acc.dx += e.movementX; this.acc.dy += e.movementY; } });
  }
  poll(dt: number): RawInput {
    const k = (...c: string[]) => (c.some((x) => this.keys.has(x)) ? 1 : 0);
    const s = this.state, o = s.kart;
    let steer = k('KeyA', 'ArrowLeft') - k('KeyD', 'ArrowRight');
    o.throttle = k('KeyW', 'ArrowUp'); o.brake = k('KeyS', 'ArrowDown');
    o.pitch = k('KeyI') - k('KeyK');
    o.drift = !!k('Space', 'ShiftLeft', 'ShiftRight'); o.item = !!k('KeyE', 'KeyF', 'ControlLeft', 'Enter');
    o.lookBack = !!k('KeyQ', 'KeyC'); o.respawn = !!k('KeyR');
    s.interact = !!k('KeyE', 'KeyG'); s.pause = !!k('Escape', 'KeyP');
    s.look.x = s.look.y = 0;
    s.pointer.dx = this.acc.dx; s.pointer.dy = this.acc.dy; this.acc.dx = this.acc.dy = 0;
    let pad = false;
    for (const g of navigator.getGamepads?.() ?? []) {
      if (!g?.connected) continue;
      const b = (i: number) => g.buttons[i]?.value ?? 0;
      const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : (v - Math.sign(v) * 0.12) / 0.88);
      const ax = dz(g.axes[0] ?? 0), ay = dz(g.axes[1] ?? 0);
      if (ax || ay || g.buttons.some((x) => x.pressed)) pad = true;
      steer = clamp(steer - ax + b(14) - b(15), -1, 1);
      o.throttle = Math.max(o.throttle, b(0)); o.brake = Math.max(o.brake, b(1), b(3));
      o.pitch = clamp(o.pitch - ay, -1, 1);
      o.drift ||= b(5) > 0 || b(7) > 0.4; o.item ||= b(4) > 0 || b(6) > 0.4 || b(2) > 0;
      o.lookBack ||= b(11) > 0; o.respawn ||= b(8) > 0;
      s.interact ||= b(12) > 0; s.pause ||= b(9) > 0;
      s.look.x = dz(g.axes[2] ?? 0); s.look.y = dz(g.axes[3] ?? 0);
    }
    o.itemAim = o.pitch < -0.5 || k('KeyS', 'ArrowDown') ? -1 : o.pitch > 0.5 ? 1 : 0;
    if (pad) s.gamepad = true; else if (this.keys.size) s.gamepad = false;
    o.steer = s.gamepad ? steer : o.steer + clamp(steer - o.steer, -dt * 8, dt * 8);
    return s;
  }
}
