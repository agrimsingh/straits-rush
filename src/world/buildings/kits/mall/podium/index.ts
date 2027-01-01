// Chooses the podium description of a part: a survey, a generated scheme, or none for the older composer.
import type { Building, Override, Params, Part, SrcBuilding } from '../../../core/types';
import { capHeight } from '../roof';
import { isKnown, styleOf } from '../styles';
import { generated } from './schemes';
import { SURVEYED } from './surveyed';
import type { Podium } from './types';

export { buildPodium, farPodium, podiumPlan } from './build';

export const surveyOf = (id: string, part: string): Podium | undefined => SURVEYED[id]?.[part];

/** Surveys replace the fitted colours of the parts they cover. */
export function podiumAdjust(part: Part, src: SrcBuilding, o: Override) {
  const P = surveyOf(src.id, part.id);
  if (!P || part.p.x.podium === 'classic') return;
  const { x, ...rest } = P.params ?? {};
  part.p = { ...part.p, ...rest, gf: P.ground.h, arcade: P.ground.recess, x: { ...part.p.x, ...x, wallDress: 0 } } as Params;
  if (P.top && !o.h && !o.parts?.[part.id]?.h) part.top = P.top;
}

const COLOUR_ONLY = new Set(['at', 'conf', 'kit', 'style', 'wall', 'trim', 'glass', 'frame', 'accent', 'mat', 'roof', 'x', 'parts']);
/** Overrides that only recolour a building keep the generated composition. */
function shaped(o: Override | undefined): boolean {
  if (!o) return false;
  return Object.keys(o).some((k) => !COLOUR_ONLY.has(k)) || Object.keys(o.x ?? {}).some((k) => k !== 'podium');
}

const cache = new WeakMap<Building, Map<number, Podium | null>>();

function choose(b: Building, part: Part): Podium | null {
  const mode = part.p.x.podium ?? 'auto';
  if (mode === 'classic' || !part.onGround) return null;
  const S = surveyOf(b.id, part.id);
  if (S) return S;
  if (SURVEYED[b.id]) return null;
  const p = part.p, own = b.override?.parts?.[part.id];
  if (mode === 'auto') {
    if (styleOf(p.style) === 'hawker' || (p.x.feature ?? 'none') !== 'none' || p.pattern === 'arched' || p.pattern === 'bands') return null;
    if (shaped(own) || (b.p.kit === 'mall' && shaped(b.override))) return null;
    // well-known complexes keep the composition they were tuned with until surveyed
    if (b.parts.length > 8 || isKnown(b.src) || part.area > 12000 || part.edges.length > 40) return null;
  }
  if (part.area < 500 || part.obb.hv < 8 || part.top < 10 || part.top > 45 || capHeight(part) > 0.05) return null;
  return generated(b, part);
}

export function podiumOf(b: Building, part: Part): Podium | null {
  let m = cache.get(b);
  if (!m) cache.set(b, (m = new Map()));
  let P = m.get(part.index);
  if (P === undefined) { const src = b.parts[part.index]; P = src && src.p.kit === 'mall' ? choose(b, src) : null; m.set(part.index, P); }
  // parts cut or lifted at runtime fall back to the older composer
  return P && part.onGround && Math.abs(part.top - b.parts[part.index].top) < 0.01 ? P : null;
}

/** Claim surveyed buildings that the mall kit draws alone, so towers above keep their skyline toning. */
export const podiumCurated = (b: Building) => !!SURVEYED[b.id] && b.parts.every((q) => q.p.kit === 'mall');
