// Fullerton Road stretch, from the south end of Esplanade Bridge to the head of Collyer Quay.
const FROM = [124, 4, -510], TO = [44, 4, -208];

const vec = (v) => (Array.isArray(v) ? v.slice(0, 3) : v && [v.x, v.y, v.z]);

/** Accept the camera shapes other tools use and return something `__game.setCamera` takes. */
export function toView(c, i = 0) {
  const id = String(c.id ?? c.name ?? i);
  const src = c.cam ?? c.camera?.pose ?? c.camera ?? c;
  if (typeof src === 'string' || Array.isArray(src)) return { id, cam: src, time: c.time };
  const hfov = src.hfov ?? c.hfov;
  const fov = src.fov ?? src.fovDeg ?? c.fov ?? (hfov ? (2 * Math.atan(Math.tan((hfov * Math.PI) / 360) / (16 / 9)) * 180) / Math.PI : 60);
  const position = vec(src.pos ?? src.position ?? src.eye), target = vec(src.target ?? src.at ?? src.look ?? src.lookAt);
  if (!position) return null;
  return { id, time: c.time ?? src.time, cam: target ? { position, target, fov } : { position, bearingDeg: src.bearingDeg ?? src.bearing ?? 0, pitchDeg: src.pitchDeg ?? src.pitch ?? 0, fov } };
}

export function stretchPlan(track, night, views, { seconds = 8 } = {}) {
  const near = (p) => track.points.reduce((b, q, i) => (Math.hypot(q[0] - p[0], q[2] - p[2]) < Math.hypot(track.points[b][0] - p[0], track.points[b][2] - p[2]) ? i : b), 0);
  const points = track.points.slice(near(FROM), near(TO) + 1);
  const base = { seconds, segments: 4, perSegment: true };
  const roam = (id, time, extra) => ({ ...base, id, kind: 'roam', q: `mode=freeroam&hud=0&time=${time}`, points, closed: false, speed: 25, ...extra });
  const list = [
    { ...base, id: 'stretch-race', kind: 'race', q: 'track=marina-night&autoplay=1&countdown=0', span: [FROM, TO], segments: 3 },
    { ...base, id: 'stretch-race-day', kind: 'race', q: 'track=marina-night&autoplay=1&countdown=0&time=15', span: [FROM, TO], segments: 3 },
    roam('stretch-night', night),
    roam('stretch-day', 15),
  ];
  const groups = new Map();
  for (const v of (Array.isArray(views) ? views : views.shots ?? views.cameras ?? views.views ?? []).map(toView).filter(Boolean)) {
    const t = Number.isFinite(Number(v.time)) && v.time != null ? Number(v.time) : night;
    if (!groups.has(t)) groups.set(t, []);
    groups.get(t).push(v);
  }
  for (const [t, vs] of groups) list.push(roam(`stretch-views-${t}`, t, { points: undefined, views: vs, seconds: Math.max(seconds, vs.length) }));
  return list;
}
