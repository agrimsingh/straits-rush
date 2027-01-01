// Survey the live site of supertree-loop for the layout tools: route, ground, obstacles, spectators and planting.
// EVAL_NO_SYNC=1 node tools/eval/lib/node.mjs src/world/vegetation/dense/stands/tools/survey.ts out/site.json
import fs from 'node:fs';
import path from 'node:path';
import { withHarness } from '../../../../../../tools/eval/lib/browser';
import { setupCapture } from '../../../../../../tools/eval/capture/record';

export default async function (argv: string[]) {
  const out = argv[0] ?? 'out/site.json';
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await withHarness({ width: 640, height: 360, unthrottled: true, timeoutMs: 400000 }, async (h) => {
    const q = new URLSearchParams({ quality: 'medium', hud: '0', track: 'supertree-loop', autoplay: '1', countdown: '0', karts: '1', vegdebug: '1', vegstands: '0' });
    const s = await h.open({ query: q });
    const people = new Map<string, number[]>();
    for (let at = 20, t = 1; at < 1650; at += 110, t++) {
      await setupCapture(s, { teleport: at, at: t, time: 19.6, weather: 'clear', hud: false, warmup: 12 });
      const p: number[] = await s.eval(() => { const b = (window as any).__crowds?.sim?.buf; const o: number[] = []; if (b) for (let i = 0; i < b.count; i++) o.push(b.x[i], b.y[i], b.z[i]); return o; });
      for (let i = 0; i < p.length; i += 3) people.set(`${Math.round(p[i] * 2)},${Math.round(p[i + 2] * 2)}`, [+p[i].toFixed(1), +p[i + 1].toFixed(1), +p[i + 2].toFixed(1)]);
    }
    const d: any = await s.eval(async () => {
      const w = window as any, g = w.__game, ctx = g.ctx, race = ctx.race;
      const imp = (p: string) => (0, eval)(`import('${p}')`);
      const { trackOf } = await imp('/src/sim/track/index.ts');
      const { denseShown } = await imp('/src/world/vegetation/dense/host.ts');
      const { INFO } = await imp('/src/world/vegetation/runtime/field.ts');
      const plan = await imp('/src/world/lookdev/stretch/nature/plan.ts');
      const G = await imp('/src/world/lookdev/stretches/grove/layout.ts');
      const { Route } = await imp('/src/world/lookdev/stretches/grove/grid.ts');
      const { eventGround } = await imp('/src/world/lookdev/stretches/grove/event.ts');
      const { SITES, ORIGIN } = await imp('/src/world/landmarks/supertrees/sites.ts');
      const t = trackOf(race.track), ts = ctx.services.get('trackside'), roads = ctx.world.services.get('roads');
      const main = t.data.paths[0], r2 = (v: number) => +v.toFixed(2);
      const route: any[] = [];
      for (let s = 0; s < main.length; s += 2) { const q = t.sampleAt(0, s), f = t.frameAt(0, s); route.push([s, r2(q.pos.x), r2(q.pos.y), r2(q.pos.z), r2(f.L), r2(f.R), q.style, q.wallL, q.wallR]); }
      const branches = t.data.paths.filter((p: any) => p.index > 0).map((p: any) => p.samples.filter((_: any, i: number) => i % 2 == 0).map((q: any) => { const f = t.frameAt(p.index, q.s); return [r2(q.pos.x), r2(q.pos.y), r2(q.pos.z), r2(f.L), r2(f.R)]; }));
      const nature = race.root.getObjectByName('lookdev-stretch:nature'), grove = race.root.getObjectByName('lookdev-stretch-grove');
      const grid = (m: any) => { const P = m?.geometry?.attributes.position; if (!P) return null; const N = Math.round(Math.sqrt(P.count)), x0 = P.getX(0), z0 = P.getZ(0), c = P.getX(1) - x0; return (x: number, z: number) => { const i = Math.round((x - x0) / c), j = Math.round((z - z0) / c); return i < 0 || j < 0 || i >= N || j >= N ? NaN : P.getY(j * N + i); }; };
      const terrainAt = grid(nature?.getObjectByName('nature-terrain')), groveAt = grid(grove?.getObjectByName('grove-terrain'));
      const X0 = 1040, Z0 = -300, N = 560, M = 640;
      const R = new Route(t, X0, Z0, Math.max(N, M), 1, 70);
      const F = w.__veg.field;
      F.sync?.();
      const D = F.d;
      const ss = (a: number, b: number, v: number) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
      const gr: number[] = [], fl: number[] = [];
      for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
        const x = X0 + i, z = Z0 + j, k = R.k(x, z), s = R.s[k], dist = R.dist[k];
        if (dist > 60) { gr.push(0); fl.push(4); continue; }
        const made = ts.madeGround?.(x, z) ?? -Infinity, gy = ctx.world.groundHeight(x, z);
        const inN = x > 1030 && x < 1310 && z > -100 && z < 180, inG = !!grove && s > 520 && s < 820;
        const n = inG ? groveAt?.(x, z) ?? NaN : terrainAt && inN ? terrainAt(x, z) : NaN;
        const y = made > -Infinity ? made : Number.isFinite(n) && Math.abs(n - R.y[k]) < 3 ? n : gy;
        gr.push(r2(y));
        let f = 8;
        if (ts.site?.waterAt?.(x, z) != null) f |= 1;
        if (ts.site?.inBuilding?.(x, z, 0.5)) f |= 2;
        if (ts.site?.blocked?.(x, z, 0.5)) f |= 4;
        if (inN && plan.paved(x, z) <= 0.3) f &= ~8;
        if (made > -Infinity) f |= 16;
        if (ts.canPlace && !ts.canPlace(x, z, 0.5)) f |= 32;
        const kind = roads?.surfaceKind?.(x, z, gy);
        if (kind === 'road' || kind === 'junction') f |= 64;
        if (R.other[k] < 6 && R.otherY[k] < y + 16) f |= 128;
        if (inG) {
          let p = G.plazaDist(x, z);
          const apron = 2.5 * ss(615, 640, s) * (1 - ss(735, 750, s));
          if (apron > 0.5) p = G.smin(p, dist - apron, 4);
          p = Math.min(p, Math.max(G.walkDist(x, z), -G.lawnDist(x, z)));
          if (x > 1225 && x < 1295 && z > 145 && z < 225) p = Math.min(p, G.polyDist(x, z, G.HALL) - 10);
          if (s > 735 && s < 800 && dist < 6 && G.lawnDist(x, z) > -1) p = Math.min(p, dist - 5);
          if (p < 0.3 || G.lawnDist(x, z) < 1) f &= ~8;
          if (G.footDist(x, z) < 1.5) f |= 4;
          if (eventGround(s, R.side[k], dist)) f |= 256;
          if (G.inVista(x, z) || G.inClearing(x, z)) f |= 512;
        }
        fl.push(f);
      }
      const stock: any[] = [];
      F.forCells(X0, Z0, X0 + N, Z0 + M, (c: any) => {
        const one = (i: number) => { if (!D.on[i]) return; const s = INFO[D.sp[i]]; if (s.kind !== 'tree' && s.kind !== 'palm') return; stock.push([s.id, s.kind, r2(D.x[i]), r2(D.y[i]), r2(D.z[i]), r2(s.height * D.scale[i]), r2(s.crown * D.scale[i] * D.spread[i])]); };
        for (let i = c.start; i < c.end; i++) one(i); c.extra?.forEach(one);
      });
      const scat: any[] = [];
      ctx.scene.traverse((o: any) => { if (o.name === 'nature-plants' && o.scatter) for (const gp of o.scatter.groups) gp.items.forEach((it: any, i: number) => { if (gp.mats[i * 16 + 15] !== 0) scat.push([gp.model.name, gp.model.tall, it.x, it.y, it.z, gp.model.height * it.s, gp.model.radius * 2 * it.s]); }); });
      const pieces = race.root.getObjectByName('supertree-loop-setpieces'), rl = pieces?.userData.relight;
      const occ: Record<string, any> = {}, names: string[] = [];
      const scan = (root: any, tag: string, keep: RegExp) => root?.traverse((o: any) => {
        const P = o.geometry?.attributes.position; if (!P) return;
        names.push(`${tag}/${o.name}:${o.parent?.name}:${P.count}`);
        if (!keep.test(`${o.name}|${o.parent?.name}`) || o.isInstancedMesh) return;
        o.updateMatrixWorld(true); const e = o.matrixWorld.elements; const set = (occ[tag + '/' + (o.name || o.parent?.name)] ??= {});
        const I = o.geometry.index, cnt = I ? I.count : P.count;
        for (let n = 0; n < cnt; n++) {
          const i = I ? I.getX(n) : n, a = P.getX(i), b = P.getY(i), c = P.getZ(i);
          const x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14];
          if (x < X0 || x > X0 + N || z < Z0 || z > Z0 + M) continue;
          const key = `${Math.round(x)},${Math.round(z)}`, v = set[key];
          if (!v) set[key] = [+y.toFixed(1), +y.toFixed(1)]; else { if (y < v[0]) v[0] = +y.toFixed(1); if (y > v[1]) v[1] = +y.toFixed(1); }
        }
      });
      scan(pieces, 'pieces', /solid/); scan(nature, 'nature', /solid|signs/); scan(grove, 'grove', /solid|prints/); scan(race.root.getObjectByName('it-garden'), 'edges', /edge/);
      scan(race.root.getObjectByName('trackside:supertree-loop'), 'kit', /trackside-(solid|sign|detail|feature|fence|hero-far)/);
      for (const c of race.root.children) names.push('race/' + c.name);
      return {
        len: main.length, anchors: main.anchors, route, branches, grid: { X0, Z0, N, M, gr, fl }, stock, scat, names, occ,
        dense: denseShown().map((l: any) => ({ part: l.part, trees: l.trees, beds: l.beds })),
        relight: rl && { palms: rl.palms, uplights: rl.uplights, mounted: rl.mounted },
        spectators: ts.spectators, footprints: ts.footprints, clearings: ts.clearings, fixes: w.__gardenA?.fixes,
        islands: G.ISLANDS.map((o: any) => [o.x, o.z, o.r]), trunks: G.TRUNKS.map((o: any) => [o.x, o.z, o.h, o.seat, o.ring, o.crown]),
        supertrees: SITES.map((q: any) => [q.x + ORIGIN[0], q.z + ORIGIN[2], q.h, q.cluster]),
      };
    }, undefined, 300000);
    d.people = [...people.values()].flat();
    fs.writeFileSync(out, JSON.stringify(d));
    console.log(`wrote ${out}: ${people.size} spectators, ${d.stock.length} stock trees`);
    await s.close();
  });
}
