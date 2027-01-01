import type { GameParams } from '../../../core/params';
import { isAutomated } from '../../../perf/adaptive/select';
import { evaluationGate } from '../../../perf/adaptive/settings';

/**
 * Whether pacing added for slow and serial shader compiles applies. Capture, benchmark and automated
 * sessions keep the old behaviour; `?ramp=1` turns it on under automation and `?ramp=0` turns it off.
 */
export function wantsPaceGuard(p: Pick<GameParams, 'raw' | 'manual' | 'cam' | 'view' | 'sandbox'> | undefined, automated = isAutomated()): boolean {
  const q = p?.raw;
  if (!p || !q) return false;
  const f = q.get('ramp');
  if (f !== null && ['0', 'false', 'off', 'no'].includes(f)) return false;
  if (evaluationGate(p) || q.has('perf') || q.has('capture') || q.has('cinematic') || q.get('quality') === 'cinematic') return false;
  return !automated || f !== null;
}
