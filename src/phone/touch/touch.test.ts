import { afterEach, describe, expect, it } from 'vitest';
import { createInput } from '../../input';
import { neutralInput } from '../../sim/kart/types';
import { SettingsStore } from '../../ui/core/settings';
import { memoryStore } from '../../ui/core/storage';
import { PHONE_LAYOUT, phoneZones } from '../core/layout';
import { setPhone } from '../mode';
import { scopeAssist } from './defaults';
import { cluster, hitButton, meterAt, MIN_TARGET, padAt, padRest, PAD, spareAt } from './geometry';
import { AGAIN, Coach, SHOWS, type Lesson, type LessonState } from './coach';
import { driveView, shape, Stick, TOUCH, TouchDrive, type DrivePrefs, type DriveView, type TouchButton } from './model';
import { aimOf } from './read';

const DT = 1 / 60;
function rig(v: Partial<DriveView> = {}, p: Partial<DrivePrefs> = {}) {
  const d = new TouchDrive(), view = { ...driveView(), speed: 25, clock: 10, ...v };
  const prefs: DrivePrefs = { autoAccel: true, focused: true, sensitivity: 1, invertPitch: false, ...p };
  const step = (n = 1, ticks = 2) => {
    let o = neutralInput();
    for (let i = 0; i < n; i++) { o = neutralInput(); o.throttle = prefs.autoAccel ? 1 : 0; d.feed(o, DT, view, prefs); view.tick += ticks; }
    return o;
  };
  return { d, view, prefs, step };
}

afterEach(() => setPhone(false));

describe('touch stick', () => {
  it('is analog with a dead centre and full lock', () => {
    expect(shape(3, 5, 58)).toBe(0);
    expect(shape(30, 5, 58)).toBeGreaterThan(0.3);
    expect(shape(30, 5, 58)).toBeLessThan(0.6);
    expect(shape(-80, 5, 58)).toBe(-1);
  });
  it('drags its centre along so reversing is quick', () => {
    const s = new Stick(); s.press(200, 300); s.move(400, 300);
    expect(s.steer()).toBe(1);
    s.move(400 - 2 * (TOUCH.reach + TOUCH.slack), 300);
    expect(s.steer()).toBe(-1);
  });
  it('reaches full lock near the screen edge', () => {
    const s = new Stick(); s.press(36, 300, 36, 800); s.move(4, 300);
    expect(s.steer()).toBe(-1);
  });
  it('eases steering in and back out, left positive', () => {
    const { d, step } = rig();
    d.stick.press(100, 300); d.stick.move(40, 300);
    const first = step().steer;
    expect(first).toBeGreaterThan(0); expect(first).toBeLessThan(0.5);
    expect(step(20).steer).toBe(1);
    d.stick.release();
    expect(step(20).steer).toBe(0);
  });
});

