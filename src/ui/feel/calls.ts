/** Wording, tone, priority and pacing of callouts. */
import type { FeelTuning, Moment, MomentKind } from './detect';

export interface Call { key: MomentKind; title: string; sub: string; tone: string; prio: number; value: number; other: number }

const STRUCK: Record<string, string> = { spin: 'Spun out', crash: 'Wrecked', slam: 'Slammed', tumble: 'Wrecked', spinout: 'Spun out', squashed: 'Squashed' };

export function callFor(m: Moment, name: (i: number) => string): Call | null {
  const who = m.other >= 0 ? name(m.other) : '';
  if (m.tag === 'quiet') return null;
  const c = (title: string, sub: string, tone: string, prio: number): Call => ({ key: m.kind, title, sub, tone, prio, value: m.value, other: m.other });
  switch (m.kind) {
    // Single passes show on the position counter only.
    case 'overtake': return m.tag === 'lead' ? c('In front', who, 'lead', 4) : m.value > 1 ? c(`Passed ${m.value}`, who, 'gain', 3) : null;
    case 'passed': case 'crash': return null;
    case 'near': return m.tag === 'hazard' ? c('Dodged', '', 'info', 2) : c('Near miss', who, 'info', 2);
    case 'drift': return m.value >= 3 ? c('Max drift', '', 't3', 2) : null;
    case 'air': return m.tag === 'trick' ? c('Trick air', `${m.value.toFixed(1)}s`, 'paper', 2) : m.value >= 1.5 ? c('Big air', `${m.value.toFixed(1)}s`, 'paper', 2) : null;
    case 'trick': return c('Trick', '', 'paper', 1);
    case 'hit': return c(STRUCK[m.tag ?? ''] ?? 'Hit', who && `by ${who}`, 'loss', 4);
    case 'struck': return c('Nailed it', who, 'boost', 3);
    case 'block': return c(m.tag?.includes('chope') ? 'Choped' : 'Blocked', '', 'gain', 3);
    case 'draft': return c('Slipstream', '', 'info', 1);
    case 'start': return c(m.value > 1 ? 'Clean launch' : 'Good launch', '', m.value > 1 ? 'boost' : 'gain', 3);
    case 'cut': return c('Shortcut', '', 'gain', 2);
    default: { const never: never = m.kind; return never; }
  }
}

/** Fold a repeat of the same kind into the call already showing. */
export function mergeCall(prev: Call, next: Call): Call {
  // Overtake calls carry the running chain length.
  if (next.key === 'overtake' && prev.value > next.value) {
    const n = prev.value + next.value;
    return { ...next, value: n, title: next.tone === 'lead' ? next.title : `Passed ${n}` };
  }
  return next;
}

/** Decides which moments earn a callout: chains passes and spaces out the lesser ones. */
export class CallGate {
  private chain = 0;
  private chainAt = -99;
  private last = -99;
  private byKind = new Map<MomentKind, number>();
  constructor(private t: FeelTuning) {}
  reset() { this.chain = 0; this.chainAt = this.last = -99; this.byKind.clear(); }

  admit(m: Moment, now: number, name: (i: number) => string): Call | null {
    const t = this.t;
    let x = m;
    if (m.kind === 'passed') this.chain = 0;
    if (m.kind === 'overtake' && m.tag !== 'quiet') {
      this.chain = (now - this.chainAt <= t.passChainTime ? this.chain : 0) + m.value;
      this.chainAt = now;
      x = { ...m, value: this.chain };
    }
    const c = callFor(x, name);
    if (!c) return null;
    const prev = this.byKind.get(c.key) ?? -99;
    if (c.key === 'overtake' && now - prev < t.callTime && this.chain > m.value) {
      // Extends the call already up.
      this.byKind.set(c.key, now); this.last = now;
      return c;
    }
    if (c.prio < 3) {
      if (now - this.last < t.callGapTime) return null;
      if (now - prev < (c.prio < 2 ? t.minorRepeatTime : t.callRepeatTime)) return null;
    }
    this.byKind.set(c.key, now); this.last = now;
    return c;
  }
}
