/** Chooses camera viewpoints for course previews. Pure, so it runs in tests and in the capture page. */
export interface V3 { x: number; y: number; z: number }
export interface View { id: string; label: string; source: 'track' | 'guide' | 'auto'; pos: V3; target: V3; fov: number; prior: number }
export interface RoutePoint { s: number; pos: V3; halfWidth: number; kind: string }
export interface Route { length: number; loop: boolean; start: number; end: number; points: RoutePoint[] }
export interface Section { name: string; tag?: string; s0: number; s1: number }
export interface Landmark { id: string; pos: V3; height: number }

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const flat = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);

export function vec(v: any): V3 | null {
  if (Array.isArray(v)) return v.length >= 3 && v.slice(0, 3).every(num) ? { x: v[0], y: v[1], z: v[2] } : null;
  return v && num(v.x) && num(v.y) && num(v.z) ? { x: v.x, y: v.y, z: v.z } : null;
}

/** Point on the route at distance s. */
export function routeAt(r: Route, s: number): RoutePoint {
  const P = r.points, n = P.length;
  const d = r.loop ? ((s % r.length) + r.length) % r.length : clamp(s, 0, r.length);
  const i = clamp(Math.floor((d / r.length) * (r.loop ? n : n - 1)), 0, n - 1);
  const a = P[i], b = P[r.loop ? (i + 1) % n : Math.min(n - 1, i + 1)];
  const span = (b.s > a.s ? b.s : r.length) - a.s, k = span > 0 ? clamp((d - a.s) / span, 0, 1) : 0;
  return { s: d, kind: a.kind, halfWidth: a.halfWidth, pos: { x: a.pos.x + (b.pos.x - a.pos.x) * k, y: a.pos.y + (b.pos.y - a.pos.y) * k, z: a.pos.z + (b.pos.z - a.pos.z) * k } };
}

export function nearest(r: Route, p: V3): RoutePoint {
  let best = r.points[0], bd = Infinity;
  for (const q of r.points) { const d = flat(q.pos, p) + Math.abs(q.pos.y - p.y) * 0.5; if (d < bd) { bd = d; best = q; } }
  return best;
}

const KEY = /hero|preview|cover|signature|showcase|key/i;
const DULL = /^(start|grid|opening|finish)/i;
const MAPLIKE = /overview|top|plan|map/i;

/** Reads loosely shaped viewpoints: {pos|eye|position|from, target|at|lookAt|to, fov}. */
export function readViews(list: unknown, source: View['source'], r: Route, sections: Section[] = []): View[] {
  const arr = Array.isArray(list) ? list : list && typeof list === 'object' ? ('pos' in list || 'eye' in list || 'position' in list ? [list] : Object.entries(list).map(([id, v]) => ({ id, ...(v as object) }))) : [];
  const out: View[] = [];
  arr.forEach((v: any, i) => {
    if (!v || typeof v !== 'object') return;
    const pos = vec(v.pos ?? v.eye ?? v.position ?? v.camera ?? v.from), target = vec(v.target ?? v.at ?? v.lookAt ?? v.look ?? v.to);
    if (!pos || !target || Math.hypot(pos.x - target.x, pos.y - target.y, pos.z - target.z) < 1) return;
    const id = String(v.id ?? v.name ?? `view${i + 1}`), label = String(v.label ?? v.title ?? v.name ?? '');
    const fov = num(v.fov) ? v.fov : num(v.fovDeg) ? v.fovDeg : num(v.hfov) ? (2 * Math.atan(Math.tan((v.hfov * Math.PI) / 360) * 9 / 16) * 180) / Math.PI : 55;
    const here = nearest(r, pos), above = pos.y - here.pos.y;
    const pitch = Math.atan2(pos.y - target.y, flat(pos, target));
    let prior = 1 - i * 0.05;
    if (KEY.test(id) || KEY.test(label)) prior += 10;
    if (DULL.test(id)) prior -= 0.8;
    if (MAPLIKE.test(id) || above > 120 || pitch > 0.6) prior -= 1.5;
    const sec = sections.find((q) => here.s >= q.s0 && here.s <= q.s1);
    if (sec && KEY.test(sec.tag ?? '')) prior += 0.8;
    if (sec && label && sec.name.toLowerCase() === label.toLowerCase() && KEY.test(sec.tag ?? '')) prior += 0.4;
    out.push({ id, label, source, pos, target, fov: clamp(fov, 25, 80), prior });
  });
  return out.sort((a, b) => b.prior - a.prior);
}

const KIND: Record<string, number> = { water: 0.7, bridge: 0.6, glide: 0.5, deck: 0.3, road: 0, interior: -1.5, gap: -1, air: -0.6, rail: -0.8, scripted: -1.2 };

