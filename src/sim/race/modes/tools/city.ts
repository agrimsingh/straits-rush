// Generate, measure and check the city errands against the loaded world.
// npm run sync-assets
// npm run headless -- src/sim/race/modes/tools/city.ts [out.json|-] [bake|refit|check|fresh] [plot.jpg|-] [district]
// `bake` generates content from the road network, measures it and writes one file per district to roam/city/.
// `refit` keeps baked errands and refreshes postcards, rivals and the errand near the spawn.
// `fresh` checks freshly generated content without the baked targets.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import type { Roads } from '../../../../world/roads/sim/api';
import { createRace, fallbackRoam, tracks } from '../../../registry';
import type { TrackRuntime } from '../../../trackTypes';
import { loadWorld, world } from '../../../world';
import { cityNetwork, entrySeed, generateFromWorld } from '../roam/citygen';
import { CITY_CONTENT, CITY_DISTRICTS, cityContent, contentOutside, entrySeeds, inArea, mergeContent } from '../roam/content';
import { districtSigs, refitCity, welcomeErrand, type EntrySeed, type Generated } from '../roam/generate';
import { dist, type Network } from '../roam/network';
import { cardFooting, cityGround, footingOf, footingSpots } from '../roam/placement';
import type { ErrandDef, ErrandKind, RivalDef, RoamContent, Spot } from '../roam/types';
import { calibrate, examine, type Bench } from './calibrate';
import type { P } from './drive';
import { launch } from './measure';
import { plotCity, type CityRow } from './plot';
import { cum, Streets } from './streets';

const DIR = 'src/sim/race/modes/roam/city';

function bench(S: Streets, N: Network, e: ErrandDef): Bench {
  const route = (a: P, b: P) => {
    const i = N.near(a.x, a.z, 40, { y: a.y }), j = N.near(b.x, b.z, 40, { y: b.y });
    return i && j ? (N.roamLine(N.roam(i.w, i.s, 1200), j.w, j.s)?.p.slice(1, -1) ?? null) : null;
  };
  return { open: (x) => launch(S.rt, x).sim, path: e.objective.type === 'claim' ? [] : S.pathFor(e).pts, half: 4, corners: true, route };
}

/** Known entries, moved to where their course actually starts. */
function seeds(): EntrySeed[] {
  const list = entrySeeds().map((s) => { const d = tracks.get(s.trackId), q = d && entrySeed(d); return q ? { ...q, aliases: s.aliases } : s; });
  for (const d of tracks.values()) if (!list.some((s) => s.trackId === d.id)) { const q = entrySeed(d); if (q) list.push(q); }
  return list;
}

function write(g: Pick<Generated, 'sigs'>, c: RoamContent, skip: string[], only?: string) {
  mkdirSync(DIR, { recursive: true });
  const ids = Object.keys(c.districts ?? {});
  if (!only) for (const f of readdirSync(DIR)) if (f.endsWith('.json') && !ids.includes(f.slice(0, -5))) rmSync(`${DIR}/${f}`);
  const list = (xs: unknown[]) => (xs.length ? `[\n  ${xs.map((x) => JSON.stringify(x)).join(',\n  ')}\n ]` : '[]');
  for (const id of ids) {
    if (only && id !== only) continue;
    const mine = <T extends { district?: string }>(xs?: T[]) => (xs ?? []).filter((x) => x.district === id);
    const head = { id, name: c.districts![id], network: g.sigs[id], skip: skip.filter((k) => k.startsWith(`${id}_`)) };
    writeFileSync(`${DIR}/${id}.json`, `{\n ${JSON.stringify(head).slice(1, -1)},\n "errands": ${list(mine(c.errands))},\n "entries": ${list(mine(c.entries))},\n "collectibles": ${list(mine(c.collectibles))},\n "rivals": ${list(mine(c.rivals))}\n}\n`);
  }
}

function bake(S: Streets, N: Network, only?: string): RoamContent {
  const sp = S.rt.spawnPose(0), entries = seeds(), spawn = { ...sp.pos, heading: sp.heading }, skip: string[] = [], done = new Map<string, ErrandDef>();
  let g = generateFromWorld({ entries, spawn })!;
  for (let round = 0; round < 4; round++) {
    let again = false;
    for (const e of g.content.errands) {
      if (only && e.district !== only) continue;
      const key = JSON.stringify([g.attempts[e.id], e.start, e.objective]);
      if (done.has(key)) continue;
      const f = calibrate(e, bench(S, N, e));
      console.error(e.id, g.attempts[e.id], f ? `ok ${f.par ?? ''}` : 'rejected');
      if (f) done.set(key, f); else { skip.push(g.attempts[e.id]); again = true; }
    }
    if (!again) break;
    g = generateFromWorld({ entries, spawn, skip: new Set(skip) })!;
  }
  const errands = g.content.errands.flatMap((e) => { const f = done.get(JSON.stringify([g.attempts[e.id], e.start, e.objective])); return f ? [{ ...f, id: e.id, name: e.name, revealed: e.revealed }] : []; });
  const rivals = timeRivals(S, N, (g.content.rivals ?? []).filter((r) => !only || r.district === only));
  const c = { ...g.content, errands, rivals };
  write(g, c, skip, only);
  return c;
}

