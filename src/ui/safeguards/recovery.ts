/** Wording, timing and the retry offer for crash recovery. */
import { contextLoss } from '../../core/contextLoss';
import type { QualityTier } from '../../core/quality';
import { launchHooks, type LaunchHooks } from '../../safeguards/launch';
import { retryLower, retryTier, type RecoveryNotice } from '../../safeguards/recovery';
import { cap } from '../core/dom';
import type { ConfirmOpts, Ui } from '../core/types';

/** Seconds the notice stays up. */
export const NOTICE_S = 15;
/** Pause before the retry offer, so a second press of the key that launched the race misses it. */
export const OFFER_MS = 600;

export interface NoticeCopy {
  kicker: string; title: string; body: string; hint: string;
  /** Tiers to show side by side, or null when nothing changed. */
  drop: { from: string; to: string } | null;
}

const WHY: Record<RecoveryNotice['reason'], { kicker: string; title: string; same: string; why: string }> = {
  crash: { kicker: 'Load interrupted', title: 'Quality lowered', same: 'Race interrupted', why: 'Your last race didn’t finish loading.' },
  'context-lost': { kicker: 'Graphics lost', title: 'Quality lowered', same: 'Graphics stopped', why: 'The graphics stopped working in your last session.' },
  retry: { kicker: 'Retrying', title: 'Running lighter', same: 'Race interrupted', why: 'You chose to retry on lower quality.' },
};

export function noticeCopy(n: RecoveryNotice): NoticeCopy {
  const w = WHY[n.reason] ?? WHY.crash, from = cap(n.from), to = cap(n.to);
  if (n.from === n.to) {
    const why = n.reason === 'retry' ? WHY.crash.why : w.why;
    const low = n.to === 'low' ? 'Quality is already on Low.' : `Quality stays on ${to}.`;
    return { kicker: w.kicker, title: w.same, body: `${why} ${low} Try closing other tabs and apps before you race again.`, hint: 'You can check quality in Settings.', drop: null };
  }
  const body = n.reason === 'retry' ? `Quality was lowered from ${from} to ${to} for this retry.` : `${w.why} Quality was lowered from ${from} to ${to}.`;
  return { kicker: w.kicker, title: w.title, body, hint: 'You can change quality in Settings.', drop: { from, to } };
}

/** Lifetime of the notice: waits on the title screen, counts down on the home screen and ends for good once a race launches. */
export class NoticeClock {
  left = NOTICE_S;
  done = false;
  held = false;
  private at: string | null = null;
  get visible() { return !this.done && (this.at === 'title' || this.at === 'home'); }
  screen(id: string | null) {
    if (id === 'loading') this.end();
    this.at = id;
  }
  tick(dt: number) { if (this.visible && this.at === 'home' && !this.held && (this.left -= dt) <= 0) this.end(); }
  end() { this.done = true; this.left = 0; }
}

export const retryOffer = (tier: QualityTier): ConfirmOpts & { icon: string } => ({
  title: 'Try again lighter?', icon: 'warn',
  body: `The race failed to load. ${cap(tier)} graphics quality uses less memory and may help. The game will reload, and you can change quality later in Settings.`,
  confirm: 'Retry on lower quality', cancel: 'Not now',
});

const blocked = () => contextLoss.lost || (typeof document !== 'undefined' && !!document.querySelector?.('[data-load-error],[data-stale-build]'));

/** Watch launches: `onLaunch` when one begins, and an offer to retry lower when one fails. Returns a remover. */
export function watchLaunches(ui: Pick<Ui, 'confirm' | 'top'> & { root?: HTMLElement }, onLaunch: () => void): () => void {
  let asking = false, off = false;
  const offer = async () => {
    if (off || asking || blocked() || ui.top !== 'home') return;
    const tier = retryTier();
    if (!tier) return;
    asking = true;
    // The dialog says the same as the failure toast, which would overlap it.
    ui.root?.classList.add('rc-asking');
    try { if ((await ui.confirm(retryOffer(tier))) && !off && !blocked()) retryLower(); } finally { asking = false; ui.root?.classList.remove('rc-asking'); }
  };
  const hooks: LaunchHooks = {
    before() { onLaunch(); },
    started() { onLaunch(); },
    // After every other hook, so recovery has recorded the failure.
    failed() { setTimeout(() => { offer().catch((err) => console.warn('[ui] retry offer failed', err)); }, OFFER_MS); },
  };
  launchHooks.push(hooks);
  return () => { off = true; const i = launchHooks.indexOf(hooks); if (i >= 0) launchHooks.splice(i, 1); };
}
