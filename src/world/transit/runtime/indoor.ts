/** Declares stations and train cabins to the shared indoor camera and light shaping. */
import * as THREE from 'three';
import { INDOOR_PLACES, addIndoorFixtures, addIndoorSpace, type IndoorFixtureDesc, type IndoorLook, type IndoorSpace } from '../../../render/lighting/indoor';
import type { Baker } from '../kit/bake';
import type { Frame } from '../walk';
import type { CarEnv } from './cabin';

/** Train cabins: bright, clean whites, glowing lamp strips and short-range bounce. */
export const CABIN_LOOK: Partial<IndoorLook> = {
  key: 0.15, adapt: 0.85, range: [-2, 2],
  spread: [1.2, 1.15], shadows: [0.8, 1.0], highlights: [0.95, 1.2], lift: 0.3, clarity: 0.15, glow: 1.0,
  white: [0, 1.5], balance: 0.6, saturation: 0.95, tame: 0.25,
  contact: 0.6, falloff: 0.2, bounce: 0.6, ceiling: 0.1, reach: 2.5,
};

/** Adjustments per stock type, from the tone of photos of each. */
export const STOCK_LOOK: Record<string, Partial<IndoorLook>> = {
  c951: { key: 0.108, white: [0, 1.9], lift: 0.1 },
  c830: { key: 0.13, white: [-0.4, -0.2], saturation: 0.88 },
  r151: { key: 0.165, white: [-0.6, 2.2], shadows: [0.95, 1.1] },
  c151b: { key: 0.17, white: [0.3, 1.2], shadows: [1.0, 1.15], saturation: 1.22 },
  c751a: { key: 0.16, white: [0.8, 3.6], shadows: [1.1, 1.25], lift: 0.1, saturation: 0.85 },
};

/** Adjustments for stations the shared profiles were not fitted to. */
export const STATION_LOOK: Record<string, Partial<IndoorLook>> = {
  'dhoby-ghaut': { key: 0.155, saturation: 1.15, shadows: [0.8, 0.95], highlights: [0.95, 1.1], lift: -0.2 },
  // Wide slope limits let flat halls gain contrast while contrasty platforms keep theirs.
  bayfront: { key: 0.122, spread: [1.16, 1.02], shadows: [0.75, 1.3], highlights: [0.85, 1.6], lift: 0.35, clarity: 0.19, white: [0.6, 2.6], saturation: 1.4 },
  'raffles-place': { lift: -0.3, white: [0.3, 2.8] },
};

const color = (c: readonly number[]) => new THREE.Color(c[0], c[1], c[2]);

/** The baker's fixtures in world space, normalised so an ordinary fitting of this station has strength 1. */
export function stationFixtures(b: Baker, f: Frame): IndoorFixtureDesc[] {
  const list = b.fixtures.filter((q) => q.zone >= 0 && q.power > 0);
  if (!list.length) return [];
  const mid = list.map((q) => q.power).sort((x, y) => x - y)[list.length >> 1];
  return list.map((q) => ({ position: f.w(...q.a), to: f.w(...q.b), color: color(q.color), range: q.range, focus: q.focus, strength: Math.min(2, Math.max(0.3, q.power / mid)) }));
}

export class TransitIndoor {
  private room: IndoorSpace; private cabin: IndoorSpace;
  private fixtures: IndoorFixtureDesc[];
  private off: (() => void) | null = null;
  private aboard: CarEnv | null = null;
  private at = { x: 1e9, z: 0 };

  constructor(id: string, b: Baker, f: Frame, private others: () => TransitIndoor[] = () => []) {
    this.room = addIndoorSpace({ kind: 'station', look: { ...INDOOR_PLACES[id], ...STATION_LOOK[id] } });
    this.cabin = addIndoorSpace({ kind: 'station', priority: 1, look: CABIN_LOOK });
    this.fixtures = stationFixtures(b, f);
  }

  /** `weight` is the enclosure at the camera; `ride` the train it is in. */
  update(weight: number, ride: { env: CarEnv; frame: Frame; stock: string; z: number } | null) {
    this.room.weight = ride ? 0 : weight;
    this.cabin.weight = ride ? 1 : 0;
    const env = ride?.env ?? null;
    const moved = ride && Math.hypot(ride.frame.x - this.at.x, ride.frame.z - this.at.z) > 0.5;
    if (env === this.aboard && !moved && (this.off !== null) === (weight > 0 || !!ride)) return;
    this.off?.(); this.off = null; this.aboard = env;
    if (ride) {
      this.cabin.look = { ...CABIN_LOOK, ...STOCK_LOOK[ride.stock] };
      const { frame: f, z } = ride, L = ride.env.lamp, out: IndoorFixtureDesc[] = [];
      this.at = { x: f.x, z: f.z };
      for (let i = -3; i <= 3; i++) for (const s of [-1, 1]) {
        const c = Math.round(z / 3) * 3 + i * 3;
        if (Math.abs(c) < ride.env.state.w) out.push({ position: f.w(s * L.x, L.y, c - 1.2), to: f.w(s * L.x, L.y, c + 1.2), range: 3.5, focus: 0.5, strength: 0.8, color: 0xfff8f0 });
      }
      this.off = addIndoorFixtures(out);
    } else if (weight > 0) this.off = addIndoorFixtures([...this.fixtures, ...this.others().flatMap((o) => o.fixtures)]);
  }

  dispose() { this.off?.(); this.off = null; this.room.release(); this.cabin.release(); }
}