describe('touch buttons', () => {
  it('keeps a tap until the simulation has stepped', () => {
    const { d, view, step } = rig();
    d.press('item', view); d.release('item');
    expect(step(1, 0).useItem).toBe(true);
    expect(step(3, 0).useItem).toBe(true);
    view.tick++;
    expect(step().useItem).toBe(false);
  });
  it('aims a swipe and throws a plain tap the usual way', () => {
    const { d, view, step } = rig({ aimable: 1 });
    d.press('item', view, 200);
    expect(step(3).useItem).toBe(false);
    d.move('item', 240);
    expect(step()).toMatchObject({ useItem: true, itemAim: -1 });
    d.release('item'); step(3);
    d.press('item', view, 200); d.release('item');
    const o = step();
    expect(o.useItem).toBe(true); expect(o.itemAim ?? 0).toBe(0);
    step(3);
    d.press('item', view, 200); d.release('item', true);
    expect(step(30).useItem).toBe(false);
    expect(aimOf('takraw_ball')).toBe(1); expect(aimOf('durian_trap')).toBe(-1); expect(aimOf('kopi_boost')).toBe(0);
  });
  it('brakes over auto-accelerate', () => {
    const { d, view, step } = rig();
    d.press('brake', view);
    expect(step()).toMatchObject({ brake: 1, throttle: 0 });
    d.releaseAll();
    expect(step()).toMatchObject({ brake: 0, throttle: 1, drift: false, steer: 0 });
  });
  it('commits a gentle steer to a drift and catches a late one', () => {
    const { d, view, step } = rig();
    d.stick.press(100, 300); d.stick.move(80, 300); step(20);
    d.press('drift', view);
    expect(step(10).steer).toBeGreaterThanOrEqual(0.35);
    d.releaseAll(); step(3);
    d.press('drift', view); step(25);
    view.charging = true; d.stick.press(100, 300); d.stick.move(50, 300);
    const seen = Array.from({ length: 6 }, () => step().drift);
    expect(seen).toContain(false); expect(seen.at(-1)).toBe(true);
  });
  it('does not commit a drift to a passing lean', () => {
    const { d, view, step } = rig();
    d.stick.press(100, 300); d.stick.move(118, 300); step(20);
    d.press('drift', view);
    for (let i = 0; i < 5; i++) expect(Math.abs(step().steer)).toBeLessThan(0.35);
    d.stick.move(50, 300);
    expect(step().steer).toBeGreaterThanOrEqual(0.35);
  });
  it('waits for a slow swipe', () => {
    const { d, view, step } = rig({ aimable: 1 });
    d.press('item', view, 200);
    for (let i = 0; i < 40; i++) expect(step().useItem).toBe(false);
    d.move('item', 230);
    expect(step()).toMatchObject({ useItem: true, itemAim: -1 });
  });
  it('drives manual throttle with one thumb', () => {
    const { d, view, step } = rig({}, { autoAccel: false });
    expect(step().throttle).toBe(0);
    d.press('drift', view);
    expect(step(30)).toMatchObject({ throttle: 1, drift: true });
    d.release('drift'); step(5);
    d.press('item', view); d.release('item');
    expect(step(30).throttle).toBe(1);
    expect(step(40).throttle).toBe(0);
    d.press('accel', view); step(3); d.release('accel'); d.press('brake', view);
    expect(step()).toMatchObject({ throttle: 0, brake: 1 });
  });
  it('turns an early press into a trick off the ramp', () => {
    const { d, view, step } = rig({ onRamp: true });
    d.press('drift', view); d.release('drift'); step(25);
    Object.assign(view, { onRamp: false, mode: 'air', canTrick: true });
    expect(step().drift).toBe(true);
    expect(step(10).drift).toBe(false);
  });
  it('charges a jump start without hopping at GO', () => {
    const { d, view, step } = rig({ phase: 'countdown', countdown: 1.7 });
    d.press('drift', view);
    expect(step()).toMatchObject({ throttle: 1, drift: false });
    view.phase = 'racing';
    expect(step(5).drift).toBe(false);
  });
  it('pitches only while gliding, from where the thumb is', () => {
    const { d, view, prefs, step } = rig();
    d.stick.press(100, 300); d.stick.move(100, 260);
    expect(step(10).pitch).toBe(0);
    view.mode = 'glide';
    expect(step(10).pitch).toBe(0);
    d.stick.move(100, 200);
    expect(step(20).pitch).toBe(1);
    prefs.invertPitch = true;
    expect(step().pitch).toBe(-1);
  });
  it('offers recovery when stuck', () => {
    const { d, view, step } = rig({ speed: 0.5, progress: 100 });
    step(30); expect(d.offerRecover).toBe(false);
    step(60); expect(d.offerRecover).toBe(true);
    d.press('recover', view); d.release('recover');
    expect(step().recover).toBe(true);
    expect(d.offerRecover).toBe(false);
  });
});

