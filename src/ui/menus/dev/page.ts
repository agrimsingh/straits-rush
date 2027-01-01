/** Runs inside the game page, loaded by capture.mjs through the Vite dev server. */
import { landmarks } from '../../../core/registry';
import { autoViews, frameScore, nearest, readViews, routeAt, SUNLIT, type Route, type Section, type View } from './viewpoints';

const game = () => (window as any).__game;

/** Same rule as the menu catalog: no open or hidden layouts, stubs only when nothing else exists. */
export function raceable(): { id: string; version: string }[] {
  const all = (game().app.tracks as any[]).filter((t) => t.layout !== 'open' && !t.params?.hidden);
  const real = all.filter((t) => !t.stub);
  return (real.length ? real : all).sort((a, b) => (a.params?.order ?? 50) - (b.params?.order ?? 50)).map((t) => ({ id: t.id, version: String(t.version ?? '0') }));
}

export function known(id: string) { return (game().app.tracks as any[]).some((t) => t.id === id); }

export interface Plan { id: string; name: string; version: string; timeOfDay: number; weather: string; views: View[] }

function route(): { r: Route; sections: Section[]; data: any; def: any } {
  const ctx = game().ctx, rt = ctx.race.track, def = rt.def;
  const data = ctx.race.sim?.services?.track?.data ?? def.params?.track;
  const path = data?.paths?.[0];
  const n = Math.max(40, Math.min(600, Math.round(rt.length / 8)));
  const points = Array.from({ length: rt.loop ? n : n + 1 }, (_, i) => {
    const s = (i / n) * rt.length, m = rt.sampleAt(s);
    const smp = path?.samples?.[Math.min(path.samples.length - 1, Math.round(s / path.spacing))];
    return { s, pos: { x: m.center.x, y: m.center.y, z: m.center.z }, halfWidth: m.halfWidth || 8, kind: String(smp?.kind ?? m.traversal ?? 'road') };
  });
  const sections: Section[] = (data?.sections ?? []).filter((q: any) => !q.path);
  return { r: { length: rt.length, loop: !!rt.loop, start: data?.startS ?? 0, end: data?.finishS ?? rt.length, points }, sections, data, def };
}

export function plan(o: { guide?: any; pick?: string; auto?: boolean; tries?: number }): Plan {
  const ctx = game().ctx, { r, sections, data, def } = route(), P = def.params ?? {};
  const guide = o.guide ?? {};
  if (!sections.length) for (const q of guide.sections ?? []) sections.push({ name: q.name, tag: q.tag, s0: q.fromM, s1: q.toM });
  let views: View[] = [];
  if (!o.auto) {
    views = readViews(P.viewpoints ?? P.spec?.meta?.viewpoints ?? P.spec?.meta?.preview, 'track', r, sections);
    // The compiler invents shots when the author gave none; those don't count as authored.
    if (!views.length) views = readViews(P.spec ? (P.spec.shots?.length ? data?.shots : null) : data?.shots ?? P.shots, 'track', r, sections);
    if (!views.length) views = readViews(guide.viewpoints ?? guide.views ?? guide.shots ?? guide.cameras ?? guide.preview, 'guide', r, sections);
    if (SUNLIT[def.id]) views = [...readViews([SUNLIT[def.id]], 'guide', r, sections).map((v) => ({ ...v, prior: 20 })), ...views];
  }
  if (!views.length) {
    const wanted: string[] = Array.isArray(guide.landmarks) ? guide.landmarks : [];
    let marks = def.inCity ? landmarks().map((l) => ({ id: l.id, pos: l.origin, height: l.height || 30 })) : [];
    const named = marks.filter((m) => wanted.includes(m.id));
    if (named.length) marks = named;
    views = autoViews(r, sections, marks, o.tries ?? 3);
  }
  if (o.pick) {
    const hit = views.find((v) => v.id === o.pick);
    if (!hit) throw new Error(`no viewpoint '${o.pick}' (have ${views.map((v) => v.id).join(', ')})`);
    views = [hit];
  } else views = views[0]?.prior >= 9 ? views.slice(0, 1) : views.slice(0, o.tries ?? 3);
  return { id: def.id, name: def.name, version: String(def.version ?? '0'), timeOfDay: ctx.env.timeOfDay, weather: ctx.env.weather, views };
}

const frame = () => new Promise((res) => requestAnimationFrame(() => res(null)));

/** Stage a small pack ahead of the camera, or clear the karts away. */
function stage(v: View, pack: boolean) {
  const g = game(), ctx = g.ctx, sim = g.sim, views: any[] = ctx.services.get('vehicles')?.views ?? [];
  const { r } = route();
  const here = nearest(r, v.pos), dx = v.target.x - v.pos.x, dz = v.target.z - v.pos.z, len = Math.hypot(dx, dz) || 1;
  const next = routeAt(r, here.s + 10), along = ((next.pos.x - here.pos.x) * dx + (next.pos.z - here.pos.z) * dz) / (10 * len);
  const off = Math.hypot(here.pos.x - v.pos.x, here.pos.z - v.pos.z), up = v.pos.y - here.pos.y;
  const show = pack && Math.abs(along) > 0.6 && off < 40 && up < 30;
  const dir = along >= 0 ? 1 : -1, lead = clampLead(up);
  sim.karts.forEach((_: unknown, i: number) => {
    const view = views[i];
    if (view?.root) view.root.visible = show && i < 6;
    if (!show || i >= 6) return;
    const q = routeAt(r, here.s + dir * (lead + i * 7 + (i % 2) * 2));
    if (!['road', 'deck', 'bridge', 'water'].includes(q.kind)) { if (view?.root) view.root.visible = false; return; }
    const m = ctx.race.track.pointAt(q.s, ((i % 3) - 1) * q.halfWidth * 0.45);
    void g.teleport({ x: m.x, y: m.y + 0.2, z: m.z, heading: ctx.race.track.sampleAt(q.s).heading }, i, false);
  });
  if (show) g.step(0.25);
}
const clampLead = (up: number) => Math.max(16, Math.min(45, up * 3));

export async function shoot(v: View, o: { warmup: number; pack: boolean }): Promise<number> {
  const g = game();
  g.setHud(false);
  stage(v, o.pack);
  await g.setCamera({ pos: v.pos, target: v.target, fov: v.fov }, true);
  try { g.ctx.services.get('render')?.pipeline?.post?.resetHistory?.(); } catch { /* optional */ }
  for (let i = 0; i < o.warmup; i++) { g.step(1 / 120); if (i % 6 === 5) await frame(); }
  await g.settle(8000);
  g.render(4);
  const c = document.createElement('canvas'); c.width = 128; c.height = 72;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  g.render(1); x.drawImage(g.renderer.domElement, 0, 0, 128, 72);
  return frameScore(x.getImageData(0, 0, 128, 72).data, 128, 72);
}

/** Encodes the current frame as WebP, lowering quality until it fits the byte budget. */
export function encode(w: number, h: number, budget: number, type = 'image/webp'): string {
  const g = game(), src: HTMLCanvasElement = g.renderer.domElement;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high';
  g.render(1); x.drawImage(src, 0, 0, w, h);
  let url = '';
  for (let q = 0.9; q > 0.45; q -= 0.06) {
    url = c.toDataURL(type, q);
    if (!url.startsWith(`data:${type}`)) throw new Error(`this browser cannot encode ${type}`);
    if (url.length * 0.75 <= budget) break;
  }
  return url.slice(url.indexOf(',') + 1);
}
