import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSession, flatWorld, resetTuning, SIM_DT, stepSession, tuning } from '../sim/kart';
import { createInput, DEFAULT_BINDINGS, PAD, TRIGGER_BINDINGS, type InputSource } from './index';

function fakePad(index = 0) {
  return {
    index,
    id: `fake-${index}`,
    connected: true,
    mapping: 'standard',
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
    set(b: number, on = true, value = on ? 1 : 0) {
      this.buttons[b] = { pressed: on, value };
    },
    stick(x: number, y = 0) {
      this.axes[0] = x;
      this.axes[1] = y;
    },
  };
}
type FakePad = ReturnType<typeof fakePad>;

const open: InputSource[] = [];
afterEach(() => {
  for (const i of open.splice(0)) i.dispose();
  resetTuning();
});

function rig(pads: (FakePad | null)[] = []) {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const target = {
    addEventListener: (t: string, f: (e: Event) => void) => void (listeners.get(t) ?? listeners.set(t, new Set()).get(t)!).add(f),
    removeEventListener: (t: string, f: (e: Event) => void) => void listeners.get(t)?.delete(f),
  };
  let clock = 0;
  const fire = (type: string, props: object = {}) => {
    const e = { preventDefault: vi.fn(), ...props };
    for (const f of listeners.get(type) ?? []) f(e as unknown as Event);
    return e;
  };
  const getGamepads = () => pads;
  const make = (slot = 0) => {
    const i = createInput(slot, { target, getGamepads, now: () => clock });
    open.push(i);
    return i;
  };
  const input = make();
  return {
    input, pads, make, fire,
    down: (code: string, props: object = {}) => fire('keydown', { code, ...props }),
    up: (code: string, props: object = {}) => fire('keyup', { code, ...props }),
    advance: (ms: number) => (clock += ms),
    listenerCount: () => [...listeners.values()].reduce((n, s) => n + s.size, 0),
  };
}

function hold(i: InputSource, seconds: number) {
  let s = i.sample(SIM_DT);
  for (let n = 1; n < Math.round(seconds / SIM_DT); n++) s = i.sample(SIM_DT);
  return s;
}

