import { clearPassingFailures, enableLoadGuard, reportLoadFailure, wantsLoadGuard, type LoadFailure } from '../core/loadGuard';
import type { GameParams } from '../core/params';
import type { TileRecovery } from '../world/engine/streamer';

const TEXT = {
  roads: { title: 'The streets could not load', body: 'Part of the city failed to download. The game may have been updated, or the connection dropped.' },
  graphics: { title: 'The graphics stopped working', body: 'The browser lost its connection to the graphics card. This can happen when the device is short of memory or the graphics driver restarts.' },
};

const closers = new WeakMap<HTMLElement, () => void>();

export function hideLoadError(doc: Document = document) {
  const open = doc.querySelector<HTMLElement>('[data-load-error]');
  if (open) closers.get(open)?.();
}

/** Covers the game with an error and a reload button. Shown once; later failures are ignored. */
export function showLoadError(f: LoadFailure, doc: Document = document, reload: () => void = () => location.reload()): HTMLElement {
  const open = doc.querySelector<HTMLElement>('[data-load-error]');
  // A lost context outranks a load error, which might otherwise close again.
  if (open && f.what === 'graphics' && open.getAttribute('data-load-error') !== 'graphics') hideLoadError(doc);
  else if (open) return open;
  const el = (tag: string, css: string, text = '') => { const e = doc.createElement(tag); e.style.cssText = css; e.textContent = text; return e; };
  const root = el('div', 'position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;background:#0b101c;color:#f2f4f8;font:16px/1.5 system-ui,-apple-system,sans-serif;padding:24px;pointer-events:auto');
  root.setAttribute('data-load-error', f.what);
  root.setAttribute('role', 'alertdialog');
  root.setAttribute('aria-modal', 'true');
  const box = el('div', 'max-width:420px;text-align:center');
  const t = TEXT[f.what];
  const title = el('h1', 'margin:0 0 12px;font-size:28px;font-weight:700;line-height:1.2', t.title);
  const body = el('p', 'margin:0 0 24px;color:#b8c0cf', `${t.body} ${f.passing ? 'Still trying. You can also reload now.' : 'Reload to try again.'}`);
  const btn = el('button', 'font:600 16px system-ui,-apple-system,sans-serif;padding:12px 36px;border:0;border-radius:6px;background:#e8452c;color:#fff;cursor:pointer;outline:2px solid rgba(255,255,255,.55);outline-offset:3px', 'Reload') as HTMLButtonElement;
  btn.type = 'button';
  btn.addEventListener('click', reload);
  const detail = el('p', 'margin:24px 0 0;font-size:12px;color:#7d879a;overflow-wrap:anywhere', f.message.slice(0, 160));
  box.append(title, body, btn, detail);
  root.append(box);
  // Keep keys from the game underneath. A key held while driving must not trigger the reload.
  const shown = Date.now();
  const keys = (e: KeyboardEvent) => {
    e.stopImmediatePropagation();
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (e.key === 'Enter' && !e.repeat && Date.now() - shown > 800) reload();
    }
  };
  doc.defaultView?.addEventListener('keydown', keys, true);
  closers.set(root, () => { doc.defaultView?.removeEventListener('keydown', keys, true); root.remove(); });
  doc.exitPointerLock?.();
  doc.body.append(root);
  btn.focus();
  return root;
}

interface GuardedApp {
  readonly params: GameParams;
  readonly streamer: { setRecovery(r: TileRecovery | null): void };
  readonly ctx?: { race: unknown };
}

/** Turn on retries and the reload screen for essential loads in live play. */
export function guardLoads(app: GuardedApp) {
  if (!wantsLoadGuard(app.params)) return;
  enableLoadGuard((f) => showLoadError(f), undefined, () => hideLoadError());
  app.streamer.setRecovery({
    pool: [1000, 2000, 4000, 6000],
    tile: [500, 1500, 3000],
    near: 150,
    again: 8000,
    essential: (l) => (l.slot ?? l.id) === 'ground' || l.id === 'roads',
    active: () => !!app.ctx?.race,
    report: (_layer, message, final) => reportLoadFailure('roads', message, !final),
    healed: clearPassingFailures,
  });
}
