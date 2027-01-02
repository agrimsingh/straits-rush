import { describe, expect, it } from 'vitest';
import type { TabDef } from '../../ui/system/options';
import { phoneScreen, phoneTabs, trimCatalog } from './content';
import { expand } from './css';
import { overlaps, planHud, threatAt, touchZones } from './plan';
import { lockLandscape, RotateHold } from './orientation';
import { intent } from './slider';

const SIZES = [[667, 375], [844, 390], [932, 430]];

describe('phone HUD layout', () => {
  it('keeps clusters apart and clear of the touch zones', () => {
    for (const [w, h] of SIZES) for (const s of [{ l: 0, r: 0, t: 0, b: 0 }, { l: 47, r: 47, t: 0, b: 21 }]) {
      const z = touchZones(w, h, s), zones = [z.steer, z.actions, z.pause];
      {
        const P = planHud(w, h, s), all = [P.left, P.map, P.speed];
        for (const b of all) {
          for (const o of zones) expect(overlaps(b, o)).toBe(false);
          expect(b.x).toBeGreaterThanOrEqual(s.l);
          expect(b.x + b.w).toBeLessThanOrEqual(w - s.r);
          for (const o of all) if (o !== b) expect(overlaps(b, o)).toBe(false);
          expect(overlaps(b, P.mid)).toBe(false);
        }
      }
    }
  });
  it('centres threat markers on the kart', () => {
    for (const [w, h] of SIZES) {
      const [l, y] = threatAt(w, h, -1, 0, [w / 2, h * 0.7]), [r] = threatAt(w, h, 1, 0, [w / 2, h * 0.7]);
      expect((l + r) / 2).toBeCloseTo(w / 2);
      expect(r - l).toBeGreaterThan(160);
      expect(y).toBeCloseTo(h * 0.7);
    }
  });
  it('tells a slider drag from a scroll', () => {
    expect(intent(3, 2)).toBe('wait');
    expect(intent(14, 4)).toBe('drag');
    expect(intent(6, -20)).toBe('scroll');
  });
});

function rig() {
  const g = { racing: true, loading: false, paused: false, menu: false, shown: false, asking: false };
  const hold = new RotateHold({ racing: () => g.racing, loading: () => g.loading, paused: () => g.paused, pause: (p) => { g.paused = p; }, menuOpen: () => g.menu }, (on, asking) => { g.shown = on; g.asking = asking; });
  return { g, hold };
}

describe('rotate hold', () => {
  it('pauses in portrait and resumes in landscape', () => {
    const { g, hold } = rig();
    hold.sync(true);
    expect([g.shown, g.paused]).toEqual([true, true]);
    g.paused = false; hold.sync(true);
    expect(g.paused).toBe(true);
    hold.sync(false);
    expect([g.shown, g.paused]).toEqual([false, false]);
  });
  it('leaves a pause the player took', () => {
    const { g, hold } = rig();
    g.paused = g.menu = true;
    hold.sync(true); hold.sync(false);
    expect(g.paused).toBe(true);
  });
  it('waits for loading to end before pausing', () => {
    const { g, hold } = rig();
    g.loading = true; hold.sync(true);
    expect([g.shown, g.paused]).toEqual([true, false]);
    g.loading = false; hold.sync(true);
    expect(g.paused).toBe(true);
  });
  it('holds a launch until landscape or back', async () => {
    const { g, hold } = rig();
    g.racing = false;
    hold.sync(true);
    expect(g.shown).toBe(false);
    const a = hold.whenLandscape(true);
    expect([g.shown, g.asking]).toEqual([true, true]);
    hold.cancel(true);
    expect(await a).toBe(false);
    expect(g.shown).toBe(false);
    const b = hold.whenLandscape(true);
    hold.sync(false);
    expect(await b).toBe(true);
  });
  it('fails silently when the lock is refused', async () => {
    const no = () => Promise.reject(new Error('no'));
    const doc = { fullscreenEnabled: true, documentElement: { requestFullscreen: no } };
    expect(await lockLandscape({ userAgent: 'Android', doc, orientation: { lock: no } })).toBe(false);
    expect(await lockLandscape({ userAgent: 'iPhone', doc, orientation: { lock: async () => {} } })).toBe(false);
    expect(await lockLandscape({ userAgent: 'Android', doc, orientation: { lock: async () => {} } })).toBe(true);
  });
});

describe('phone content', () => {
  it('drops city modes and screens', () => {
    const modes = ['race', 'freeroam', 'gp'].map((mode) => ({ mode, available: true }));
    const c = { modes, mode: (m: string) => ({ mode: m, available: true }) };
    trimCatalog(c);
    expect(c.modes.map((m) => m.mode)).toEqual(['race', 'gp']);
    expect(c.mode('freeroam').available).toBe(false);
    expect(c.mode('race').available).toBe(true);
    expect(phoneScreen('map')).toBe(false);
    expect(phoneScreen('settings')).toBe(true);
  });
  it('drops desktop settings', () => {
    const tab = (id: string, ...keys: string[]): TabDef => ({ id, label: id, icon: '', intro: '', opts: () => keys.map((key) => ({ kind: 'toggle' as const, key, label: key, desc: '' })) });
    const tabs = [tab('graphics', 'quality', 'renderScale', 'cameraShake'), tab('controls', 'deadzone', 'invertPitch'), tab('interface', 'streetFeel', 'showTimer')];
    const keys = (pad: boolean) => phoneTabs(tabs, { pad, declared: () => false }).map((t) => [t.id, t.opts().map((o) => o.key)]);
    expect(keys(false)).toEqual([['controls', ['invertPitch']], ['interface', ['showTimer', 'cameraShake']]]);
    expect(keys(true)[0]).toEqual(['controls', ['deadzone', 'invertPitch']]);
    const g = phoneTabs(tabs, { pad: false, declared: (k) => k === 'renderScale' });
    expect(g[0].opts().map((o) => o.key)).toEqual(['renderScale', 'cameraShake']);
  });
  it('scopes styles', () => {
    expect(expand('.a,:is(.b,.c){top:2$}& .d{x:1}@media (x){.e{y:3~}}', 'S')).toBe('S .a,S :is(.b,.c){top:calc(var(--k) * 2)}S .d{x:1}@media (x){S .e{y:calc(var(--m) * 3)}}');
  });
});