describe('touch layout', () => {
  it('fits every target inside its zone', () => {
    for (const [manual, short] of [[false, false], [true, false], [false, true], [true, true]]) {
      const c = cluster(manual, short), list = (Object.keys(c) as TouchButton[]).filter((k) => c[k].w);
      for (const k of list) {
        const r = c[k];
        expect(Math.min(r.w, r.h)).toBeGreaterThanOrEqual(MIN_TARGET);
        expect(r.x).toBeGreaterThanOrEqual(0); expect(r.y).toBeGreaterThanOrEqual(0);
        expect(r.x + r.w).toBeLessThanOrEqual(PHONE_LAYOUT.actions.width); expect(r.y + r.h).toBeLessThanOrEqual(PHONE_LAYOUT.actions.height);
        expect(hitButton(c, r.x + r.w / 2, r.y + r.h / 2, () => true)).toBe(k);
        for (const o of list) if (o !== k) { const q = c[o]; expect(r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h).toBe(false); }
      }
    }
    expect(hitButton(cluster(false), 20, 10, (k) => k !== 'recover')).toBe(null);
    for (const short of [false, true]) {
      const c = cluster(false, short), gap = c.drift.x - (c.brake.x + c.brake.w);
      expect(gap).toBeGreaterThanOrEqual(16);
      expect(hitButton(c, c.brake.x + c.brake.w + 2, 190, () => true)).toBe('drift');
      const b = spareAt(c), r = c.recover;
      expect(b.x >= 0 && b.y + b.h <= r.y).toBe(true);
    }
    expect(meterAt(400, 500, 800, 390, 20, 200, 560)).toEqual({ x: 400, y: 352 });
  });
  it('keeps zones apart on small and large phones', () => {
    for (const [w, h] of [[667, 375], [844, 390], [932, 430]]) {
      const z = phoneZones(w, h, { l: 44, r: 44, t: 0, b: 21 });
      expect(z.steer.x + z.steer.w).toBeLessThan(z.actions.x);
      expect(z.pause.y + z.pause.h).toBeLessThan(z.actions.y);
      expect(z.pause.w).toBeGreaterThanOrEqual(MIN_TARGET);
      const r = padRest(z.steer.w, z.steer.h), e = padAt(0, 999, z.steer.w, z.steer.h, false);
      expect(r.x - PAD.w / 2).toBeGreaterThanOrEqual(0); expect(e.y + PAD.h / 2).toBeLessThanOrEqual(z.steer.h);
    }
  });
});

describe('phone defaults', () => {
  it('turns assists on for phones only and keeps Clock Runs unassisted', () => {
    const kv = memoryStore();
    const desk = new SettingsStore(kv);
    expect(desk.value.steerAssist).toBe(false); expect(desk.value.cruiseThrottle).toBe(false);
    setPhone(true);
    const s = new SettingsStore(kv);
    expect(s.value.steerAssist).toBe(true); expect(s.value.cruiseThrottle).toBe(true); expect(s.assisted).toBe(false);
    scopeAssist(s, true);
    expect(s.value.steerAssist).toBe(false); expect(s.assisted).toBe(false);
    s.set('steerAssist', true); s.reset(['steerAssist']);
    expect(s.value.steerAssist).toBe(false);
    scopeAssist(s, false);
    expect(s.value.steerAssist).toBe(true);
    for (const k of ['steerAssist', 'cruiseThrottle', 'assistOffered']) s.useVariant(k, null);
    setPhone(false);
    expect(new SettingsStore(kv).value.steerAssist).toBe(false);
  });
  it('feeds the shared input layer', () => {
    expect(createInput(0, { target: null, getGamepads: () => [] }).touch).toBeUndefined();
    setPhone(true);
    const i = createInput(0, { target: null, getGamepads: () => [] });
    let released = 0;
    i.touch!.feed = (o) => { o.steer = 0.5; o.drift = true; };
    i.touch!.onRelease = () => released++;
    i.autoAccel = true; i.syncKart!({ mode: 'countdown', timeToGo: 2 });
    expect(i.sample(DT)).toMatchObject({ steer: 0.5, drift: true, throttle: 0 });
    i.setEnabled(false);
    expect(released).toBe(1); expect(i.sample(DT).steer).toBe(0);
  });
  it('repeats a lesson until it is done', () => {
    const kept: Partial<Record<Lesson, LessonState>> = {}, shown: string[] = [];
    const c = new Coach({ get: (l) => kept[l] ?? {}, put: (l, st) => { kept[l] = st; } }, (at) => { if (at) shown.push(at); });
    const v = { ...driveView(), speed: 25, clock: 10 };
    const run = (sec: number, steer = 0) => { for (let i = 0; i < sec * 60; i++) c.step(DT, v, false, true, steer); };
    run(2); run(1, 0.6);
    expect(kept.steer?.done).toBe(true);
    run(10); expect(shown).toEqual(['steer']);
    v.bend = 1; run(1); expect(shown).toEqual(['steer', 'drift']);
    run((AGAIN + 2) * (SHOWS + 1));
    expect(shown.filter((x) => x === 'drift').length).toBe(SHOWS);
    v.charged = true; run(0.1); expect(kept.drift?.done).toBe(true);
  });
});
