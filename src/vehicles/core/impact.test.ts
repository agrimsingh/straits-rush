import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { recordContact } from '../../sim/contact';
import type { TimedSimEvent } from '../../sim/events';
import { createArena } from '../../sim/registry';
import type { SimApi } from '../../sim/sim';
import { createKartState } from '../../sim/types';
import { racerInfo } from './catalog';
import { Drive, inputFromKart } from './drive';
import { rigPose } from './ik';
import { attachImpacts, bumpStrength, gradeOf, ImpactMotion, impactsOn, wallStrength, type Strike } from './impact';
import { createRig } from './rig';
import { createAnimator } from '../rig';
import { recoilDir } from '../rig/recoil';

const DT = 1 / 60;
const SECONDS = [0.95, 1.36, 1.9, 2.3];

function rig() {
  const d = new Drive(0), m = (d.impact = new ImpactMotion(0));
  d.s.recoil = m.recoil;
  return { d, m, run: (sec: number, each?: () => void) => { for (let i = 0; i < Math.round(sec / DT); i++) { d.step(DT); each?.(); } } };
}
const strike = (level: number, left: number, forward = 0, o: Partial<Strike> = {}): Strike => ({ level, left, forward, seconds: SECONDS[level], ...o });

/** World positions of body points after applying the motion. */
function body(d: Drive) {
  const root = new THREE.Group(), pivot = new THREE.Group(), base = new THREE.Quaternion();
  root.add(pivot);
  root.rotation.y = d.yaw + d.spin;
  pivot.position.y = 0.5 + d.lift;
  d.impact!.place(root, pivot, base, d.yaw + d.spin);
  root.updateMatrixWorld(true);
  return (x: number, y: number, z: number) => new THREE.Vector3(x, y - 0.5, z).applyMatrix4(pivot.matrixWorld);
}

function peaks(o: Strike) {
  const { d, m, run } = rig();
  m.strike(o);
  const p = { yaw: 0, lift: 0, shove: 0, tilt: 0 };
  run(3, () => {
    p.yaw = Math.max(p.yaw, Math.abs(m.yaw)); p.lift = Math.max(p.lift, d.lift);
    p.shove = Math.max(p.shove, Math.hypot(m.x, m.z)); p.tilt = Math.max(p.tilt, Math.hypot(m.tx, m.tz));
  });
  return p;
}

function fakeSim(n = 2) {
  const karts = Array.from({ length: n }, (_, i) => createKartState(i));
  const sim = { karts, services: {}, tick: 100, time: 1, track: {} } as unknown as SimApi & { tick: number };
  const views = karts.map((k) => { const drive = new Drive(k.id); drive.s.kart = k; inputFromKart(k, drive.input); return { drive }; });
  return { sim, karts, views };
}
const ev = (e: object) => ({ tick: 100, time: 1, kart: 0, ...e }) as unknown as TimedSimEvent;
const stepAll = (views: { drive: Drive }[], n = 6) => { for (let i = 0; i < n; i++) for (const v of views) v.drive.step(DT); };