function timeRivals(S: Streets, N: Network, list: RivalDef[]): RivalDef[] {
  return list.flatMap((r) => {
    const duel = calibrate(r.duel, bench(S, N, r.duel));
    if (!duel) return [];
    const rematch = r.rematch ? calibrate(r.rematch, bench(S, N, r.rematch)) : null;
    return [{ ...r, duel, rematch: rematch ?? undefined }];
  });
}

/** Keep the baked errands and entries; refresh postcards and rivals and cover the spawn. */
function refit(S: Streets, N: Network): RoamContent {
  const c = mergeContent(CITY_CONTENT), sp = S.rt.spawnPose(0);
  const w = welcomeErrand(N, { ...sp.pos, heading: sp.heading }, c), f = w && calibrate(w, bench(S, N, w));
  if (f) c.errands.push(f);
  const net = cityNetwork()!;
  const fresh = refitCity(N, c, { landmarks: world.services.get('landmarks'), ground: net.probe.ground });
  const out = { ...c, collectibles: fresh.collectibles, rivals: timeRivals(S, N, fresh.rivals) };
  write({ sigs: districtSigs(N) }, out, CITY_DISTRICTS.flatMap((d) => d.skip ?? []));
  return out;
}

/** How far the main roads are from the nearest errand start. */
function coverage(N: Network, c: RoamContent) {
  const starts = (c.errands ?? []).map((e) => e.start);
  let all = 0, near = 0, worst = 0;
  for (const w of N.live) {
    if (w.rank < 3 || w.grade !== 'ground') continue;
    const d = Math.min(...starts.map((s) => dist(s, w.mid)));
    all += w.length; worst = Math.max(worst, d);
    if (d <= 500) near += w.length;
  }
  return { within500m: +(near / Math.max(1, all)).toFixed(3), farthest: Math.round(worst) };
}

function audit(S: Streets, N: Network, c: RoamContent, only?: string) {
  const rows: (CityRow & Record<string, unknown>)[] = [], issues: string[] = [], paths: { kind: ErrandKind; pts: P[] }[] = [];
  const g = cityGround(S.roads, S.rt);
  let spots = 0;
  const look = (id: string, list: Spot[], on: Parameters<typeof g.clear>[3]) => { spots += list.length; list.forEach((s, i) => { if (g.clear(s.x, s.z, s.y, on) === null) issues.push(`${id}[${i}]: blocked or off its ground`); }); };
  const mine = <T extends { district?: string }>(xs?: T[]) => (xs ?? []).filter((x) => !only || x.district === only);
  for (const e of [...mine(c.errands), ...mine(c.rivals).flatMap((r) => (r.rematch ? [r.duel, r.rematch] : [r.duel]))]) {
    look(e.id, footingSpots(e), footingOf(e.objective));
    const b = bench(S, N, e), o = e.objective;
    if (b.path.some((q) => !inArea(q, 80))) issues.push(`${e.id}: route leaves the play area`);
    paths.push({ kind: o.type, pts: o.type === 'claim' ? [e.start, ...o.zones] : b.path });
    const row = { ...examine(e, b), name: e.name, metres: b.path.length ? Math.round(cum(b.path).at(-1)!) : 0 };
    console.log(JSON.stringify(row));
    rows.push(row);
  }
  for (const k of mine(c.collectibles)) look(k.id, [k], cardFooting(k));
  for (const k of mine(c.entries)) look(k.trackId, k.exit ? [k, k.exit] : [k], 'road');
  return { rows, issues, spots, paths };
}

export default async function ([out, mode, jpg, only]: string[]) {
  await loadWorld();
  const net = cityNetwork();
  if (!net) { console.error('No road data. Run `npm run sync-assets` first.'); process.exitCode = 1; return; }
  const rt: TrackRuntime = createRace({ track: fallbackRoam(), config: { mode: 'freeroam', options: { modes: false } } }).track;
  const S = new Streets(net.roads as unknown as Roads, rt);
  const c = mode === 'bake' ? bake(S, net.net, only) : mode === 'refit' ? refit(S, net.net) : mode === 'fresh' ? generateFromWorld({ entries: seeds() })!.content : cityContent().content;
  if ((mode === 'bake' || mode === 'refit') && process.env.BAKE_ONLY) return;
  const a = audit(S, net.net, c, only);
  a.issues.push(...contentOutside(c).map((id) => `${id}: outside the play area`));
  const districts = Object.entries(c.districts ?? {}).map(([id, name]) => ({ id, name, errands: c.errands?.filter((e) => e.district === id).length, postcards: c.collectibles?.filter((e) => e.district === id).length, entries: c.entries?.filter((e) => e.district === id).map((e) => e.trackId) }));
  const summary = { buildings: world.services.has('buildings'), bounds: world.bounds, spots: a.spots, issues: a.issues, coverage: { ...coverage(net.net, c), fromSpawn: Math.round(Math.min(...(c.errands ?? []).map((e) => dist(e.start, rt.spawnPose(0).pos)))) }, districts, hiddenPostcards: c.collectibles?.filter((k) => k.place !== 'road').length, rivals: c.rivals?.length ?? 0 };
  console.log(JSON.stringify(summary));
  if (a.issues.length) process.exitCode = 1;
  if (out && out !== '-') writeFileSync(out, JSON.stringify({ ...summary, errands: a.rows }, null, 1));
  if (jpg && jpg !== '-') writeFileSync(jpg, plotCity(net.net.live.map((w) => net.net.points(w).map((p): [number, number] => [p.x, p.z])), a.paths, c, a.rows));
}
