import { describe, expect, it } from 'vitest';
import set from './shots.json';
import fid from './fidelity.json';
import city from './city.json';
import indoor from './indoor.json';
import laps from './laps.json';
import { clock, hourOf, layout, snapToRoute, viewPose, type ShotSet } from './lib';

const shots = set as unknown as ShotSet;
const line = { center: [0, 1, 2, 3, 4].map((i) => ({ x: i * 10, y: 4, z: 0 })), s: [0, 10, 20, 30, 40] };

describe('lookdev shots', () => {
  it('has a valid shot set', () => {
    expect(new Set(shots.shots.map((s) => s.id)).size).toBe(shots.shots.length);
    for (const s of shots.shots) expect(s.kind === 'photo' ? s.ref : s.near?.length === 2).toBeTruthy();
  });
  it('pairs every scored view with a reference', () => {
    for (const x of [set, fid, city, indoor, laps] as unknown as ShotSet[]) for (const s of x.shots) expect(s.ref, s.id).toBeTruthy();
  });
  it('aims fixed cameras', () => {
    const f = fid as unknown as ShotSet;
    for (const s of f.shots) expect(s.kind === 'view' ? s.eye && s.at : s.kind === 'photo' ? s.ref : s.near).toBeTruthy();
    const p = viewPose({ id: 'v', title: 'v', kind: 'view', time: 12, eye: [0, 0, 0], at: [10, 10, 0] });
    expect(p.bearingDeg).toBeCloseTo(90);
    expect(p.pitchDeg).toBeCloseTo(45);
  });
  it('has a valid citywide set', () => {
    const c = city as unknown as ShotSet;
    expect(new Set(c.shots.map((s) => s.id)).size).toBe(c.shots.length);
    for (const s of c.shots) expect(s.area && (s.kind === 'photo' ? s.ref : s.track && s.near && s.eye && s.at)).toBeTruthy();
  });
  it('spreads chase views over all five laps', () => {
    const l = laps as unknown as ShotSet;
    expect(new Set(l.shots.map((s) => s.id)).size).toBe(l.shots.length);
    const n = new Map<string, number>();
    for (const s of l.shots) { expect(s.kind === 'chase' && s.near && s.weather, s.id).toBeTruthy(); n.set(s.track!, (n.get(s.track!) ?? 0) + 1); }
    expect(n.size).toBe(5);
    for (const k of n.values()) expect(k).toBeGreaterThanOrEqual(5);
  });
  it('matches weather on daytime views', () => {
    for (const x of [set, city] as unknown as ShotSet[]) for (const s of x.shots) if (typeof s.time === 'number' && s.time < 19) expect(['clear', 'cloudy', 'overcast', 'haze', 'rain'], s.id).toContain(s.weather);
  });
  it('snaps to the route facing along it', () => {
    const r = snapToRoute(line, [21, 5]);
    expect(r.s).toBe(20);
    expect(r.dist).toBeCloseTo(Math.hypot(1, 5));
    expect(r.pose.heading).toBeCloseTo(-Math.PI / 2); // facing east
    expect(snapToRoute(line, [30, 0], 20).s).toBe(10);
    expect(snapToRoute(line, [41, 0]).s).toBe(30);
    expect(snapToRoute({ ...line, s: [0, 10, 20, 30, 0] }, [10, 0], 10).s).toBe(20);
  });
  it('resolves times', () => {
    const s = shots.shots[0];
    expect(hourOf(shots, { ...s, time: 'default' }, 20)).toBe(20);
    expect(clock(19.4)).toBe('19:24');
  });
  it('keeps images inside the sheet', () => {
    const im = { src: 0, aspect: 1.5, tag: 'a' };
    const L = layout([{ title: 't', sub: 's', left: im, right: im }, { title: 't', sub: 's', right: im }], 'x');
    for (const o of L.ops) if (o.k === 'img') expect(o.x + o.w <= L.width && o.y + o.h <= L.height).toBe(true);
  });
});
