// Rendering matched views through the game's debug API.
import type { WeatherKind } from '../../../src/core/world-types';
import type { Vec3 } from '../../../src/core/math';
import { log } from '../lib/args';
import { retryOnLoss, type Harness, type Session } from '../lib/browser';
import { gameCamera, project, type Pose } from './pose';

export interface View { pose: Pose; aboveGround?: number; width: number; height: number; hour: number; weather: WeatherKind }
export interface RenderOpts { query: URLSearchParams; warmup: number; settleMs: number; hideHud: boolean; env?: Record<string, unknown> }
export interface Rendered { image: Buffer; pose: Pose; /** Largest disagreement between our projection and the game camera, in px. */ projErrorPx: number; ground: number | null; warnings: string[]; inCity?: boolean; systems: string[] }

interface PageCam { pos: Vec3; target: Vec3; fov: number; up: Vec3; shiftX: number; shiftY: number; probes: Vec3[] }

/** Runs in the page. Must stay self-contained. */
async function placeCamera(a: { cam: PageCam; w: number; h: number; hour: number; weather: string | null; env: Record<string, unknown>; warmup: number; settleMs: number; hideHud: boolean; aboveGround: number | null }) {
  const g: any = window.__game, win: any = window;
  const frame = () => new Promise((r) => { requestAnimationFrame(() => r(0)); setTimeout(() => r(0), 250); });
  await frame(); await frame();
  dispatchEvent(new Event('resize'));
  const cam = g.camera;
  // The engine fixes camera.up to +Y; honour roll (and straight-down views) by supplying our own up vector.
  if (!win.__matchLook) {
    const orig = cam.lookAt;
    win.__matchLook = { up: null };
    cam.lookAt = function (...args: any[]) { const u = win.__matchLook.up; if (u) this.up.set(u.x, u.y, u.z); return orig.apply(this, args); };
  }
  const { pos, target, fov } = a.cam;
  let ground: number | null = null;
  try { const y = g.ctx?.world?.groundHeight?.(pos.x, pos.z); if (Number.isFinite(y)) ground = y; } catch { /* optional */ }
  if (a.aboveGround !== null && ground !== null) { const d = ground + a.aboveGround - pos.y; pos.y += d; target.y += d; for (const p of a.cam.probes) p.y += d; }
  win.__matchLook.up = a.cam.up;
  if (a.hideHud) g.setHud(false);
  const env: any = { timeScale: 0, timeOfDay: a.hour };
  if (a.weather) env.weather = a.weather;
  Object.assign(env, a.env);
  await g.setEnv(env);
  cam.aspect = a.w / a.h;
  // setViewOffset works in "full frame" units; 10000 keeps rounding irrelevant.
  if (a.cam.shiftX || a.cam.shiftY) cam.setViewOffset(10000 * cam.aspect, 10000, a.cam.shiftX * 10000 * cam.aspect, -a.cam.shiftY * 10000, 10000 * cam.aspect, 10000);
  else if (cam.view?.enabled) cam.clearViewOffset();
  cam.fov = fov; cam.updateProjectionMatrix();
  const pose = { pos, target, fov };
  await g.setCamera(pose, false);
  if (g.settle) await g.settle(a.settleMs); else await g.setCamera(pose, true);
  g.services?.get?.('render')?.pipeline?.post?.resetHistory?.();
  for (let i = 0; i < a.warmup; i++) g.step(1 / 60);
  g.render ? g.render(1) : g.step(0);
  cam.updateMatrixWorld();
  const uv = a.cam.probes.map((p) => { const q = cam.position.clone().set(p.x, p.y, p.z).project(cam); return [(q.x + 1) / 2, (1 - q.y) / 2]; });
  await frame();
  const st = g.getState?.() ?? {};
  return { aspect: cam.aspect as number, y: pos.y as number, ground, uv, inCity: g.ctx?.inCity as boolean | undefined, systems: (st.systems ?? []).map((s: any) => (s.stub ? `${s.id} (stub)` : s.id)) as string[], errors: (st.errors ?? []).map((e: any) => `${e.source}: ${e.message}`) as string[] };
}

