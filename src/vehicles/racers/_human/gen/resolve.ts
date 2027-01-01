import { racerInfo } from '../../../core/catalog';
import type { HumanSpec } from '../spec';
import { hex, lum, mixc, mulc } from './paint';

const c = (v: string | undefined, d: string) => hex(v ?? d);

export function resolve(spec: HumanSpec) {
  const info = racerInfo(spec.id), pal = info?.palette ?? { primary: '#5a6b78', secondary: '#d0d0cc', accent: '#d08a2a', body: '#3A3F44' };
  const girth = { light: 0.9, medium: 1, heavy: 1.15 }[info?.weightClass ?? 'medium'];
  const b = spec.build ?? {}, su = spec.suit ?? {}, gl = spec.gloves ?? {}, bo = spec.boots ?? {}, he = spec.helmet ?? {};
  const base = c(su.base, pal.primary), panel = c(su.panel, pal.secondary), trim = c(su.trim, pal.accent), dark = c(su.dark, '#2c3034');
  let seed = 0; for (const ch of spec.id) seed = (seed * 31 + ch.charCodeAt(0)) % 997;
  const hb = c(he.base, su.base ?? pal.primary), hp = c(he.panel, su.panel ?? pal.secondary), ht = c(he.trim, su.trim ?? pal.accent);
  return {
    id: spec.id, number: spec.number ?? info?.number ?? 0, label: (spec.label ?? info?.name ?? '').toUpperCase(), sponsor: (spec.sponsor ?? '').toUpperCase(),
    seed: (spec.seed ?? seed) * 0.37, lite: spec.lite ?? false,
    build: { girth: b.girth ?? girth, shoulders: b.shoulders ?? 1, chest: b.chest ?? 1, waist: b.waist ?? 1, hips: b.hips ?? 1, limbs: b.limbs ?? 1, neck: b.neck ?? 1, bust: b.bust ?? 0, muscle: b.muscle ?? 0.4, belly: b.belly ?? 0, looseness: b.looseness ?? 0.35 },
    suit: {
      base, panel, trim, dark,
      stitch: su.stitch ? hex(su.stitch) : mixc(base, lum(base) > 0.5 ? dark : [0.85, 0.85, 0.85], 0.45),
      print: su.print ? hex(su.print) : Math.abs(lum(base) - lum(panel)) > 0.25 ? panel : lum(base) > 0.5 ? dark : hex('#e4e4e0'),
      pattern: su.pattern ?? 'yoke', fabric: su.fabric ?? 'woven', sleeves: su.sleeves ?? 'base', knees: su.knees ?? true, belt: su.belt ?? true,
      harness: su.harness ?? 'none', harnessColor: c(su.harnessColor, '#30343a'), hardware: c(su.hardware, '#a8adb2'),
      collar: su.collar ?? (su.jacket ? 'high' : 'stand'), collarColor: c(su.collarColor, su.jacket ?? su.trim ?? pal.accent),
      jacket: su.jacket ? hex(su.jacket) : null, jacketTrim: c(su.jacketTrim, su.trim ?? pal.accent),
    },
    gloves: { twoFinger: gl.twoFinger ?? false, base: c(gl.base, '#2a2d30'), panel: gl.panel ? hex(gl.panel) : mulc(base, 0.9), trim: c(gl.trim, su.panel ?? pal.secondary) },
    boots: { base: bo.base ? hex(bo.base) : mulc(base, 0.75), panel: c(bo.panel, su.panel ?? pal.secondary), trim: c(bo.trim, su.trim ?? pal.accent), sole: c(bo.sole, '#25221f') },
    helmet: {
      shape: he.shape ?? 'classic', scale: he.scale ?? 1, width: he.width ?? 1, length: he.length ?? 1, height: he.height ?? 1, chin: he.chin ?? 1, angularity: he.angularity,
      base: hb, panel: hp, trim: ht, pattern: he.pattern ?? 'swoosh', metallic: he.metallic ?? 0.15, matte: he.matte ?? false,
      visor: c(he.visor, '#3a4048'), mirror: he.mirror ?? (he.visor ? 0.85 : 0.3), iridescence: he.iridescence ?? 0.3,
      spoiler: he.spoiler ?? 'lip', spoilerColor: he.spoilerColor ? hex(he.spoilerColor) : he.carbonSpoiler ? hex('#222428') : ht, carbonSpoiler: he.carbonSpoiler ?? false,
      ridge: he.ridge ?? he.shape === 'low', pods: he.pods ?? false, scuffs: he.scuffs ?? 0, vents: he.vents ?? 2, brow: he.brow ?? !!(spec.sponsor), trimAccent: 'accent',
    },
  };
}
export type Resolved = ReturnType<typeof resolve>;
