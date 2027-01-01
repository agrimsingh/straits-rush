import { assetIO, type AssetPack } from '../../../../core/assets-io';
import { LAYERS, photo, type LayerId, type Manifest, type PhotoSource, type Stretch } from './api';

type Entry = Awaited<ReturnType<PhotoSource['list']>>[number];
const DIR = 'lookdev/photo/';
const isLayer = (l: string): l is LayerId => (LAYERS as readonly string[]).includes(l);

/** The stretch a manifest belongs to; unknown stretches describe themselves. */
export function stretchOf(id: string, m?: Partial<Manifest> | null): Stretch | null {
  const known = photo.stretches.find((s) => s.id === id);
  if (known) return known;
  if (!m?.track || m.s0 === undefined || m.s1 === undefined) return null;
  return { id, track: m.track, s0: m.s0, s1: m.s1, hour: m.hour ?? 12, tolerance: (m as { tolerance?: number }).tolerance };
}

const clean = (f: string) => f.replace(/^\.\//, '');

/** Shipped content: one pack per stretch. */
export function packSource(): PhotoSource {
  const path = (s: string) => `${DIR}${s}.pack.bin`;
  const open = (s: string): Promise<AssetPack> => assetIO.pack(path(s));
  const at = (l: string, n: string, f: string) => `${l}/${n}/${clean(f)}`;
  return {
    async list(track) {
      const ids = new Set<string>();
      for (const p of await assetIO.list(DIR).catch(() => [] as string[])) {
        const m = /^lookdev\/photo\/([^/]+)\.pack\.bin/.exec(p);
        if (m) ids.add(m[1]);
      }
      if (!ids.size && !(await assetIO.index().catch(() => null))) {
        for (const s of photo.stretches) if (s.track === track && (await assetIO.has(path(s.id)).catch(() => false))) ids.add(s.id);
      }
      const out: Entry[] = [];
      for (const id of ids) {
        const known = stretchOf(id);
        if (known && known.track !== track) continue;
        try {
          const pk = await open(id);
          const index = pk.has('index.json') ? await pk.json<{ use?: Record<string, string> } & Partial<Manifest>>('index.json') : {};
          const use = index.use ?? (pk.meta.use as Record<string, string> | undefined) ?? {};
          for (const e of pk.list().sort()) {
            const m = /^([^/]+)\/([^/]+)\/layer\.json$/.exec(e);
            if (!m || !isLayer(m[1])) continue;
            const stretch = known ?? stretchOf(id, (index as { stretch?: Partial<Manifest> }).stretch) ?? stretchOf(id, index) ?? stretchOf(id, pk.meta) ?? stretchOf(id, await pk.json<Manifest>(e));
            if (stretch?.track === track) out.push({ stretch, layer: m[1], name: m[2], pick: use[m[1]] === m[2] });
          }
        } catch (e) { console.warn(`[lookdev-photo] ${path(id)} unreadable:`, e); }
      }
      return out;
    },
    async manifest(s, l, n) { const pk = await open(s), e = at(l, n, 'layer.json'); return pk.has(e) ? pk.json<Manifest>(e) : null; },
    url: (s, l, n, f) => `${path(s)}/${at(l, n, f)}`,
    bytes: async (s, l, n, f) => (await open(s)).read(at(l, n, f)),
  };
}