const probes = (c: ReturnType<typeof gameCamera>) => {
  const f = { x: c.target.x - c.pos.x, y: c.target.y - c.pos.y, z: c.target.z - c.pos.z }, u = c.up;
  const r = { x: f.y * u.z - f.z * u.y, y: f.z * u.x - f.x * u.z, z: f.x * u.y - f.y * u.x };
  const t = Math.tan((c.fov * Math.PI) / 360) * 0.6;
  return [[1, 1], [-1, 0.5], [0.3, -1]].map(([i, j]) => ({ x: c.target.x + r.x * i * t + u.x * j * t * 100, y: c.target.y + r.y * i * t + u.y * j * t * 100, z: c.target.z + r.z * i * t + u.z * j * t * 100 }));
};

/** Keeps one game page open across views. */
export class Renderer {
  private s?: Session;
  private seen = new Set<string>();
  constructor(private h: Harness, private o: RenderOpts) {}

  /** Renders one view. After a lost WebGL context the page is reloaded and the view retried once. */
  render(view: View): Promise<Rendered> {
    return retryOnLoss(() => this.once(view), () => this.close(), 'render');
  }

  private async once(view: View): Promise<Rendered> {
    const pose = { ...view.pose }, aspect = view.width / view.height, c = gameCamera(pose, aspect);
    const warnings: string[] = [];
    if (!this.s) {
      const q = new URLSearchParams(this.o.query);
      q.set('cam', [c.pos.x, c.pos.y, c.pos.z, c.target.x, c.target.y, c.target.z].map((n) => n.toFixed(3)).join(','));
      q.set('fov', c.fov.toFixed(4));
      q.set('time', String(view.hour));
      if (!this.o.query.has('weather')) q.set('weather', view.weather);
      log(`loading game ?${q}`);
      this.s = await this.h.open({ query: q, width: view.width, height: view.height });
    } else {
      const dpr = await this.s.page.evaluate(() => devicePixelRatio);
      await this.s.page.setViewportSize({ width: Math.round(view.width / dpr), height: Math.round(view.height / dpr) });
    }
    const pts = probes(c);
    const r = await this.s.eval(placeCamera, {
      cam: { pos: c.pos, target: c.target, fov: c.fov, up: c.up, shiftX: pose.shiftX, shiftY: pose.shiftY, probes: pts },
      w: view.width, h: view.height, hour: view.hour, env: this.o.env ?? {}, weather: this.o.query.has('weather') ? null : view.weather,
      warmup: this.o.warmup, settleMs: this.o.settleMs, hideHud: this.o.hideHud, aboveGround: view.aboveGround ?? null,
    });
    const dy = r.y - pose.y; pose.y = r.y;
    let err = 0;
    pts.forEach((p, i) => {
      const m = project(pose, aspect, { ...p, y: p.y + dy })!;
      err = Math.max(err, Math.hypot((m.u - r.uv[i][0]) * view.width, (m.v - r.uv[i][1]) * view.height));
    });
    if (Math.abs(r.aspect / aspect - 1) > 0.005) warnings.push(`game viewport aspect ${r.aspect.toFixed(3)} differs from ${aspect.toFixed(3)}`);
    if (err > 1.5) warnings.push(`game camera differs from the requested projection by ${err.toFixed(1)} px`);
    if (r.inCity === false && !this.o.query.has('sandbox') && !this.o.query.has('scene')) warnings.push('the city is not loaded in this mode');
    if (r.ground !== null && pose.y < r.ground) warnings.push(`camera is ${(r.ground - pose.y).toFixed(1)} m below ground`);
    for (const e of r.errors) if (!this.seen.has(e)) { this.seen.add(e); warnings.push(`game error ${e}`); }
    return { image: await this.s.shot('png'), pose, projErrorPx: Math.round(err * 100) / 100, ground: r.ground, warnings, inCity: r.inCity, systems: r.systems };
  }

  async close() { await this.s?.close(); this.s = undefined; }
}
