/** Per-station extensions that need no edits to the shared kit. */
import * as THREE from 'three';
import type { FrameInfo, WorldContext } from '../../../core/world-types';
import { extendMaterial, inject } from '../../../render/lighting/shared';
import type { Shared } from '../kit/material';
import type { Frame } from '../walk';

export type FinishKind = 'granite' | 'marble' | 'floor' | 'concrete' | 'plaster' | 'paint' | 'steel' | 'alu' | 'wood' | 'none';
/** Optional hint for the shared finish on one custom pattern. Without it the pattern gets faint, neutral detail. `none` leaves the authored finish untouched. */
export interface FinishHint {
  kind: FinishKind;
  /** Strength of the scanned detail (default 0.8). */ detail?: number;
  /** Strength of the shared breakup and wear, 0..1.5 (default 0.4, as custom finishes usually author their own). */ wear?: number;
  /** Module of the pattern's own joints in metres, for per-panel variation. */ cell?: [number, number];
  /** Row offset as a fraction of the cell width. */ stagger?: number;
  /** Whether the joints are laid out in `vTUv` (default) or in station position. */ space?: 'uv' | 'pos';
}

export interface Dressing {
  /** Unique id for the shader cache. */ id: string;
  /** GLSL declarations: helper functions and uniforms. Prefix names to avoid clashes. */ head?: string;
  /** GLSL run after the stock patterns, e.g. `if (pat == 64) { tAlb *= 0.8; }`. Use pattern ids 64–255.
   *  Reads `pat`, `vTUv`, `vTPos`, `vTNrm`, `tdx`, `tdy`, `uAlb`, `uNrm`, `tH()`; writes `tAlb`, `tR`, `tM`, `tE`, `tCav`, `tBump`. */
  patterns?: string;
  /** Finish hints by pattern id. */ finishes?: Record<number, FinishHint>;
  uniforms?: Record<string, THREE.IUniform>;
  /** Add your own objects (textured artwork, animated pieces). `parent` is in the part's frame; `chunk(name)` follows that chunk's visibility. */
  attach?(o: { ctx: WorldContext; parent: THREE.Group; chunk(name: string): THREE.Object3D; frame: Frame; shared: Shared }): { update?(fi: FrameInfo): void; /** Resolves once asynchronously loaded content is in place. The station waits at most `READY_LIMIT_MS`. */ ready?: Promise<void>; dispose(): void } | void;
}

/** Longest a station holds back for optional content. */
export const READY_LIMIT_MS = 10000;
/** Waits for optional content up to `ms`. Content that arrives later may still be installed. */
export async function awaitReady(ready: Promise<void> | undefined, ms = READY_LIMIT_MS) {
  if (!ready) return;
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([ready.catch(() => {}), new Promise<void>((r) => { t = setTimeout(r, ms); })]);
  clearTimeout(t);
}

const END = 'diffuseColor.rgb = pat == 17';
const g = (v: number) => v.toFixed(3);
const WEAR: Record<FinishKind, string> = { granite: 'STONE', marble: 'STONE', floor: 'CONCRETE', concrete: 'CONCRETE', plaster: 'PAINT', paint: 'PAINT', steel: 'METAL', alu: 'METAL', wood: 'WOOD', none: 'NONE' };
const strip = (s = '') => s.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');

/** Custom patterns that sample the dressing's own textures (artwork) or animate with `uTime` (walkways, water). */
export function authoredPatterns(d: Dressing): number[] {
  const head = strip(d.head), body = strip(d.patterns);
  const marks = ['uTime', ...[...head.matchAll(/uniform\s+(?:\w+\s+)?sampler\w+\s+([\w\s,]+);/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()))];
  const hit = (s: string) => new RegExp(`\\b(?:${marks.join('|')})\\b`).test(s);
  // Helpers that use a mark carry it to their callers.
  const fns = [...head.matchAll(/\b\w+\s+(\w+)\s*\([^)]*\)\s*\{([^}]*)/g)].map((m) => [m[1], m[2]]);
  for (let grew = true; grew;) { grew = false; for (const [n, b] of fns) if (!marks.includes(n) && hit(b)) { marks.push(n); grew = true; } }
  const out = new Set<number>();
  for (const m of body.matchAll(/if\s*\(\s*(pat\s*==\s*\d+(?:\s*\|\|\s*pat\s*==\s*\d+)*)\s*\)\s*\{/g)) {
    const from = m.index + m[0].length; let i = from, depth = 1;
    for (; i < body.length && depth; i++) depth += body[i] === '{' ? 1 : body[i] === '}' ? -1 : 0;
    if (hit(body.slice(from, i))) for (const id of m[1].match(/\d+/g)!) if (+id >= 64) out.add(+id);
  }
  return [...out];
}

export function hints(d: Dressing) {
  const f: Record<number, FinishHint> = { ...Object.fromEntries(authoredPatterns(d).map((id) => [id, { kind: 'none' as const }])), ...d.finishes };
  return Object.entries(f).map(([id, h]) => {
    const body = h.kind === 'none' ? 'keep = true;'
      : `share = ${g(Math.min(1.5, Math.max(0, h.wear ?? 0.4)))}; wi.cls = WEAR_${WEAR[h.kind] ?? 'AUTO'}; wi.satin = ${h.kind === 'granite' ? '1.3' : '1.0'}; id = TS_${h.kind.toUpperCase()}; k = ${g(h.detail ?? 0.8)}; nk = 0.4; stag = ${g(h.stagger ?? 0)}; vary = 1.0; cell = ${h.cell ? `vec2(${g(h.cell[0])}, ${g(h.cell[1])})` : 'vec2(0.0)'}; G = ${h.space === 'pos' ? 'M' : 'vTUv'};`;
    return `if (pat == ${Number(id)}) { ${body} }`;
  }).join('\n');
}
export function dress(m: THREE.Material, d?: Dressing) {
  if (!d || !(d.head || d.patterns || d.finishes)) return;
  extendMaterial(m, {
    id: 'transit-dress-' + d.id, uniforms: d.uniforms,
    apply(s) {
      const f = d.head ? inject(s.fragmentShader, 'clipping_planes_pars_fragment', d.head) : s.fragmentShader;
      s.fragmentShader = f.replace(END, `${d.patterns ?? ''}\n${END}`).replace('//TR_HINTS', hints(d));
    },
  });
}
