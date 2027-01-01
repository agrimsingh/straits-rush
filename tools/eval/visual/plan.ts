import type { Pose, SceneInfo } from '../../../src/debug/replay/visual/types';
import type { CamPath } from '../lib/campath';

export interface ViewSpec { name: string; pose?: Pose; cam?: unknown; view?: string; time?: string | number; weather?: string }

export const safeName = (s: string) => s.replace(/[^\w.-]+/g, '_').replace(/^[_.]+|_+$/g, '').slice(0, 80) || 'view';

export function uniqueNames<T extends { name: string }>(v: T[]): T[] {
  const seen = new Set<string>();
  return v.map((x) => {
    const base = safeName(x.name); let n = base;
    for (let i = 2; seen.has(n); i++) n = `${base}_${i}`;
    seen.add(n); return { ...x, name: n };
  });
}

/** Accepts a list, or {views|shots:[...]}. Entries: {pos,target,fov}, {cam}, {view}, a bare cam string/array, or an earlier report.json. */
export function parseViews(j: any): ViewSpec[] {
  const arr = Array.isArray(j) ? j : j?.views ?? j?.shots;
  if (!Array.isArray(arr) || !arr.length) throw new Error('view list must be a non-empty array or {"views":[...]}');
  return arr.map((e: any, i: number): ViewSpec => {
    const name = String(e?.name ?? e?.id ?? e?.view ?? `view${String(i + 1).padStart(2, '0')}`);
    if (typeof e === 'string' || Array.isArray(e)) return { name, cam: e };
    if (!e || typeof e !== 'object') throw new Error(`view ${i} is not an object`);
    const d = { ...(j?.defaults ?? {}), ...e };
    const src = d.pose ?? d.camera?.pose ?? (d.pos || d.position ? d : undefined);
    const extra = { ...(d.time !== undefined ? { time: d.time } : {}), ...(d.weather !== undefined ? { weather: d.weather } : {}) };
    if (src) return src.pos && src.target ? { name, pose: toPose(src, d.fov), ...extra } : { name, cam: src, ...extra };
    if (d.cam) return { name, cam: d.cam, ...extra };
    if (d.view) return { name, view: d.view, ...extra };
    throw new Error(`view '${name}' needs pos+target, cam or view`);
  });
}

const v3 = (v: any) => (Array.isArray(v) ? { x: +v[0], y: +v[1], z: +v[2] } : { x: +v.x, y: +v.y, z: +v.z });
export function toPose(p: any, fov?: number): Pose {
  const out: Pose = { pos: v3(p.pos), target: v3(p.target), fov: fov ?? p.fov ?? p.fovDeg };
  if (![out.pos, out.target].every((v) => Number.isFinite(v.x + v.y + v.z))) throw new Error(`bad pose ${JSON.stringify(p)}`);
  return out;
}

/** `landmarks` = first view of each, `landmarks:all`, or a comma list of `<id>` / `<id>:<view>`. */
export function selectViews(spec: string, info: SceneInfo): ViewSpec[] {
  const lm = info.landmarks, preset = info.presets?.views ?? [];
  const all = () => lm.flatMap((l) => l.views.map((v) => ({ name: `${l.id}.${v.name}`, pose: v.pose })));
  if (spec === 'presets') return preset;
  if (spec === 'landmarks:all' || spec === 'all') return [...preset, ...all()];
  if (spec === 'landmarks') return lm.filter((l) => l.views.length).map((l) => ({ name: l.id, pose: l.views[0].pose }));
  return spec.split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const p = preset.find((v) => v.name === s); if (p) return p;
    const [id, name] = s.split(/[:/]/), l = lm.find((x) => x.id === id), v = name ? l?.views.find((x) => x.name === name) : l?.views[0];
    if (!l || !v) throw new Error(`unknown view '${s}'. Known: ${[...preset.map((x) => x.name), ...lm.map((x) => x.id)].join(', ')}`);
    return { name: name ? `${id}.${name}` : id, pose: v.pose };
  });
}

export function pathSamples(path: CamPath, n: number, loop = false): ViewSpec[] {
  return Array.from({ length: n }, (_, i) => {
    const t = n === 1 ? 0 : (path.duration * i) / (loop ? n : n - 1);
    return { name: `path_${String(i).padStart(3, '0')}`, pose: path.at(t) };
  });
}

/** Dense poses for the pop sweep, roughly `step` metres apart. */
export function sweepPoses(path: CamPath, step: number, max = 400): Pose[] {
  let len = 0, prev = path.at(0).pos;
  for (let i = 1; i <= 200; i++) { const p = path.at((path.duration * i) / 200).pos; len += Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z); prev = p; }
  const n = Math.max(10, Math.min(max, Math.ceil(len / step)));
  return Array.from({ length: n + 1 }, (_, i) => path.at((path.duration * i) / n));
}

/** Short push-in toward a fixed view, to expose nearby LOD switches. */
export function approach(p: Pose, dist = 20, n = 10): Pose[] {
  const d = { x: p.target.x - p.pos.x, y: p.target.y - p.pos.y, z: p.target.z - p.pos.z }, L = Math.hypot(d.x, d.y, d.z) || 1, D = Math.min(dist, L * 0.4);
  return Array.from({ length: n + 1 }, (_, i) => { const k = (-D * (1 - i / n)) / L; return { pos: { x: p.pos.x + d.x * k, y: p.pos.y + d.y * k, z: p.pos.z + d.z * k }, target: p.target, fov: p.fov }; });
}

const r1 = (v: number) => String(Math.round(v * 10) / 10);
export function camString(p: Pose): string {
  let x = p.pos.x;
  // parseCam reads x~1.3, y~103.8 as a geographic camera.
  if (Math.abs(x - 1.3) < 0.4 && Math.abs(p.pos.y - 103.8) < 0.5) x += 1;
  return [x, p.pos.y, p.pos.z, p.target.x, p.target.y, p.target.z, p.fov ?? 60].map(r1).join(',');
}

export function camLink(query: Record<string, string>, p: Pose, v: Partial<ViewSpec> = {}): string {
  const q = new URLSearchParams();
  for (const [k, val] of Object.entries(query)) if (!['vprobe', 'manual', 'cam', 'view', 'fov', 'hud'].includes(k)) q.set(k, val);
  if (v.time !== undefined) q.set('time', String(v.time));
  if (v.weather) q.set('weather', v.weather);
  const rest = q.toString().replace(/%2C/g, ',');
  return `?cam=${camString(p)}${rest ? `&${rest}` : ''}`;
}
