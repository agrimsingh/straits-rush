// Runs the handling team's drifting test driver along an arbitrary open path.
import { headingFrom, wrapAngle } from '../../../../core/math';
import { createBot } from '../../../kart/bot';
import type { KartState, KartWorld, Pose, TrackProbe } from '../../../kart/types';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** `pts` about 4 m apart. `half` is the room either side of the line. */
export function driftingDriver(pts: { x: number; y?: number; z: number }[], half: number, drift = true) {
  const n = pts.length, x = new Float64Array(n), y = new Float64Array(n), z = new Float64Array(n), h = new Float64Array(n), c = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const w = Math.min(3, i, n - 1 - i);
    for (let j = i - w; j <= i + w; j++) { x[i] += pts[j].x / (2 * w + 1); z[i] += pts[j].z / (2 * w + 1); }
    y[i] = pts[i].y ?? 0;
    if (i) c[i] = c[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); h[i] = headingFrom(x[b] - x[a], z[b] - z[a]); }
  const end = c[n - 1];
  const poseAt = (s: number, off: number): Pose => {
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const u = clamp((s - c[lo]) / Math.max(1e-6, c[lo + 1] - c[lo]), 0, 1), over = Math.max(0, s - end);
    const a = wrapAngle(h[lo] + wrapAngle(h[lo + 1] - h[lo]) * u);
    return { x: x[lo] + (x[lo + 1] - x[lo]) * u - Math.cos(a) * off - Math.sin(a) * over, y: y[lo] + (y[lo + 1] - y[lo]) * u, z: z[lo] + (z[lo + 1] - z[lo]) * u + Math.sin(a) * off - Math.cos(a) * over, heading: a };
  };
  let cur = 0;
  const probe = (px: number, _y: number, pz: number): TrackProbe => {
    let bd = Infinity, s = c[cur], off = 0;
    for (let i = Math.max(0, cur - 2), stop = Math.min(n - 1, cur + 14); i < stop; i++) {
      const dx = x[i + 1] - x[i], dz = z[i + 1] - z[i], l = Math.max(1e-6, c[i + 1] - c[i]);
      const u = clamp(((px - x[i]) * dx + (pz - z[i]) * dz) / (l * l), 0, 1), ex = px - x[i] - dx * u, ez = pz - z[i] - dz * u;
      if (ex * ex + ez * ez < bd) { bd = ex * ex + ez * ez; cur = i; s = c[i] + l * u; off = (ex * dz - ez * dx) / l; }
    }
    const q = poseAt(s, 0);
    return { s, length: end + 400, offset: off, halfWidth: half, heading: q.heading, centre: { x: q.x, y: q.y, z: q.z } };
  };
  // The line itself is taken as clear road; the kart's own state still ends a drift off it.
  const world: KartWorld = {
    ground: (_x, gy, _z, _u, out) => { out.y = gy; out.ramp = false; out.surface = 'road'; return out; },
    walls: () => 0, killY: -1e4, respawn: () => poseAt(c[cur], 0), probe, poseAt,
  };
  const bot = createBot({ drift });
  return (k: KartState) => { const b = bot.drive(k, world); return { throttle: b.throttle, brake: b.brake, steer: b.steer, drift: b.drift }; };
}

/** Drifts through sharp junction corners and carries the boost out. With `drift` off it grips the same corners. */
export function cornerDriver(pts: { x: number; z: number }[], entry = 25, drift = true) {
  const n = pts.length, c = [0];
  for (let i = 1; i < n; i++) c.push(c[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const idx = (s: number) => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (c[m] < s) lo = m + 1; else hi = m; } return lo; };
  const hd = (s: number) => { const a = pts[idx(s - 6)], b = pts[idx(s + 6)]; return b === a ? 0 : headingFrom(b.x - a.x, b.z - a.z); };
  const corners: { s: number; dir: number; out: number; exit: number; used: boolean }[] = [];
  for (let s = 40; s < c[n - 1] - 40; s += 4) {
    const t = wrapAngle(hd(s + 28) - hd(s - 28));
    if (Math.abs(t) < 0.75) continue;
    let best = s, bt = Math.abs(t);
    for (let q = s; q < s + 40; q += 2) { const u = Math.abs(wrapAngle(hd(q + 16) - hd(q - 16))); if (q === s || u > bt) { bt = u; best = q; } }
    const out = hd(best + 32), tot = wrapAngle(out - hd(best - 32));
    if (Math.abs(tot) > 0.75 && Math.abs(tot) < 2.2) corners.push({ s: best, dir: Math.sign(tot), out, exit: best + 30, used: false });
    s = best + 40;
  }
  let cur = 0, k0: (typeof corners)[number] | null = null, held = 0;
  return (k: KartState) => {
    let bd = Infinity;
    for (let i = cur, e = Math.min(n, cur + 12); i < e; i++) { const d = Math.hypot(pts[i].x - k.pos.x, pts[i].z - k.pos.z); if (d < bd) { bd = d; cur = i; } }
    const s = c[cur], v = k.speed;
    const aim = (q: { x: number; z: number }) => wrapAngle(headingFrom(q.x - k.pos.x, q.z - k.pos.z) - k.heading);
    const look = k0 || corners.some((z) => Math.abs(z.s - s) < 30) ? clamp(5 + v * 0.3, 6, 11) : clamp(6 + v * 0.4, 7, 16);
    const out = { throttle: 1, brake: 0, steer: clamp(aim(pts[idx(s + look)]) * 3, -1, 1), drift: false };
    if (!k0) {
      const q = corners.find((z) => !z.used && z.s > s);
      if (q) {
        const d = q.s - s;
        if (d < 70 && v > entry + 1 && d < (drift ? 30 : 18) + (v - entry) * 3) { out.throttle = 0; out.brake = v > entry + 3 ? 1 : 0; }
        if (drift && d < 12 + v * 0.75) { q.used = true; if (v > 17 && k.mode === 'ground' && bd < 5) { k0 = q; held = 0; } }
        else if (!drift && d < 4) q.used = true;
      }
      if (!k0) return out;
    }
    held += 1 / 120;
    out.throttle = 1; out.brake = 0; out.drift = true;
    const stop = () => { k0 = null; out.drift = false; return out; };
    if (!k.driftDir) { if (held > 0.5) return stop(); out.steer = k0.dir * 0.6; return out; }
    const d = k0.dir, left = wrapAngle(k0.out - k.heading) * d;
    const err = aim(pts[idx(Math.max(s + 14, k0.s + 14))]) * d;
    if (left < 0.12 || held > 3.5 || bd > 12 || (s > k0.exit && k.driftLevel > 0)) return stop();
    out.steer = d * (err > 0.45 ? 1 : err > 0.12 ? 0.75 : -1);
    return out;
  };
}