describe('gamepad', () => {
  it('maps stick signs: right is negative steer, up is positive pitch', () => {
    const p = fakePad();
    const { input } = rig([p]);
    expect(input.device).toBe('gamepad');
    p.stick(1, 0);
    expect(input.sample(SIM_DT).steer).toBe(-1);
    p.stick(-1, 0);
    expect(input.sample(SIM_DT).steer).toBe(1);
    p.stick(0, -1);
    expect(input.sample(SIM_DT)).toMatchObject({ pitch: 1, steer: 0 });
    p.stick(0, 1);
    expect(input.sample(SIM_DT).pitch).toBe(-1);
    p.stick(0, 0);
    p.set(PAD.LEFT);
    expect(hold(input, 0.2).steer).toBe(1);
  });

  it('applies deadzone, rescale and response curve, read live from tuning', () => {
    const p = fakePad();
    const { input } = rig([p]);
    p.stick(0.08, 0.03);
    expect(input.sample(SIM_DT)).toMatchObject({ steer: 0, pitch: 0 });
    p.stick(0.2, 0);
    const small = -input.sample(SIM_DT).steer;
    expect(small).toBeGreaterThan(0);
    expect(small).toBeLessThan(0.1);
    p.stick(0.5, 0);
    const mid = -input.sample(SIM_DT).steer;
    expect(mid).toBeGreaterThan(0.2);
    expect(mid).toBeLessThan(0.5);
    tuning.input.steerCurve = 1.5;
    expect(-input.sample(SIM_DT).steer).toBeLessThan(mid);
    tuning.input.deadzone = 0.6;
    expect(input.sample(SIM_DT).steer).toBe(0);
  });

  it('reaches fast drift charge on a full diagonal', () => {
    const p = fakePad();
    const { input } = rig([p]);
    // Includes pads whose diagonal falls a little short of the unit circle.
    for (const c of [Math.SQRT1_2, 0.65]) {
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        p.stick(sx * c, sy * c);
        expect(input.sample(SIM_DT).steer * -sx).toBeGreaterThanOrEqual(tuning.drift.tightChargeThreshold + 0.05);
      }
    }
  });

  it('charges at the fast rate in the sim on a diagonal', () => {
    const p = fakePad();
    const { input } = rig([p]);
    const s = createSession(flatWorld(), [{ x: 0, y: 0, z: 0, heading: 0 }]);
    const run = (sec: number) => {
      for (let n = 0; n < sec / SIM_DT; n++) stepSession(s, [input.sample(SIM_DT)]);
    };
    p.set(PAD.A);
    run(4);
    p.stick(-Math.SQRT1_2, -Math.SQRT1_2);
    p.set(PAD.RB);
    run(1);
    const k = s.karts[0];
    expect(k.driftDir).toBe(1);
    expect(k.charge).toBeGreaterThan(k.driftTime * 0.95);
  });

  it('maps buttons, triggers, look back and held recover', () => {
    const p = fakePad();
    const { input } = rig([p]);
    for (const b of [PAD.RB, PAD.RT]) {
      p.set(b);
      expect(input.sample(SIM_DT).drift).toBe(true);
      p.set(b, false);
      expect(input.sample(SIM_DT).drift).toBe(false);
    }
    for (const b of [PAD.LB, PAD.LT]) {
      p.set(b);
      expect(input.sample(SIM_DT).useItem).toBe(true);
      p.set(b, false);
      input.sample(SIM_DT);
    }
    p.set(PAD.RT, true, 0.1);
    expect(input.sample(SIM_DT).drift).toBe(false);
    p.set(PAD.RT, false);
    p.set(PAD.B);
    p.set(PAD.X);
    expect(input.sample(SIM_DT).brake).toBe(1);
    expect(input.lookBack).toBe(true);
    p.set(PAD.Y);
    expect(hold(input, 0.3).recover).toBe(false);
    expect(hold(input, 0.6).recover).toBe(true);
  });

  it('emits meta actions once per press, even without sampling', () => {
    const p = fakePad();
    const { input } = rig([p]);
    input.setEnabled(false);
    p.set(PAD.START);
    expect(input.pollActions()).toEqual(['pause']);
    expect(input.pollActions()).toEqual([]);
    p.set(PAD.A);
    expect(input.pollActions()).toEqual(['confirm']);
    expect(input.sample(SIM_DT).throttle).toBe(0);
    input.setEnabled(true);
    p.set(PAD.SELECT);
    expect(input.pollActions()).toEqual(['toggleAutoAccel']);
    expect(input.autoAccel).toBe(true);
  });

  it('latches a tap seen only by pollActions', () => {
    const p = fakePad();
    const { input } = rig([p]);
    p.set(PAD.RB);
    input.pollActions();
    p.set(PAD.RB, false);
    expect(input.sample(SIM_DT).drift).toBe(true);
    expect(input.sample(SIM_DT).drift).toBe(false);
  });

  it('hot-plugs, keeps slots stable and releases on disconnect', () => {
    const r = rig([null, null]);
    const second = r.make(1);
    expect(r.input.device).toBe('keyboard');
    const a = fakePad(0), b = fakePad(1);
    r.pads[0] = a;
    r.fire('gamepadconnected');
    expect(r.input.device).toBe('gamepad');
    r.pads[1] = b;
    a.set(PAD.A);
    b.set(PAD.B);
    r.down('Space');
    expect(r.input.sample(SIM_DT)).toMatchObject({ throttle: 1, brake: 0, drift: true });
    expect(second.sample(SIM_DT)).toMatchObject({ throttle: 0, brake: 1, drift: false });
    r.pads[0] = null;
    expect(r.input.sample(SIM_DT).throttle).toBe(0);
    expect(r.input.device).toBe('keyboard');
    expect(second.sample(SIM_DT).brake).toBe(1);
    r.pads[0] = a;
    expect(r.input.sample(SIM_DT).throttle).toBe(1);
  });

  it('rumbles with rate limiting and fallbacks', () => {
    const playEffect = vi.fn(() => Promise.resolve('complete'));
    const p = Object.assign(fakePad(), { vibrationActuator: { playEffect } });
    const r = rig([p]);
    r.input.rumble(0.8, 2, 200);
    r.input.rumble(0.8, 0.5, 200);
    expect(playEffect).toHaveBeenCalledTimes(1);
    expect(playEffect).toHaveBeenCalledWith('dual-rumble', { startDelay: 0, duration: 200, strongMagnitude: 0.8, weakMagnitude: 1 });
    r.advance(100);
    r.input.rumble(0.2, 0, 100);
    expect(playEffect).toHaveBeenCalledTimes(1);
    r.advance(200);
    r.input.rumble(0.2, 0, 100);
    expect(playEffect).toHaveBeenCalledTimes(2);

    const pulse = vi.fn(() => Promise.reject(new Error('nope')));
    const q = rig([Object.assign(fakePad(), { vibrationActuator: { playEffect: () => { throw new Error('x'); } }, hapticActuators: [{ pulse }] })]);
    q.input.rumble(0.5, 0.1, 50);
    expect(pulse).toHaveBeenCalledWith(0.5, 50);
    expect(() => rig().input.rumble(1, 1, 100)).not.toThrow();
  });
});

