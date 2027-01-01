// Scratch survey of what stands along the river banks in the running game.
import fs from 'node:fs';
import { BROWSER_BOOLS, BROWSER_FLAGS, browserOptsFromArgs, queryFromArgs, withHarness } from '../eval/lib/browser';
import { log, parseArgs, writeOut } from '../eval/lib/args';
import { setupCapture } from '../eval/capture/record';

const X0 = -860, Z0 = -830, W = 760, H = 560;

function survey(o: { X0: number; Z0: number; W: number; H: number; cx: number; cz: number; R: number }) {
  const w: any = window, g = w.__game, ctx = g.ctx;
  const S = (w.__sv ??= { hi: new Uint8Array(o.W * o.H), cat: new Uint8Array(o.W * o.H), names: {}, people: {}, trees: {}, seen: new Set() });
  const veg = ctx.services.get('vegetation') ?? ctx.world.services.get('vegetation');
  for (const t of veg?.trunksNear?.(o.cx, o.cz, o.R) ?? []) S.trees[`${t.x.toFixed(1)},${t.z.toFixed(1)}`] = [t.x, t.z, t.radius, t.height, t.species];
  const cr = ctx.services.get('crowds');
  for (const p of cr?.everyone?.() ?? []) S.people[`${p.x.toFixed(1)},${p.z.toFixed(1)}`] = [p.x, p.y, p.z];
  const walk = (obj: any, path: string) => {
    const p = path + '/' + (obj.name || '');
    if (obj.isMesh && obj.geometry?.attributes?.position && !S.seen.has(obj.uuid)) {
      const a = obj.geometry.attributes.position, idx = obj.geometry.index?.array;
      const top = p.split('/').slice(1, 4).join('/');
      S.names[top] = (S.names[top] ?? 0) + 1;
      if (/crowd|water|sky|kart|vehicle|shadow|decal|fx|glow|rain|cloud/i.test(p) || obj.material?.transparent) return;
      if (!a.array || !a.array.length) { S.names['EMPTY ' + top] = 1; return; }
      const geo = obj.geometry; if (!geo.boundingBox) geo.computeBoundingBox();
      const cat = /veg|tree|plant|foli|leaf/i.test(p) ? 4 : /landmark/i.test(p) ? 3 : /build|hero/i.test(p) ? 2 : /roads/i.test(p) ? 1 : 5;
      const mats: number[][] = [];
      const M = obj.matrixWorld.elements;
      if (obj.isInstancedMesh) {
        const im = obj.instanceMatrix.array;
        for (let i = 0; i < obj.count; i++) {
          const e = Array.from(im.slice(i * 16, i * 16 + 16)) as number[];
          const r = new Array(16).fill(0);
          for (let c = 0; c < 4; c++) for (let rr = 0; rr < 4; rr++) for (let k = 0; k < 4; k++) r[c * 4 + rr] += M[k * 4 + rr] * e[c * 4 + k];
          if (Math.hypot(r[12] - o.cx, r[14] - o.cz) < o.R) mats.push(r);
        }
        if (!mats.length) return;
      } else {
        const b = geo.boundingBox.clone().applyMatrix4(obj.matrixWorld);
        if (b.max.x < o.cx - o.R || b.min.x > o.cx + o.R || b.max.z < o.cz - o.R || b.min.z > o.cz + o.R || b.min.y > 12) return;
        mats.push(Array.from(M));
      }
      S.seen.add(obj.uuid);
      const n = idx ? idx.length : a.count;
      const v = new Float32Array(9);
      for (const e of mats) for (let t = 0; t + 2 < n; t += 3) {
        for (let k = 0; k < 3; k++) {
          const i = idx ? idx[t + k] : t + k, x = a.getX(i), y = a.getY(i), z = a.getZ(i);
          v[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; v[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; v[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        const lo = Math.min(v[1], v[4], v[7]), hi = Math.max(v[1], v[4], v[7]);
        if (lo > 8.5 || hi < 4.35) continue;
        if (Math.max(v[0], v[3], v[6]) < o.X0 || Math.min(v[0], v[3], v[6]) > o.X0 + o.W || Math.max(v[2], v[5], v[8]) < o.Z0 || Math.min(v[2], v[5], v[8]) > o.Z0 + o.H) continue;
        const L = Math.max(Math.hypot(v[3] - v[0], v[5] - v[2]), Math.hypot(v[6] - v[0], v[8] - v[2]), Math.hypot(v[6] - v[3], v[8] - v[5]));
        const k = Math.max(1, Math.min(80, Math.ceil(L / 0.7)));
        for (let u = 0; u <= k; u++) for (let q = 0; q <= k - u; q++) {
          const fu = u / k, fq = q / k;
          const x = v[0] + (v[3] - v[0]) * fu + (v[6] - v[0]) * fq, y = v[1] + (v[4] - v[1]) * fu + (v[7] - v[1]) * fq, z = v[2] + (v[5] - v[2]) * fu + (v[8] - v[2]) * fq;
          if (y < 4.35 || y > 9) continue;
          const i = Math.floor(x - o.X0), j = Math.floor(z - o.Z0);
          if (i < 0 || j < 0 || i >= o.W || j >= o.H) continue;
          const c = Math.min(255, Math.round((y - 4) * 50)), id = j * o.W + i;
          if (c > S.hi[id]) { S.hi[id] = c; S.cat[id] = cat; }
        }
      }
    }
    for (const c of obj.children) walk(c, p);
  };
  ctx.scene.updateMatrixWorld(true);
  for (const c of ctx.scene.children) walk(c, '');
  return Object.keys(S.people).length;
}

export default async function run(argv: string[]) {
  const a = parseArgs(argv, { bools: [...BROWSER_BOOLS], known: [...BROWSER_FLAGS, 'out'] });
  const out = a.out ?? '/tmp/probe'; fs.mkdirSync(out, { recursive: true });
  await withHarness({ ...browserOptsFromArgs(a, '1280x720'), unthrottled: true }, async (h) => {
    const q = new URLSearchParams(queryFromArgs(a, { quality: 'medium', hud: '0' }));
    for (const [k, v] of Object.entries({ track: 'river-run', autoplay: '1', countdown: '0', karts: '1' })) q.set(k, v);
    const s = await h.open({ query: q });
    await setupCapture(s, { time: 10, weather: 'clear', hud: false, warmup: 10 });
    const stops: [number, number, number][] = [[1010, -770, -735], [1100, -690, -765], [1180, -610, -762], [1300, -500, -720], [1360, -450, -695], [1450, -380, -640], [1520, -365, -570], [1600, -340, -500], [1680, -270, -455], [1760, -225, -410]];
    for (const [ss, cx, cz] of stops) {
      await s.eval(async ([ss, cx, cz]) => { const g = (window as any).__game; await g.teleport(ss); await g.setCamera([cx, 140, cz + 1, cx, 0, cz], true, 60); g.step(0.5); g.render(5); }, [ss, cx, cz]);
      writeOut(`${out}/top-${ss}.jpg`, await s.shot('jpeg', 88));
      log(ss, await s.eval(survey, { X0, Z0, W, H, cx, cz, R: 130 }));
    }
    const cams: Record<string, number[]> = {
      cq: [-650, 6, -755, -670, 5, -800], cqs: [-660, 6, -775, -650, 5, -735], rw: [-460, 6, -715, -470, 5, -680], hs: [-470, 6, -700, -450, 5, -730],
      par: [-385, 6, -620, -345, 5, -640], bqn: [-360, 6, -610, -410, 5, -610], bqm: [-360, 6, -520, -410, 5, -520], bqs: [-340, 6, -440, -400, 5, -420],
      bqe: [-300, 6, -380, -340, 5, -350], acm: [-280, 6, -470, -220, 5, -500], acm2: [-250, 6, -400, -190, 5, -430], bqtip: [-200, 6, -360, -190, 5, -290],
    };
    for (const [k, c] of Object.entries(cams)) {
      await s.eval(async (c) => { const g = (window as any).__game; await g.setCamera(c, true, 65); g.render(8); }, c);
      writeOut(`${out}/${k}.jpg`, await s.shot('jpeg', 88));
    }
    const r = await s.eval(() => {
      const w: any = window, S = w.__sv, ts = w.__game.services.get('trackside');
      const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
      return { hi: b64(S.hi), cat: b64(S.cat), names: S.names, people: Object.values(S.people), trees: Object.values(S.trees), cover: ts?.edgeCover, foot: ts?.footprints, spec: ts?.spectators, placed: ts?.stats?.placed, layers: Object.keys(ts?.layers ?? {}), kids: ts?.group?.children?.map((c: any) => c.name) };
    });
    fs.writeFileSync(`${out}/hi.bin`, Buffer.from(r.hi, 'base64')); fs.writeFileSync(`${out}/cat.bin`, Buffer.from(r.cat, 'base64'));
    delete (r as any).hi; delete (r as any).cat;
    writeOut(`${out}/survey.json`, r);
    await s.close();
  });
  return 0;
}
