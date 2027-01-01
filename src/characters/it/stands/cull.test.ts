import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Seat, Sieve } from './cull';
import { Caster, fill, MIX, type Pose, type Spot } from './layout';
import { IA } from './material';

const poses: Pose[] = Array.from({ length: 40 }, (_, k) => {
  const g = Math.floor(k / 5), i = k % 5;
  return { id: `g${g}-${i}`, who: `g${g}`, i, n: 5, u: i * 0.4, q: 0.4, sit: 1, cls: g % 3, kind: 'grp', mo: 0, h: 1.3, hip: [0, 0.5, 0], neck: [0, 1, 0], piv: [[0, 0, 0], [0, 0, 0]], lods: [[0, 100], [0, 50], [0, 20]], old: 0 };
});
const spots: Spot[] = [];
for (let r = 0; r < 8; r++) for (let c = 0; c < 80; c++) spots.push({ x: c * 0.57, y: r * 0.45, z: r * 0.85, h: 0, seat: 0.42, sit: true });
const people = fill({ seed: 7, spots, covered: false, eye: [-30, -15] }, new Caster(poses), MIX);
const turn = new THREE.Vector4(0.7, 0.8, 0.6, 0.8), fit = new THREE.Vector4(1, 0.72, 1.2, 0.5);

function batch() {
  const data = new Float32Array(people.length * IA);
  people.forEach((p, i) => {
    const o = i * IA;
    data.set([p.x, p.y, p.z, p.scale, p.yaw, i, p.wide, p.lean], o);
    data.set([0, 100, p.pose, p.len, ...p.grp], o + 16);
  });
  return { data, n: people.length, flush() {} };
}
function camera(x: number, z: number, tx: number, tz: number) {
  const c = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 1000);
  c.position.set(x, 2, z); c.lookAt(tx, 2, tz); c.updateMatrixWorld();
  return c;
}
const ids = (B: { data: Float32Array; n: number }) => new Set(Array.from({ length: B.n }, (_, i) => B.data[i * IA + 5]!));

describe('grandstand sieve', () => {
  it('keeps everyone who shows on screen', () => {
    const seat = new Seat(turn, fit), all = batch().data, v = new THREE.Vector3(), G = new Float64Array(12);
    for (const cam of [camera(-20, -12, 40, -12), camera(20, -25, 20, 0), camera(10, -10, 60, -8)]) {
      const B = batch(), S = new Sieve([B], turn, fit);
      S.take(cam);
      const kept = ids(B);
      expect(B.n).toBeGreaterThan(0);
      expect(S.triangles).toBe(B.n * 100);
      people.forEach((_, i) => {
        seat.face(Seat.group(all, i * IA, G), 0, cam.position.x, cam.position.z);
        const over = seat.over(all[i * IA + 21]!);
        seat.place(all, i * IA, over);
        v.set(seat.x, all[i * IA + 1]! + 1, seat.z).project(cam);
        if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z < 1 && over < 0.97) expect(kept.has(i)).toBe(true);
      });
    }
  });

  it('drops people out of view and those hidden at grazing angles', () => {
    const B = batch(), S = new Sieve([B], turn, fit);
    S.take(camera(-30, -6, 60, -6));
    expect(B.n).toBeLessThan(people.length);
    const C = batch(), T = new Sieve([C], turn, fit);
    T.take(camera(20, -25, 20, -60));
    expect(C.n).toBe(0);
  });

  it('bounds how much of a group shows as the camera drifts', () => {
    const seat = new Seat(turn, fit), all = batch().data, G = new Float64Array(12);
    for (let i = 0; i < people.length; i += 23) {
      Seat.group(all, i * IA, G);
      const u = all[i * IA + 21]!;
      seat.face(G, 0, -10, -8);
      const least = seat.over(u, seat.widest(1.5));
      for (let a = 0; a < 6.3; a += 0.8) {
        seat.face(G, 0, -10 + 1.5 * Math.cos(a), -8 + 1.5 * Math.sin(a));
        expect(seat.over(u)).toBeGreaterThanOrEqual(least - 1e-9);
      }
    }
  });

  it('sifts again after the camera turns, and keeps all for several views', () => {
    const B = batch(), S = new Sieve([B], turn, fit), cam = camera(20, -25, 20, -60);
    S.take(cam);
    expect(S.follow(cam)).toBe(false);
    cam.lookAt(20, 2, 0);
    expect(S.follow(cam)).toBe(true);
    expect(B.n).toBeGreaterThan(0);
    const C = batch();
    new Sieve([C], turn, fit, () => true).take(camera(20, -25, 20, -60));
    expect(C.n).toBe(people.length);
  });
});