describe('keyboard', () => {
  it('supports arrows and WASD with ramped steering', () => {
    for (const [up, left, right, downK] of [['ArrowUp', 'ArrowLeft', 'ArrowRight', 'ArrowDown'], ['KeyW', 'KeyA', 'KeyD', 'KeyS']]) {
      const r = rig();
      expect(r.down(up).preventDefault).toHaveBeenCalled();
      r.down(left);
      const first = r.input.sample(SIM_DT);
      expect(first.throttle).toBe(1);
      expect(first.steer).toBeGreaterThan(0);
      expect(first.steer).toBeLessThan(0.4);
      expect(hold(r.input, 0.04).steer).toBeLessThan(0.7);
      expect(hold(r.input, 0.16).steer).toBe(1);
      r.up(left);
      expect(hold(r.input, 0.15).steer).toBe(0);
      r.down(right);
      expect(hold(r.input, 0.2).steer).toBe(-1);
      r.up(up);
      r.down(downK);
      expect(r.input.sample(SIM_DT)).toMatchObject({ throttle: 0, brake: 1 });
    }
  });

  it('gives prompt deflection for hop and trick input', () => {
    const r = rig();
    r.down('KeyD');
    r.down('ShiftLeft');
    expect(r.input.sample(SIM_DT).steer).toBeLessThan(-0.4);
    expect(-hold(r.input, 0.05).steer).toBeGreaterThanOrEqual(tuning.drift.tightChargeThreshold);
  });

  it('lets the last pressed of opposite keys win', () => {
    const r = rig();
    r.down('KeyA');
    hold(r.input, 0.2);
    r.down('ArrowRight');
    expect(hold(r.input, 0.25).steer).toBe(-1);
    r.down('KeyA', { repeat: true });
    expect(r.input.sample(SIM_DT).steer).toBe(-1);
    r.up('ArrowRight');
    expect(hold(r.input, 0.25).steer).toBe(1);
  });

  it('latches sub-frame taps', () => {
    const r = rig();
    r.down('Space');
    r.up('Space');
    r.down('KeyE');
    r.up('KeyE');
    r.down('KeyA');
    r.up('KeyA');
    const s = r.input.sample(SIM_DT);
    expect(s).toMatchObject({ drift: true, useItem: true });
    expect(s.steer).toBeGreaterThan(0);
    expect(r.input.sample(SIM_DT)).toMatchObject({ drift: false, useItem: false });
    // Release and press again between samples still produces a new edge.
    r.down('Space');
    expect(r.input.sample(SIM_DT).drift).toBe(true);
    r.up('Space');
    r.down('Space');
    expect(r.input.sample(SIM_DT).drift).toBe(false);
    expect(r.input.sample(SIM_DT).drift).toBe(true);
  });

  it('needs a brief hold to recover and reports look back', () => {
    const r = rig();
    r.down('KeyR');
    r.down('KeyC');
    expect(hold(r.input, 0.2).recover).toBe(false);
    expect(r.input.lookBack).toBe(true);
    expect(hold(r.input, 0.3).recover).toBe(true);
  });

  it('toggles auto-accelerate and yields to the brake', () => {
    const r = rig();
    r.down('KeyF');
    r.down('KeyF', { repeat: true });
    r.up('KeyF');
    expect(r.input.autoAccel).toBe(true);
    expect(r.input.pollActions()).toEqual(['toggleAutoAccel']);
    expect(r.input.sample(SIM_DT).throttle).toBe(1);
    r.down('KeyS');
    expect(r.input.sample(SIM_DT)).toMatchObject({ throttle: 0, brake: 1 });
    r.up('KeyS');
    r.input.syncKart?.({ mode: 'countdown', timeToGo: 3 });
    expect(r.input.sample(SIM_DT).throttle).toBe(0);
  });

  it('does not stall a countdown start when synced with the kart', () => {
    const r = rig();
    r.input.autoAccel = true;
    const s = createSession(flatWorld(), [{ x: 0, y: 0, z: 0, heading: 0 }], { countdown: 3 });
    for (let n = 0; n < 4 / SIM_DT; n++) {
      r.input.syncKart?.(s.karts[0]);
      stepSession(s, [r.input.sample(SIM_DT)]);
    }
    expect(s.karts[0].stallTime).toBe(0);
    expect(s.karts[0].speed).toBeGreaterThan(3);
  });

  it('uses shared keys for pitch only while gliding when synced', () => {
    const r = rig();
    r.down('KeyW');
    expect(hold(r.input, 0.3).pitch).toBe(1);
    r.input.syncKart?.({ mode: 'ground', timeToGo: 0 });
    expect(hold(r.input, 0.3).pitch).toBe(0);
    r.input.syncKart?.({ mode: 'glide', timeToGo: 0 });
    expect(hold(r.input, 0.3).pitch).toBe(0);
    r.up('KeyW');
    r.input.sample(SIM_DT);
    r.down('KeyW');
    expect(hold(r.input, 0.3).pitch).toBe(1);
    r.up('KeyW');
    r.down('KeyS');
    expect(hold(r.input, 0.3)).toMatchObject({ pitch: -1, brake: 0 });
  });

  it('reports item aim without treating held throttle as forward', () => {
    const p = fakePad();
    const r = rig([p]);
    r.down('KeyW');
    expect(r.input.sample(SIM_DT).itemAim).toBe(1);
    expect(hold(r.input, 1).itemAim).toBe(0);
    r.down('KeyS');
    expect(r.input.sample(SIM_DT).itemAim).toBe(-1);
    r.fire('blur');
    p.stick(-0.95, -0.3);
    expect(r.input.sample(SIM_DT).itemAim).toBe(0);
    p.stick(0, 1);
    expect(r.input.sample(SIM_DT).itemAim).toBe(-1);
  });

  it('emits every meta action', () => {
    const r = rig();
    const map = { Escape: 'pause', KeyP: 'pause', Enter: 'confirm', KeyT: 'toggleAssist', Backquote: 'toggleDebug', KeyG: 'toggleTuner' };
    for (const [code, action] of Object.entries(map)) {
      r.down(code);
      r.down(code, { repeat: true });
      r.up(code);
      expect(r.input.pollActions()).toEqual([action]);
    }
    expect(r.input.pollActions()).toEqual([]);
  });

  it('ignores form controls and shortcuts, releases on blur, cleans up on dispose', () => {
    const r = rig();
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT']) {
      expect(r.down('KeyW', { target: { tagName } }).preventDefault).not.toHaveBeenCalled();
    }
    r.down('KeyW', { target: { tagName: 'DIV', getAttribute: () => 'slider' } });
    r.down('KeyR', { ctrlKey: true });
    expect(hold(r.input, 0.6).throttle + Number(r.input.sample(SIM_DT).recover)).toBe(0);
    expect(r.down('KeyZ').preventDefault).not.toHaveBeenCalled();
    r.down('KeyW');
    r.down('KeyA');
    hold(r.input, 0.2);
    r.fire('blur');
    expect(r.input.sample(SIM_DT)).toMatchObject({ throttle: 0, steer: 0, pitch: 0 });
    r.input.dispose();
    expect(r.listenerCount()).toBe(0);
  });

  it('derives hints from the binding table and never binds Ctrl', () => {
    const { input } = rig();
    expect(input.hints.find((h) => h.action === 'Steer')).toEqual({ action: 'Steer', gamepad: 'Left stick / D-pad', keyboard: '←→ / A D' });
    expect(DEFAULT_BINDINGS.actions.flatMap((b) => b.keys).some((k) => k.startsWith('Control'))).toBe(false);
  });
});

