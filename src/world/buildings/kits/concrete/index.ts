// Concrete kit: 1960s–90s commercial and institutional buildings, and generic mid-rise blocks.
import { defineKit } from '../../core/kit';
import { defaultPlan } from '../../core/resolve';
import { bespokePlan, buildBespoke, hasBespoke } from './bespoke';
import { adjustSurvey, applyCharacter, surveyed } from './character';
import { far } from './far';
import { generate } from './generate';
import { adjustHero, applyHero, heroOf } from './heroes';
import { usesModules } from './modular';
import { calmContext } from './night';
import { buildSite, hasSite, siteAdjust, sitePlan } from './sites';
import { buildSpecial } from './special';
import { KNOBS, STYLES, concreteDefaults, serviceOnly } from './styles';

export default defineKit({
  id: 'concrete',
  styles: STYLES,
  knobs: KNOBS,
  customFar: true,
  curated: (b) => !!heroOf(b.id) || hasBespoke(b) || hasSite(b) || (b.p.kit === 'concrete' && !!surveyed(b)),
  defaults: (src, h, r, o) => applyHero(src, o, applyCharacter(src, h, o, concreteDefaults(src, h, r, o))),
  adjust: (part, src, o) => { adjustHero(part, src, o); adjustSurvey(part, src, o); siteAdjust(part, src, o); },
  plan(b, part) {
    const p = part.p, d = defaultPlan(b, part);
    const own = sitePlan(b, part);
    if (own) return own;
    const hero = bespokePlan(b, part);
    if (hero) return { ...d, ...hero };
    const sp = surveyed(b)?.special;
    if (sp === 'canopy') return { height: p.gf, recess: 0, walkable: true, edges: 'none', kind: 'residence' };
    if (sp === 'bangkok') return { height: p.gf, recess: 0, edges: 'none', kind: 'lobby' };
    if (sp === 'honglim') return { ...d, height: p.gf, recess: b.override?.arcade ?? 3 };
    const arc = surveyed(b)?.p?.arcade;
    if (arc) return { ...d, recess: arc };
    if (serviceOnly(b, p)) return { height: p.gf, recess: 0, kind: 'service', edges: 'none' };
    const unit = d.unit ? Math.max(6, Math.round((Math.round(7.2 / p.bay) * p.bay) * 10) / 10) : 0;
    if (b.override?.arcade !== undefined || !d.recess) return { ...d, unit };
    // Leave room for interiors behind a colonnade on shallow or small parts.
    const lim = part.area < 350 || part.top < p.gf + 2.5 ? 0 : Math.max(0, part.obb.hv - 4.5);
    const recess = Math.min(d.recess, lim);
    return { ...d, unit, recess: recess < 1.8 ? 0 : recess };
  },
  build(raw) {
    let ctx = calmContext(raw);
    if (hasSite(raw.b)) {
      const rest = buildSite(ctx);
      if (rest.length < ctx.parts.length) { raw.hostFrom = undefined; if (!rest.length) return; ctx = { ...ctx, parts: rest }; }
    }
    if (buildBespoke(ctx) || buildSpecial(ctx)) return;
    if (ctx.lod === 2) far(ctx); else generate(ctx);
    if (usesModules(raw)) raw.hostFrom = undefined;
  },
});
