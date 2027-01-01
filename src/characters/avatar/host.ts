/** Connects the avatar to the explore service's third-person view. */
import { clamp, damp } from '../../core/math';
import type { WorldContext } from '../../core/world-types';
import type { ExploreService, Release } from '../../explore/api';
import type { CrowdsService } from '../../world/crowds/api';
import { crowdLightAt, setCrowdFocus } from '../../world/crowds/people/focus';
import type { LightZone } from '../../world/crowds/shared/contract';
import type { LodName } from '../shared/format';
import { Avatar, PACE } from './avatar';
import { createBody, type BodyOptions } from './body';
import { ExploreFeed } from './bridge';

export async function attach(ctx: WorldContext, ex: ExploreService) {
  const q = ctx.params.raw;
  const set = q.get('avatarSet') ?? 'avatar';
  const manifest = `characters/${set}/set.json`;
  if (ctx.assets.has && !(await ctx.assets.has(manifest))) return null;
  const lod: LodName = (q.get('detail') as LodName) || (ctx.quality.tier === 'low' || ctx.quality.tier === 'medium' ? 'near' : 'hero');
  const opts: BodyOptions = { set, look: q.get('look') ?? undefined, lod };
  const feed = new ExploreFeed(ex);
  let av: Avatar | null = null, loading: Promise<void> | null = null, dead = false, shown = false;
  let probe = 0, want: LightZone = { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 };

  const hide = () => { if (av) av.object.visible = false; shown = false; setCrowdFocus(null); };
  const load = () => (loading ??= createBody(ctx, opts).then((body) => {
    if (!body) { off(); return; }
    if (dead) { body.dispose(); return; }
    av = new Avatar(body, (p, up) => ex.floorAt(p, up)?.y ?? null);
    av.object.visible = false;
    const crowds = ctx.services.get<CrowdsService>('crowds');
    if (crowds?.near) { av.avoid.near = (x, y, z, r, n) => crowds.near!(x, y, z, r, n); av.avoid.shared = true; }
    if (ex.wallAt) av.wall = (p) => !!ex.wallAt!(p, 0.25, 1.7);
    ctx.scene.add(av.object);
  }).catch((e) => { console.warn('[avatar]', e); off(); }));

  const pace = Number(q.get('pace')) || PACE;
  const offs: Release[] = [];
  const rig = { walkSpeed: pace };
  let cx = 0, cz = 0, free = 1;
  const cq = { x: 0, y: 0, z: 0 };
  const off = ex.setViewRig!((p, cam, dt, info) => {
    if (info.view !== 'third') { if (shown) hide(); return; }
    if (!av) { void load(); return; }
    const fresh = !shown;
    if (fresh) { av.reset(); shown = true; av.object.visible = true; probe = 0; cx = cz = 0; free = 1; }
    if ((probe -= dt) <= 0) {
      probe = 0.4;
      const i = p.indoor;
      want = i < 0.05 ? { indoor: 0, skyVis: 1, r: 0, g: 0, b: 0 }
        : crowdLightAt(p.pos) ?? { indoor: i, skyVis: 1 - i, r: 1.3 * i, g: 1.27 * i, b: 1.22 * i };
    }
    const L = av.light, k = (a: number, b: number) => (fresh ? b : damp(a, b, 4, dt));
    L.indoor = k(L.indoor, want.indoor); L.skyVis = k(L.skyVis, want.skyVis);
    L.r = k(L.r, want.r); L.g = k(L.g, want.g); L.b = k(L.b, want.b);
    L.wet = (ctx.env.rain ?? 0) * (1 - p.indoor);
    av.update(dt, feed.read(p));
    rig.walkSpeed = av.pace(pace);
    // The camera takes up part of the body's lag, so a runner stays framed.
    const b = av.body.object.position;
    const lx = clamp(b.x - p.pos.x - av.avoid.x * 0.4, -1.5, 1.5) * 0.7, lz = clamp(b.z - p.pos.z - av.avoid.z * 0.4, -1.5, 1.5) * 0.7;
    cx = damp(cx, lx, 10, dt); cz = damp(cz, lz, 10, dt);
    if (Math.abs(cx) + Math.abs(cz) > 0.01 && ex.wallAt) {
      cq.x = cam.position.x + cx; cq.y = cam.position.y - 0.3; cq.z = cam.position.z + cz;
      const hit = info.distance < 1.5 || !!ex.wallAt(cq, 0.35, 0.6);
      free = hit ? Math.min(free, damp(free, 0, 20, dt)) : damp(free, 1, 3, dt);
      cam.position.x += cx * free; cam.position.z += cz * free;
      cam.updateMatrixWorld();
    }
    av.setBoom(info.distance);
    setCrowdFocus(av.body.object.position, av.avoid.blocked);
  }, rig);
  offs.push(off, ctx.events.on('explore:mode', (e) => { if (e.mode !== 'foot') hide(); }), ctx.events.on('explore:view', (e) => { if (e.view === 'first') hide(); else void load(); }));

  const api = {
    get avatar() { return av; },
    stats: () => av?.stats() ?? null,
    async look(look: string) { const b = await createBody(ctx, { ...opts, look }); if (b && av) av.setBody(b); else b?.dispose(); },
  };
  (globalThis as { __avatar?: unknown }).__avatar = api;
  if (ex.view === 'third') await load();
  return { dispose() { dead = true; setCrowdFocus(null); offs.forEach((f) => f()); av?.dispose(); av = null; delete (globalThis as { __avatar?: unknown }).__avatar; } };
}
