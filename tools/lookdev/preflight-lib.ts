// Checks a stretch round before review: people in frame, tone against photographs, and the grade that would close the gap.
import type { CrowdCount } from './lib';
import { check, describe, type Metric, type Target, type Tone } from './tone';

export interface View { id: string; kind?: string; hour: number; weather?: string; scene: string; tone: Tone; refTone?: Tone; crowd?: CrowdCount }
export interface Advice { ev?: number; contrast?: number; saturation?: number; warmth?: number }
export type Band = 'day' | 'late' | 'dusk' | 'night';

export const bandOf = (h: number): Band => (h >= 8.5 && h < 17 ? 'day' : (h >= 17 && h < 18.75) || (h >= 7.5 && h < 8.5) ? 'late' : (h >= 18.75 && h < 19.6) || (h >= 6.5 && h < 7.5) ? 'dusk' : 'night');
export const isMatch = (v: View) => v.kind === 'photo' || /(^|-)match-/.test(v.id);

/** Fewest people within 40 m that still reads as a crowd in a chase view. */
export const MIN_NEAR = 12;

export function problems(now: View, was: View | undefined, target: Target | undefined): string[] {
  const out: string[] = [];
  if (now.kind === 'chase' && now.crowd) {
    const n = now.crowd.near, o = was?.crowd?.near;
    if (n < MIN_NEAR) out.push(`only ${n} people within 40 m in frame`);
    if (o !== undefined && o >= MIN_NEAR && n < o * 0.85) out.push(`fewer nearby people than before (${o} → ${n})`);
  }
  if (isMatch(now)) {
    if (!now.weather) out.push('matched view has no weather; set the one in the photo');
    if (now.refTone) {
      const lim: [Metric, number][] = [['p50', 25], ['contrast', 12], ['chroma', 6], ['warmth', 8]];
      for (const [k, l] of lim) if (Math.abs(now.tone[k] - now.refTone[k]) > l) out.push(`${k} ${now.tone[k]} against ${now.refTone[k]} in the photo`);
      return out;
    }
  }
  if (target) for (const m of check(now.tone, target)) if (['p5', 'p50', 'p95', 'contrast', 'local', 'chroma', 'warmth'].includes(m.metric)) out.push(describe(m));
  return out;
}

const med = (v: number[]) => { const s = [...v].sort((a, b) => a - b), i = s.length >> 1; return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2; };
const lim = (v: number, a: number, b: number) => Math.round(Math.min(b, Math.max(a, v)) * 100) / 100;

/** A cautious `localGrade` setting per time band, from the median gap to the target. Matched views aim at their photo. */
export function advise(views: View[], targets: Record<string, Target>): Partial<Record<Band, Advice>> {
  const by = new Map<Band, { v: View; t: Record<'p50' | 'contrast' | 'chroma' | 'warmth', number> }[]>();
  for (const v of views) {
    const T = targets[v.scene];
    const t = isMatch(v) && v.refTone ? v.refTone : T && { p50: T.bands.p50[1], contrast: T.bands.contrast[1], chroma: T.bands.chroma[1], warmth: T.bands.warmth[1] };
    if (!t) continue;
    const b = bandOf(v.hour); by.set(b, [...(by.get(b) ?? []), { v, t }]);
  }
  const out: Partial<Record<Band, Advice>> = {};
  for (const [b, l] of by) {
    const half = 0.6;
    const ev = med(l.map(({ v, t }) => 2.2 * Math.log2(t.p50 / Math.max(5, v.tone.p50)))) * half;
    const c = med(l.map(({ v, t }) => t.contrast / Math.max(5, v.tone.contrast)));
    const s = med(l.map(({ v, t }) => t.chroma / Math.max(1, v.tone.chroma)));
    const w = med(l.map(({ v, t }) => t.warmth - v.tone.warmth));
    const a: Advice = {};
    if (Math.abs(ev) >= 0.1) a.ev = lim(ev, -0.6, 0.6);
    if (Math.abs(c - 1) >= 0.08) a.contrast = lim(1 + (c - 1) * half, 0.85, 1.25);
    if (Math.abs(s - 1) >= 0.15) a.saturation = lim(1 + (s - 1) * half, 0.8, 1.25);
    if (Math.abs(w) >= 3) a.warmth = lim(w / 10, -1, 1);
    if (Object.keys(a).length) out[b] = a;
  }
  return out;
}

/** The chase view that best shows the crowd that was added. */
export function showcase(now: View[], was: Map<string, View>): View | undefined {
  const score = (v: View) => { const n = v.crowd?.near ?? 0; return n + Math.max(0, n - (was.get(v.id)?.crowd?.near ?? 0)); };
  return now.filter((v) => v.kind === 'chase' && was.has(v.id) && (v.crowd?.near ?? 0) >= MIN_NEAR).sort((a, b) => score(b) - score(a))[0];
}