it('works in Node without a DOM', () => {
  const i = createInput();
  const a = i.sample(SIM_DT);
  expect(a).toMatchObject({ throttle: 0, steer: 0 });
  expect(i.sample(SIM_DT)).not.toBe(a);
  expect(i.pollActions()).toEqual([]);
  i.dispose();
});

describe('input extensions', () => {
  it('eases held keys and damps release inside a drift', () => {
    const r = rig();
    r.down('Space');
    r.input.syncKart?.({ mode: 'ground', timeToGo: 0, driftDir: 1 });
    r.down('KeyA');
    const early = hold(r.input, 0.05).steer;
    expect(early).toBeGreaterThan(0.4);
    expect(early).toBeLessThan(0.7);
    expect(hold(r.input, 0.25).steer).toBeGreaterThan(0.95);
    r.up('KeyA');
    expect(hold(r.input, 0.05).steer).toBeGreaterThan(0.3);
    expect(hold(r.input, 1.5).steer).toBe(0);
    r.down('KeyQ');
    r.down('KeyA');
    expect(hold(r.input, 1).steer).toBeCloseTo(tuning.input.softSteerDrift, 2);
    r.up('KeyQ');
    r.up('KeyA');
    hold(r.input, 1);
    r.down('KeyD');
    // Counter-steer starts gentler than steering inward.
    expect(-hold(r.input, 0.05).steer).toBeLessThan(early);
  });

  it('latches keyboard throttle in a glide', () => {
    const r = rig();
    r.down('KeyA');
    r.input.syncKart?.({ mode: 'glide', timeToGo: 0 });
    expect(r.input.sample(SIM_DT).throttle).toBe(1);
    r.input.syncKart?.({ mode: 'ground', timeToGo: 0 });
    expect(r.input.sample(SIM_DT).throttle).toBe(0);
  });

  it('applies player settings', () => {
    const playEffect = vi.fn(() => Promise.resolve());
    const p = Object.assign(fakePad(), { vibrationActuator: { playEffect } });
    const { input } = rig([p]);
    p.stick(-0.5);
    const base = input.sample(SIM_DT).steer;
    input.applySettings?.({ steerSensitivity: 1.5 });
    expect(input.sample(SIM_DT).steer).toBeGreaterThan(base);
    input.applySettings?.({ steerSensitivity: 0.5 });
    expect(input.sample(SIM_DT).steer).toBeLessThan(base);
    p.stick(-1);
    expect(input.sample(SIM_DT).steer).toBe(1);
    p.stick(-0.2);
    input.applySettings?.({ deadzone: 0.3, rumble: false, invertPitch: true });
    expect(input.sample(SIM_DT).steer).toBe(0);
    p.stick(0, -1);
    expect(input.sample(SIM_DT)).toMatchObject({ pitch: -1, itemAim: 1 });
    input.rumble(1, 1, 100);
    expect(playEffect).not.toHaveBeenCalled();
  });

  it('leaves View and D-pad down alone in free roam', () => {
    const p = fakePad();
    const { input } = rig([p]);
    input.setFreeRoam?.(true);
    p.set(PAD.SELECT);
    p.set(PAD.DOWN);
    expect(hold(input, 0.3)).toMatchObject({ pitch: 0, itemAim: 0 });
    expect(input.pollActions()).toEqual([]);
    input.setFreeRoam?.(false);
    expect(hold(input, 0.3).pitch).toBe(-1);
  });

  it('treats Backspace as recover while driving and back in menus', () => {
    const r = rig();
    r.down('Backspace');
    expect(hold(r.input, 0.6).recover).toBe(true);
    expect(r.input.pollActions()).toEqual([]);
    r.input.setEnabled(false);
    r.down('Backspace');
    expect(r.input.pollActions()).toEqual(['back']);
    expect(r.input.hints.find((h) => h.action === 'Back')?.keyboard).toBe('Backspace');
  });

  it('offers a trigger throttle preset', () => {
    const p = fakePad();
    const input = createInput(0, { bindings: TRIGGER_BINDINGS, target: null, getGamepads: () => [p] });
    open.push(input);
    p.set(PAD.RT);
    p.set(PAD.A);
    expect(input.sample(SIM_DT)).toMatchObject({ throttle: 1, drift: true });
  });
});
