// Regenerates groups.json: fixed groups of extendUber extensions that share one program.
// npm run headless -- src/world/landmarks/_kit/share/generate.ts
// Run it again after editing extensions; edited ones fall back to their own program until then.
// With --refresh, existing groups keep their members and only new or displaced extensions are placed.
// With --strict a failed build writes nothing.
import fs from 'node:fs';
import type * as THREE from 'three';
import { authoredMetas } from '../api';
import { bakeable } from '../bake/format';
import { bakeSize } from '../bake/live';
import type { BakeSpec } from '../bake/spec';
import { kitMaterial, setShaderTier, surfaceAt, uberAfter, uberRecipe } from '../material';
import { asQualityTier, tierLevel, type Lod } from '../pure';
import { loadDef } from '../register';
import { buildLod } from '../runtime';
import { shareable, uniformsFit, type ShareSource } from './merge';

const FILE = 'src/world/landmarks/_kit/share/groups.json';
/** Members and GLSL characters per group. Larger groups save more compiles and cost more registers. */
const MAX_MEMBERS = 5, MAX_CHARS = 60000;
/** How far past its size limit a refreshed group may grow. */
const REFRESH_SLACK = 12000;
/** Glass extensions are small and cover little of the screen, so many more fit in one program. */
const GLASS_MEMBERS = 24, GLASS_CHARS = 80000;

export default async function (args: string[]) {
const refresh = args.includes('--refresh'), strict = args.includes('--strict');
const tier = asQualityTier(args.find((a) => !a.startsWith('--'))) ?? 'high';
setShaderTier(tierLevel(tier));
const out: Record<string, { src: ShareSource; at: readonly number[]; kinds: Record<string, number>; patched: boolean }> = {};
for (const meta of authoredMetas()) {
  const def = await loadDef(meta);
  for (const lod of [0, 1, 2] as Lod[]) {
    try {
      const { root } = await buildLod(def, lod, tier === 'ultra' ? 'high' : tier, tier);
      const parts: Record<string, BakeSpec | undefined> = { '': def.bake, ...root.userData.lmParts };
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.geometry.attributes.lmInfo) return;
        const r = uberRecipe(m.material as THREE.Material);
        if (!r?.[2]) return;
        const { uniforms, ...ext } = r[2];
        const part = (m.userData.lmPart ?? '') as string, spec = parts[part];
        const info = m.geometry.attributes.lmInfo.array;
        let scan = false;
        for (let i = 0; i < info.length; i += 3) if (surfaceAt(info[i])?.spec.scan) { scan = true; break; }
        const mat = m.material as THREE.Material;
        const baked = !mat.transparent && (scan || !!mat.userData.lmBaked || (!!spec && bakeSize(spec, lod) > 0 && bakeable(root, part).includes(m)));
        const { vertexStatic: _, ...src } = ext;
        const after = uberAfter(r[2]);
        const e = (out[ext.id] ??= { src: { ...src, uniforms: Object.keys(uniforms ?? {}), ...(after ? { after } : {}) }, at: meta.origin, kinds: { b: 0, p: 0 }, patched: String(mat.onBeforeCompile) !== String(kitMaterial('opaque').onBeforeCompile) || !uniformsFit(ext.pars ?? '', uniforms) });
        e.kinds[baked ? 'b' : 'p']++;
      });
    } catch (e) { console.error(meta.id, lod, String(e)); if (strict) throw e; }
  }
}
const size = (e: ShareSource) => [e.pars, e.code, e.lit, e.vertex, e.vertexPars].join('').length;
const groups: Record<string, ShareSource[]> = {};
const before: Record<string, ShareSource[]> = refresh && fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : {};
const oldNarrow = new Map(Object.values(before).flat().map((e) => [e.id, e.narrow ?? -1]));
type Entry = (typeof out)[string];
const place = (prefix: string, pool: Entry[], most: number, chars: number, make: (e: Entry) => ShareSource) => {
  if (refresh) {
    for (const [g, l] of Object.entries(keepGroups(before, prefix, pool, size, most, chars, chars + REFRESH_SLACK, new Set(Object.keys(groups))))) groups[g] = l.map(make);
    return;
  }
  let at = 0, n = 0;
  while (groups[`${prefix}${n}`]) n++;
  partition(pool.map((e) => size(e.src)), most, chars).forEach((len) => {
    groups[`${prefix}${n++}`] = pool.slice(at, at + len).map(make);
    at += len;
  });
};
// Each wear setting is its own program, so members of a group share one.
const wearOf = (e: ShareSource) => String((e as { wear?: number | false }).wear ?? 1);
for (const kind of ['o:b', 'o:p', 'glass:p']) {
  const [pass, k] = kind.split(':');
  // Render's decorator treats these names differently.
  const pool = Object.values(out).filter((e) => (e.src.pass ?? 'o') === pass && (e.kinds.b >= e.kinds.p ? 'b' : 'p') === k && shareable(e.src) && !e.patched && !/^mbs-|supertree|lea|foliage|tree|fullerton-r2/.test(e.src.id) && !(pass === 'o' && /glass/i.test(e.src.id)))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[2] - b.at[2] || a.src.id.localeCompare(b.src.id));
  if (refresh && pass === 'glass') {
    // Narrow glass groups live on in the `narrow` field.
    groups.glassp0 = pool.map((e) => ({ ...e.src, narrow: oldNarrow.get(e.src.id) ?? -1 }));
    continue;
  }
  for (const w of new Set(['1', ...pool.map((e) => wearOf(e.src))])) place(`${pass}${k}`, pool.filter((e) => wearOf(e.src) === w), MAX_MEMBERS, MAX_CHARS, (e) => ({ ...e.src, baked: k === 'b' }));
}
{
  const pool = Object.values(out).filter((e) => e.src.pass === 'glass' && shareable(e.src, true) && !e.patched && !/supertree|lea|foliage|tree|fullerton-r2/.test(e.src.id))
    .sort((a, b) => a.at[0] - b.at[0] || a.at[2] - b.at[2] || a.src.id.localeCompare(b.src.id));
  const narrow = new Map<string, number>();
  for (const k of Object.keys(groups)) if (k.startsWith('glassp')) { for (const e of groups[k]) narrow.set(e.id, e.narrow ?? +k.slice(6)); delete groups[k]; }
  place('glassp', pool, GLASS_MEMBERS, GLASS_CHARS, (e) => ({ ...e.src, baked: false, narrow: narrow.get(e.src.id) ?? -1 }));
}
for (const e of Object.values(out)) if (!shareable(e.src, true) || e.patched) console.log('kept separate:', e.src.id);
for (const [g, l] of Object.entries(groups)) console.log(g, l.reduce((t, e) => t + size(e), 0), l.map((e) => e.id).join(' '));
fs.writeFileSync(FILE, JSON.stringify(groups, null, 1) + '\n');
}

