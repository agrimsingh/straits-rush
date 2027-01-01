// Photo-fitted night light for the Fullerton group, applied after each material's own lighting.
// It wraps the bay light at compile time, so the materials stay in their shared programs.
import { withPost } from '../fullerton-mat/post';
import { COMMON, HEAD, TAIL } from './common';
import { BODY, GROUNDS, ROOF } from './hotel';
import { ONE, ONE_PARS } from './one';
import { fullertonFitU } from './scheme';

export { fullertonFitU };

interface Part { pars?: string; body: string; }
const PARTS: Record<string, Part> = {
  'fullerton-body': { body: BODY },
  'fullerton-roof': { body: ROOF },
  'fullerton-grounds': { body: GROUNDS },
  'one-fullerton-1': { pars: ONE_PARS, body: ONE },
};

type Lit = { pars: string; lit: string } | null;
export interface FitPart { pars: string; body: string }
export interface FitGroup { ids: string[]; parts: (FitPart | undefined)[]; rename: ((code: string, own?: string) => string)[] }

/** Light that follows the bay light on one material, in that material's own names. */
export function fullertonPart(id: string, uniforms: readonly string[]): FitPart | undefined {
  const p = PARTS[id];
  if (!p) return undefined;
  // The baked atlas lives on the material's own uniforms.
  const post = uniforms.includes('uFmOn') ? withPost(id, p.body) : undefined;
  return { pars: (p.pars ?? '') + (post?.pars ?? ''), body: post?.body ?? p.body };
}

/** Wraps the bay light of one material, or of the Fullerton members of a shared program with the parts recorded for them. */
export function fullertonFit(id: string, bay: Lit, group?: FitGroup, uniforms: readonly string[] = []): Lit {
  if (!bay) return bay;
  const parts = group ? group.parts : [fullertonPart(id, uniforms)];
  if (!parts.some(Boolean)) return bay;
  let pars = '', lit = '';
  parts.forEach((p, at) => {
    if (!p) return;
    if (group) {
      const decl = p.pars.replace(/^\s*#undef.*$/gm, '');
      pars += group.rename[at](p.pars, decl) + '\n';
      lit += `if (uLmSel == ${at}) {\n${group.rename[at](p.body, decl)}\n}\n`;
    } else { pars += p.pars; lit += p.body; }
  });
  const gate = group ? parts.flatMap((p, at) => (p ? [`uLmSel == ${at}`] : [])).join(' || ') : 'true';
  return { pars: bay.pars + COMMON + pars, lit: bay.lit + `\n{\n${HEAD.replace('if (ffK > 0.0) {', `if (ffK > 0.0 && (${gate})) {`)}${lit}${TAIL}\n}\n` };
}
