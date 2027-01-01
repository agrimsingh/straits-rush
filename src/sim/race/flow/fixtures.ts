// Synthetic tracks for tests and headless batches.
import { createFallbackTrack } from '../../fallback/track';
import type { PickupDef, RoutePoint, TrackDef, TrackRuntime } from '../../trackTypes';

type P = Partial<RoutePoint>;
const pt = (x: number, z: number, o: P = {}): RoutePoint => ({ x, y: 0, z, width: 18, walls: 'none', shoulder: 6, ...o });

function smooth(c: RoutePoint[], loop: boolean): RoutePoint[] {
  const n = c.length, at = (i: number) => (loop ? c[(i + n) % n] : c[Math.max(0, Math.min(n - 1, i))]);
  const cr = (a: number, b: number, d: number, e: number, t: number) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
  const out: RoutePoint[] = [];
  for (let i = 0; i < (loop ? n : n - 1); i++) {
    const a = at(i - 1), b = at(i), d = at(i + 1), e = at(i + 2);
    const k = Math.max(1, Math.ceil(Math.hypot(d.x - b.x, d.z - b.z) / 20));
    for (let j = 0; j < k; j++) { const t = j / k; out.push({ ...b, x: cr(a.x, b.x, d.x, e.x, t), y: cr(a.y, b.y, d.y, e.y, t), z: cr(a.z, b.z, d.z, e.z, t) }); }
  }
  if (!loop) out.push(c[n - 1]);
  return out;
}

function dress(def: TrackDef): TrackDef {
  const t = createFallbackTrack({ ...def, shortcuts: [] });
  const pickups: PickupDef[] = [];
  for (let s = 200; s < t.length - 80; s += 420)
    for (const l of [-6, -2, 2, 6]) pickups.push({ kind: 'itemBox', row: `r${s}`, pos: t.pointAt(s, l) });
  for (let i = 0; i < 5; i++) pickups.push({ kind: 'coin', pos: t.pointAt(320 + i * 5, 3) });
  return { ...def, pickups, stub: true, inCity: false, killY: -25, createRuntime: (d) => createFallbackTrack(d) };
}

const common = { walls: 'both' as const, shoulder: 2 };

function loop(): TrackDef {
  const k = 0.85, q = (x: number, z: number, o: P = {}) => pt(x * k, z * k, o);
  const main = smooth([q(0, 0), q(0, -120), q(0, -220, common), q(-20, -280, common), q(-80, -300), q(-150, -290), q(-200, -250), q(-210, -190), q(-240, -150), q(-310, -150),
    q(-370, -200), q(-430, -200), q(-470, -150), q(-470, -40), q(-460, 60), q(-420, 120), q(-340, 130), q(-270, 100), q(-210, 120, { y: 3 }), q(-150, 170, { y: 5 }), q(-80, 180, { y: 3 }), q(-20, 140), q(0, 80)], true);
  const base: TrackDef = { id: 'test_loop', name: 'Test Loop', layout: 'circuit', laps: 3, main: { id: 'main', points: main } };
  const t = createFallbackTrack(base);
  const cut = [q(-150, -290), q(-185, -240, { width: 10, surface: 'grass' }), q(-235, -195, { width: 10, surface: 'grass' }), q(-265, -160, { width: 10 }), q(-310, -150)];
  const sStart = t.project(cut[0]).s, sEnd = t.project(cut[cut.length - 1]).s;
  return dress({ ...base, shortcuts: [{ id: 'cut', sStart, sEnd, requires: 'skill', kind: 'shortcut', points: smooth(cut, false) }],
    boostPads: [{ id: 'b1', shape: { sStart: 100, sEnd: 106, lateralMin: 0, lateralMax: 5 } }] });
}

function sprint(): TrackDef {
  const c: RoutePoint[] = [];
  for (let i = 0; i <= 18; i++) c.push(pt(i < 2 ? 0 : Math.sin(i * 0.8) * 70 + Math.sin(i * 0.27) * 60, -i * 90, i >= 7 && i < 11 ? { surface: 'water', width: 24 } : i >= 12 && i < 15 ? common : {}));
  c.push(pt(c[c.length - 1].x, c[c.length - 1].z - 120));
  const main = smooth(c, false);
  const len = createFallbackTrack({ id: 'x', name: 'x', layout: 'sprint', laps: 1, main: { id: 'main', points: main } }).length;
  const a = 40, b = len - 80;
  return dress({ id: 'test_sprint', name: 'Test Sprint', layout: 'sprint', laps: 1, main: { id: 'main', points: main }, params: { startS: a, finishS: b }, sectors: [a + (b - a) / 3, a + (2 * (b - a)) / 3] });
}

function streets(): TrackDef {
  const H = Math.PI / 2, w = { walls: 'both' as const, shoulder: 1.5, width: 17 }, d = { walls: 'left' as const, shoulder: 3, width: 18 };
  const arc = (cx: number, cz: number, a0: number, sw: number, o: P = w) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => pt(cx + 40 * Math.cos(a0 + sw * u), cz - 40 * Math.sin(a0 + sw * u), o));
  return dress({ id: 'test_streets', name: 'Test Streets', layout: 'circuit', laps: 2, main: { id: 'main', points: [
    pt(300, 200, d), pt(300, 120, d), ...arc(260, 40, 0, H, w), pt(200, 0, w), ...arc(160, -40, -H, -H), ...arc(80, -120, 0, H), pt(20, -160, w),
    ...arc(-60, -120, H, H), pt(-100, -40, w), ...arc(-140, 0, 0, -H), ...arc(-220, 80, H, H), pt(-260, 160, w), ...arc(-220, 260, 2 * H, H),
    pt(-100, 300, w), pt(0, 300, w), pt(100, 300, d), pt(180, 300, d), ...arc(260, 260, -H, H, d)] } });
}

const defs: Record<string, () => TrackDef> = { test_loop: loop, test_sprint: sprint, test_streets: streets };
export const FIXTURE_TRACKS = Object.keys(defs);
const built = new Map<string, TrackRuntime>();

export function fixtureDef(id: string): TrackDef | undefined { return defs[id]?.(); }
export function fixtureTrack(id: string): TrackRuntime {
  let t = built.get(id);
  if (!t) {
    const d = fixtureDef(id);
    if (!d) throw new Error(`Unknown fixture ${id}`);
    built.set(id, (t = createFallbackTrack(d)));
  }
  return t;
}