/** Lengths of consecutive runs of 2..MAX_MEMBERS: the fewest runs within MAX_CHARS, then the most even split. */
function partition(w: number[], most = MAX_MEMBERS, chars = MAX_CHARS): number[] {
  const n = w.length, sum = [0];
  for (const x of w) sum.push(sum[sum.length - 1] + x);
  let best: number[] = [];
  for (let k = Math.max(1, Math.ceil(n / most)); k <= n / 2; k++) {
    const cost = Array.from({ length: k + 1 }, () => Array<number>(n + 1).fill(Infinity)), cut = cost.map((r) => r.map(() => 0));
    cost[0][0] = 0;
    for (let j = 1; j <= k; j++) for (let i = 2; i <= n; i++) for (let l = 2; l <= most && l <= i; l++) {
      const c = Math.max(cost[j - 1][i - l], sum[i] - sum[i - l]);
      if (c < cost[j][i]) { cost[j][i] = c; cut[j][i] = l; }
    }
    best = [];
    for (let j = k, i = n; j > 0; j--) { best.unshift(cut[j][i]); i -= cut[j][i]; }
    if (cost[k][n] <= chars) break;
  }
  return best;
}

/**
 * Keep earlier groups with their members' current source. The largest member of an oversized group moves out.
 * Newcomers join the nearest group with room, or pair up with another newcomer; those too large for either stay alone.
 */
function keepGroups<E extends { src: ShareSource; at: readonly number[] }>(before: Record<string, ShareSource[]>, prefix: string, pool: E[],
  size: (e: ShareSource) => number, most: number, chars: number, limit: number, taken: Set<string>) {
  const by = new Map(pool.map((e) => [e.src.id, e])), placed = new Set<E>();
  const groups: Record<string, E[]> = {};
  const total = (l: E[]) => l.reduce((t, e) => t + size(e.src), 0);
  for (const [g, l] of Object.entries(before)) {
    if (!new RegExp(`^${prefix}\\d+$`).test(g)) continue;
    const now = l.flatMap((e) => by.get(e.id) ?? []);
    while (now.length > 1 && total(now) > limit) now.splice(now.reduce((b, e, i) => (size(e.src) > size(now[b].src) ? i : b), 0), 1);
    if (now.length < 2) continue;
    groups[g] = now;
    for (const e of now) placed.add(e);
  }
  const gap = (a: E, l: E[]) => Math.min(...l.map((e) => Math.hypot(e.at[0] - a.at[0], e.at[2] - a.at[2])));
  const nearest = (e: E, cap: number) => Object.values(groups).filter((l) => l.length < most && total(l) + size(e.src) <= cap).sort((a, b) => gap(e, a) - gap(e, b))[0];
  const rest: E[] = [];
  for (const e of pool) {
    if (placed.has(e)) continue;
    const g = nearest(e, chars);
    if (g) g.push(e); else rest.push(e);
  }
  let n = 0;
  while (rest.length) {
    const e = rest.shift()!;
    const mate = rest.filter((o) => size(e.src) + size(o.src) <= limit).sort((a, b) => gap(e, [a]) - gap(e, [b]))[0];
    if (mate) {
      rest.splice(rest.indexOf(mate), 1);
      while (groups[`${prefix}${n}`] || taken.has(`${prefix}${n}`)) n++;
      groups[`${prefix}${n}`] = [e, mate];
    } else nearest(e, limit)?.push(e);
  }
  return groups;
}