describe('impact reactions', () => {
  it('switches off with ?impacts=0', () => {
    expect(impactsOn('')).toBe(true);
    expect(impactsOn('impacts=0')).toBe(false);
    const { sim, views } = fakeSim();
    expect(attachImpacts(sim, views, { params: { raw: new URLSearchParams('impacts=0') } })).toBeNull();
    expect(views[0].drive.impact).toBeNull();
    expect(views[0].drive.s.recoil).toBeUndefined();
  });

  it('turns the nose and throws the body away from the struck flank', () => {
    for (let lv = 0; lv < 4; lv++) for (const calm of [false, true]) for (const left of [-1, 1]) {
      const { d, m, run } = rig();
      m.strike(strike(lv, left, 0, { calm }));
      run(0.1);
      const at = body(d), mid = at(0, 0.5, 0), nose = at(0, 0.5, -1).sub(mid), top = at(0, 1.2, 0).sub(mid);
      // +X is right.
      expect(Math.sign(nose.x)).toBe(-left);
      expect(Math.sign(top.x)).toBe(-left);
      expect(Math.sign(mid.x)).toBe(-left);
      expect(Math.sign(m.recoil.left)).toBe(left);
    }
  });

  it('picks the side from a small offset on hits from behind or in front', () => {
    for (const f of [1, -1]) for (const l of [-0.08, 0.08]) {
      const { m, run } = rig();
      m.strike(strike(2, l, f));
      run(0.1);
      expect(Math.sign(m.yaw)).toBe(Math.sign(l));
      expect(Math.sign(m.x)).toBe(-Math.sign(l));
    }
    const { m } = rig();
    m.strike(strike(1, 0, 1), -0.8);
    expect(m.recoil.side).toBe(-1);
  });

  it('grows with each level', () => {
    const p = [0, 1, 2, 3].map((lv) => peaks(strike(lv, 1)));
    for (let i = 1; i < 4; i++) { for (const k of ['lift', 'shove'] as const) expect(p[i][k]).toBeGreaterThan(p[i - 1][k]); expect(p[i].yaw).toBeGreaterThan(p[i - 1].yaw - 0.3); }
    expect(p[0].yaw).toBeLessThan(1);
    expect(p[1].yaw).toBeGreaterThan(Math.PI * 2);
    expect(p[1].tilt).toBeLessThan(0.6);
    expect(p[2].tilt).toBeGreaterThan(5);
  });

  it('starts fast, stops slowly and returns to rest', () => {
    for (let lv = 0; lv < 4; lv++) {
      const { d, m, run } = rig();
      m.strike(strike(lv, 1, 0.4));
      const ys: number[] = [0];
      run(SECONDS[lv] - 0.05, () => ys.push(m.yaw));
      const early = Math.abs(ys[12] - ys[6]), late = Math.abs(ys[ys.length - 1] - ys[ys.length - 7]);
      expect(early).toBeGreaterThan(late * 3);
      run(1.5);
      expect([d.spin, d.lift, m.x, m.z, m.tx, m.tz, m.recoil.left]).toEqual([0, 0, 0, 0, 0, 0, 0]);
      expect(m.live).toBe(false);
    }
  });

  it('bounces a slam off one edge into a lower second flight', () => {
    const { d, m, run } = rig();
    m.strike(strike(3, 1));
    const hs: number[] = [], ts: number[] = [];
    run(SECONDS[3], () => { hs.push(d.lift); ts.push(Math.hypot(m.tx, m.tz)); });
    let down = 30;
    for (let i = 30; i < 70; i++) if (hs[i] < hs[down]) down = i;
    expect(hs[down]).toBeLessThan(0.35);
    expect(ts[down + 1] - ts[down - 1]).toBeGreaterThan(0.1);
    const second = Math.max(...hs.slice(down));
    expect(second).toBeGreaterThan(0.4);
    expect(second).toBeLessThan(Math.max(...hs) * 0.7);
  });

  it('keeps the wheels down on a light bump', () => {
    const { d, m, run } = rig();
    m.jolt(0, 1, bumpStrength(3));
    let lift = 0, roll = 0;
    run(0.5, () => { lift = Math.max(lift, d.lift); roll = Math.max(roll, d.s.roll); });
    expect(lift).toBeLessThan(0.03);
    expect(roll).toBeGreaterThan(0.08);
  });

  it('keeps the body above the road', () => {
    const pts = [[-0.7, 0, -0.6], [0.7, 0, -0.6], [-0.7, 0, 0.6], [0.7, 0, 0.6], [0, 1.25, 0.1], [0, 0.2, -0.9], [0, 0.2, 0.9]];
    for (let lv = 0; lv < 4; lv++) for (let a = 0; a < 6.28; a += 0.7) {
      const { d, m, run } = rig();
      m.strike(strike(lv, Math.sin(a), Math.cos(a)));
      let low = 1;
      run(SECONDS[lv], () => { const at = body(d); for (const [x, y, z] of pts) low = Math.min(low, at(x, y, z).y); });
      expect(low).toBeGreaterThan(-0.06);
    }
  });

  it('calms down under reduced motion', () => {
    for (let lv = 0; lv < 4; lv++) {
      const full = peaks(strike(lv, 1)), calm = peaks(strike(lv, 1, 0, { calm: true }));
      expect(calm.yaw).toBeLessThan(1);
      expect(calm.tilt).toBeLessThan(full.tilt);
      expect(calm.shove).toBeLessThan(full.shove);
      expect(calm.lift).toBeLessThan(0.4);
    }
  });

  it('scales bumps with closing speed and weight share', () => {
    const s = [1, 2, 3.5, 6, 9, 14].map((c) => bumpStrength(c));
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThan(s[i - 1]);
    expect(bumpStrength(5, 0.65)).toBeGreaterThan(bumpStrength(5, 0.35));
    expect(bumpStrength(NaN)).toBe(0);
    expect(wallStrength(18)).toBeGreaterThan(wallStrength(6));
  });

  it('jolts both karts apart and away from walls', () => {
    const { sim, karts, views } = fakeSim();
    karts[1].pos.x = -1.9; // on the left
    const im = attachImpacts(sim, views, { params: { raw: new URLSearchParams() } })!;
    expect(im.on(ev({ type: 'bump', other: 1, impact: 8 }))).toBe(true);
    stepAll(views);
    expect(views[0].drive.spin).toBeLessThan(0);
    expect(views[1].drive.spin).toBeGreaterThan(0);
    expect(views[0].drive.s.recoil!.left).toBeLessThan(0);
    stepAll(views, 120);
    im.on(ev({ type: 'wallHit', tick: 400, impact: 12, normal: { x: -1, y: 0, z: 0 } }));
    stepAll(views);
    expect(views[0].drive.spin).toBeGreaterThan(0);
    expect(im.on(ev({ type: 'hop' }))).toBe(false);
  });

  it('uses a fresh contact once and falls back otherwise', () => {
    const { sim, karts, views } = fakeSim();
    const im = attachImpacts(sim, views, { params: { raw: new URLSearchParams() } })!;
    const r = views[0].drive.s.recoil!;
    recordContact(sim, 0, 0, -1, 0, { level: 3, item: 'sky_toll', seconds: 2.3, soft: false });
    im.on(ev({ type: 'hit', kind: 'tumble', source: 'sky_toll' }));
    stepAll(views);
    expect([r.level, r.side]).toEqual([3, 1]);
    expect(views[0].drive.s.emote).toBe('hit');
    stepAll(views, 200);
    // Stale contact: grade from the event, side from the attacker on the left.
    karts[1].pos.x = -5;
    karts[0].effects.push({ kind: 'spinout', time: 1.2 });
    im.on(ev({ type: 'hit', tick: 900, kind: 'spinout', source: 'x', by: 1 }));
    stepAll(views);
    expect([r.level, r.side]).toEqual([1, -1]);
    stepAll(views, 200);
    im.on(ev({ type: 'hit', tick: 1500, kind: 'spinout', source: 'hazard' }));
    stepAll(views);
    expect(Math.abs(views[0].drive.spin)).toBeGreaterThan(0.1);
    expect(gradeOf('tumble', 1.9, undefined).level).toBe(2);
    expect(gradeOf('spinout', 0.8, undefined).level).toBe(0);
  });

  it('only jolts on soft hits and ignores blocked ones', () => {
    const { sim, views } = fakeSim();
    const im = attachImpacts(sim, views, { params: { raw: new URLSearchParams() } })!;
    im.on(ev({ type: 'hit', kind: 'tumble', source: 'x', blocked: true }));
    stepAll(views);
    expect(views[0].drive.impact!.active).toBe(false);
    recordContact(sim, 0, 0, 1, 0, { level: 2, item: 'homing_kite', seconds: 2, soft: true });
    im.on(ev({ type: 'hit', kind: 'tumble', source: 'homing_kite' }));
    let top = 0;
    for (let i = 0; i < 90; i++) { stepAll(views, 1); top = Math.max(top, Math.abs(views[0].drive.spin)); }
    expect(top).toBeGreaterThan(0.1);
    expect(top).toBeLessThan(1);
  });

  it('reacts to a real collision without touching the simulation', () => {
    const run = (on: boolean) => {
      const sim = createArena({ config: { racers: [{ kind: 'player' }, { kind: 'player' }] } });
      sim.teleport(0, { pos: { x: 0, y: 0, z: 0 }, heading: 0 });
      sim.teleport(1, { pos: { x: -4, y: 0, z: 0 }, heading: -0.5 });
      const views = sim.karts.map((k) => { const drive = new Drive(k.id); drive.s.kart = k; return { drive }; });
      const im = on ? attachImpacts(sim, views, { params: { raw: new URLSearchParams() } }) : null;
      if (im) sim.on((e) => im.on(e));
      sim.forced.set(0, { throttle: 1 }); sim.forced.set(1, { throttle: 1 });
      let moved = 0;
      for (let i = 0; i < 180; i++) {
        sim.step(2);
        views.forEach((v, j) => { inputFromKart(sim.karts[j], v.drive.input); v.drive.step(DT); });
        moved = Math.max(moved, Math.abs(views[0].drive.spin));
      }
      return { moved, pos: sim.karts.map((k) => [k.pos.x, k.pos.z]) };
    };
    const a = run(true), b = run(false);
    expect(a.moved).toBeGreaterThan(0.02);
    expect(a.pos).toEqual(b.pos);
  });

  it('throws the arms up in a tumble and back to the wheel after', () => {
    const r = createRig(), g = new THREE.Group();
    g.add(r.root);
    const a = createAnimator({ object: g, rig: r, style: { idle: 0 }, setLod() {} }, racerInfo('mika')!);
    const { d, m, run } = rig();
    const go = (sec: number) => { run(sec, () => a.update(DT, d.s)); g.updateMatrixWorld(true); return rigPose(r, r.bones.handR, new THREE.Vector3()).y; };
    const y0 = go(0.5);
    m.strike(strike(2, 1));
    d.trigger('hit', 1.9);
    expect(go(0.5)).toBeGreaterThan(y0 + 0.2);
    expect(Math.abs(go(2.5) - y0)).toBeLessThan(0.03);
  });

  it('throws every driver away from the contact', () => {
    for (const id of ['mika', 'nadia', 'dev', 'lumi', 'kilo', 'reserve_a']) for (const left of [1, -1]) {
      const r = createRig(), g = new THREE.Group();
      g.add(r.root);
      const a = createAnimator({ object: g, rig: r, style: { idle: 0 }, setLod() {} }, racerInfo(id)!);
      const { d, m, run } = rig();
      const go = (sec: number) => { run(sec, () => a.update(DT, d.s)); g.updateMatrixWorld(true); return rigPose(r, r.bones.head, new THREE.Vector3()); };
      d.input.speed = 20;
      const x0 = go(0.5).x;
      m.strike(strike(1, left));
      d.trigger('hit', 1.2);
      expect(recoilDir(d.s, 'hit', 7)).toBe(left);
      expect(recoilDir(d.s, 'cheer', 7)).toBe(7);
      expect((x0 - go(0.25).x) * left).toBeGreaterThan(0.08);
    }
  });
});