/** Elevated chase views over the most promising stretches of any route. */
export function autoViews(r: Route, sections: Section[] = [], marks: Landmark[] = [], count = 3): View[] {
  if (r.points.length < 2 || r.length <= 0) return [];
  const span = Math.max(1, r.end - r.start), ahead = clamp(span * 0.12, 40, 110);
  const cands: View[] = [];
  const steps = 48;
  for (let i = 0; i < steps; i++) {
    const s = r.start + (span * (i + 0.5)) / steps;
    if (!r.loop && s + ahead > r.length) continue;
    const a = routeAt(r, s), m = routeAt(r, s + ahead * 0.5), b = routeAt(r, s + ahead), far = routeAt(r, s + ahead * 2);
    const chord = flat(a.pos, b.pos);
    if (chord < ahead * 0.6) continue;
    const dx = (b.pos.x - a.pos.x) / chord, dz = (b.pos.z - a.pos.z) / chord;
    // A gentle bend reads better than a dead straight or a hairpin.
    const bend = Math.abs((m.pos.x - a.pos.x) * dz - (m.pos.z - a.pos.z) * dx) / ahead;
    let prior = (KIND[a.kind] ?? 0) + (KIND[m.kind] ?? 0) * 0.5 + (bend > 0.02 && bend < 0.14 ? 0.4 : 0) + (flat(a.pos, far.pos) / (ahead * 2)) * 0.5;
    const sec = sections.find((q) => m.s >= q.s0 && m.s <= q.s1);
    if (sec && KEY.test(`${sec.tag} ${sec.name}`)) prior += 1.5;
    if (i < 2) prior -= 0.5;
    let lift = 0, bestMark = 0;
    for (const l of marks) {
      const d = flat(a.pos, l.pos);
      if (d < 80 || d > 1400) continue;
      const facing = ((l.pos.x - a.pos.x) * dx + (l.pos.z - a.pos.z) * dz) / d;
      if (facing < 0.9) continue;
      const w = clamp((l.height / d) * 3, 0, 1) * facing;
      if (w > bestMark) { bestMark = w; lift = clamp((l.height * 0.35 * chord) / d, 0, chord * 0.12); }
    }
    prior += bestMark;
    const inside = a.kind === 'interior';
    const h = inside ? 2.5 : clamp(a.halfWidth * 0.75, 5, 10);
    const side = inside ? 0 : a.halfWidth * 0.35;
    const pos = { x: a.pos.x + dz * side, y: a.pos.y + h, z: a.pos.z - dx * side };
    const target = { x: b.pos.x, y: b.pos.y + (inside ? 1.5 : 1 + lift), z: b.pos.z };
    cands.push({ id: `auto-${Math.round(a.s)}`, label: sec?.name ?? `${Math.round(a.s)} m`, source: 'auto', pos, target, fov: 55, prior });
  }
  cands.sort((p, q) => q.prior - p.prior);
  const out: View[] = [];
  for (const c of cands) {
    if (out.length >= count) break;
    if (out.every((o) => flat(o.pos, c.pos) > Math.min(250, span / 6))) out.push(c);
  }
  if (!out.length) {
    const a = routeAt(r, r.start), b = routeAt(r, r.start + span / 3);
    out.push({ id: 'auto-aerial', label: 'Aerial', source: 'auto', pos: { x: a.pos.x - 30, y: a.pos.y + 40, z: a.pos.z + 30 }, target: b.pos, fov: 55, prior: 0 });
  }
  return out;
}

/** How usable a frame is, from RGBA pixels: rewards contrast, detail and colour, punishes black or blown frames. */
export function frameScore(px: ArrayLike<number>, w: number, h: number): number {
  const n = w * h, L = new Float32Array(n);
  let sum = 0, sq = 0, col = 0, dark = 0, blown = 0;
  for (let i = 0; i < n; i++) {
    const r = px[i * 4] / 255, g = px[i * 4 + 1] / 255, b = px[i * 4 + 2] / 255, l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    L[i] = l; sum += l; sq += l * l; col += Math.max(r, g, b) - Math.min(r, g, b);
    if (l < 0.03) dark++; if (l > 0.97) blown++;
  }
  let edge = 0;
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; edge += Math.abs(L[i] - L[i + 1]) + Math.abs(L[i] - L[i + w]); }
  const mean = sum / n, sd = Math.sqrt(Math.max(0, sq / n - mean * mean));
  return clamp(sd * 4, 0, 1) + clamp((edge / n) * 12, 0, 1) + clamp((col / n) * 4, 0, 0.6) - Math.abs(mean - 0.38) * 2 - (dark / n) * 1.5 - (blown / n) * 3;
}

/** Hand-picked views that keep a course in sunlight at its default hour. They outrank authored shots. */
export const SUNLIT: Record<string, { id: string; label: string; pos: number[]; target: number[]; fov: number }> = {
  'river-run': { id: 'sunlit', label: 'Boat Quay basin', pos: [-355.4, 5, -503.6], target: [-362.4, 4.5, -513.3], fov: 55 },
  'skyline-glide': { id: 'sunlit', label: 'Bayfront Approach', pos: [519.8, 9, 371.7], target: [523.5, 8, 360.3], fov: 55 },
};
