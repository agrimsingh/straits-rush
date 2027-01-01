// Page helpers for drive.ts. A view is { boat, at, eye, look, fov, time }: the fleet is held `at` seconds on,
// and the camera stands on the bank at `eye` [x, z], `up` metres over the ground, looking at `look` on the boat.
const g = window.__game, sv = g.ctx.services, T = window.__trafficService;
for (let i = 0; i < 300 && !T.marine; i++) await new Promise((r) => setTimeout(r, 100));
const F = T.marine.fleet, step = F.step.bind(F);
let shift = 0, held = null;
F.step = (t, ...a) => step(held ?? t + shift, ...a);
const quiet = (n) => {
  const pipe = sv.get('pipeline');
  if (pipe) { const q = Object.create(pipe); q.render = () => {}; sv.provide('pipeline', q); }
  try { for (let i = 0; i < n; i++) g.step(1 / 30); } finally { if (pipe) sv.provide('pipeline', pipe); }
};
const boat = (id) => F.boats.find((b) => b.id === id);
const world = (b, x, y, z) => { const s = Math.sin(b.h), k = Math.cos(b.h); return [b.x + x * k + z * s, F.waterY + y, b.z - x * s + z * k]; };
const cam = (c, fov) => g.setCamera(c, true, fov || 55);
const city = () => window.__crowds?.sim?.city;
const floor = (x, z) => { const c = city(); const y = c?.floor?.(x, z); return Number.isFinite(y) ? y : g.ctx.world.groundHeight(x, z); };
const hold = (at) => { held = at; F.last = NaN; quiet(1); };
const release = () => { if (held !== null) { shift = held - g.ctx.world.clock; held = null; } };
const ready = async () => {
  for (let i = 0; i < 150; i++) {
    quiet(2);
    if (window.__riders) { g.render(1); quiet(1); const s = window.__riders.stats(); if (s.proven || s.broken) return s; }
    if (window.__log.some((m) => m.includes('riders'))) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  return window.__riders?.stats() ?? null;
};
const view = async (v) => {
  if (v.time !== undefined) await g.setEnv({ timeScale: 0, timeOfDay: v.time, weather: 'clear' });
  hold(v.at ?? 100);
  const b = boat(v.boat), at = world(b, ...(v.look ?? [0, 1.4, 0.5]));
  const eye = v.rel ? world(b, ...v.rel) : [v.eye[0], (v.y ?? floor(v.eye[0], v.eye[1])) + (v.up ?? 1.65), v.eye[1]];
  await cam([...eye, ...at], v.fov); quiet(3); await g.settle(30000);
  window.__crowds?.rewarm?.(); quiet(10);
  // Keep passers-by out of the foreground.
  for (let k = 0; k <= 8; k += 2) { const l = Math.hypot(at[0] - eye[0], at[2] - eye[2]) || 1; window.__crowds?.clearNear?.(eye[0] + ((at[0] - eye[0]) / l) * k, eye[2] + ((at[2] - eye[2]) / l) * k, 3); }
  quiet(6);
  await ready(); quiet(4);
  return { eye, at, boat: [b.x, b.z, b.h, b.v, b.livery] };
};
const side = (look) => { const r = window.__riders; if (!r) return null; if (look === null) r.setEnabled(false); else { r.enabled = true; r.tune(look); } return r.stats(); };
/** Moves the fleet alone, for finding views. */
const seek = (t) => { F.last = NaN; step(t, T.life.clock, T.life.scale, T.life.racing, 0); };
/** Turns the camera from where it stands to keep a moving boat in frame. */
const follow = async (id, eye, fov) => { const b = boat(id); await g.setCamera([...eye, ...world(b, 0, 1.7, 0.3)], false, fov); };
window.R = { follow, g, T, F, quiet, boat, world, cam, floor, hold, release, seek, ready, view, side };
