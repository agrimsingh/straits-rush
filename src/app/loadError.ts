import { clearPassingFailures, enableLoadGuard, reportLoadFailure, wantsLoadGuard, type LoadFailure } from '../core/loadGuard';
import type { GameParams } from '../core/params';
import type { QualityTier } from '../core/quality';
import { retryLower, retryTier } from '../safeguards/recovery';
import type { TileRecovery } from '../world/engine/streamer';

const TEXT = {
  roads: { title: 'The streets could not load', body: 'Part of the city failed to download. The game may have been updated, or the connection dropped.' },
  graphics: { title: 'The graphics stopped working', body: 'The browser lost its connection to the graphics card. This can happen when the device is short of memory or the graphics driver restarts.' },
};

const closers = new WeakMap<HTMLElement, () => void>();
const passing = new WeakSet<HTMLElement>();

/** Input for an error screen that offers a choice. */
export interface LoadErrorKeys { move(): void; press(): void }
let choices: { keys: LoadErrorKeys } | null = null;
let watcher: ((k: LoadErrorKeys | null) => void) | null = null;
const offer = (c: typeof choices) => { choices = c; try { watcher?.(c?.keys ?? null); } catch (err) { console.warn('[app] error screen input', err); } };

/** Lets the menus, whose key handler runs first, hand input to an error screen with a choice. */
export function watchLoadError(fn: (k: LoadErrorKeys | null) => void): () => void {
  watcher = fn;
  if (choices) fn(choices.keys);
  return () => { if (watcher === fn) watcher = null; };
}

function lowerTier(f: LoadFailure): QualityTier | null {
  if (f.passing) return null;
  try { return retryTier(); } catch (err) { console.warn('[app] retry tier', err); return null; }
}

const BTN = 'font:600 16px system-ui,-apple-system,sans-serif;padding:12px 36px;border:0;border-radius:6px;background:#e8452c;color:#fff;cursor:pointer;';
const RING = 'outline:2px solid rgba(255,255,255,.55);outline-offset:3px';

export function hideLoadError(doc: Document = document) {
  const open = doc.querySelector<HTMLElement>('[data-load-error]');
  if (open) closers.get(open)?.();
}

/** Covers the game with an error and a reload button. Shown once; later failures are ignored. */
export function showLoadError(f: LoadFailure, doc: Document = document, reload: () => void = () => location.reload()): HTMLElement {
  const open = doc.querySelector<HTMLElement>('[data-load-error]');
  // A lost context outranks a load error, which might otherwise close again.
  if (open && f.what === 'graphics' && open.getAttribute('data-load-error') !== 'graphics') hideLoadError(doc);
  // A final failure replaces a passing one when there is a lower tier to offer.
  else if (open && passing.has(open) && lowerTier(f)) hideLoadError(doc);
  else if (open) return open;
  const el = (tag: string, css: string, text = '') => { const e = doc.createElement(tag); e.style.cssText = css; e.textContent = text; return e; };
  const root = el('div', 'position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;background:#0b101c;color:#f2f4f8;font:16px/1.5 system-ui,-apple-system,sans-serif;padding:24px;pointer-events:auto');
  root.setAttribute('data-load-error', f.what);
  if (f.passing) passing.add(root);
  const tier = lowerTier(f);
  root.setAttribute('role', 'alertdialog');
  root.setAttribute('aria-modal', 'true');
  const box = el('div', 'max-width:420px;text-align:center');
  const t = TEXT[f.what];
  const title = el('h1', 'margin:0 0 12px;font-size:28px;font-weight:700;line-height:1.2', t.title);
  const next = f.passing ? 'Still trying. You can also reload now.' : tier ? `Retrying on ${tier[0].toUpperCase()}${tier.slice(1)} quality uses less memory and may help.` : 'Reload to try again.';
  const body = el('p', 'margin:0 0 24px;color:#b8c0cf', `${t.body} ${next}`);
  const detail = el('p', 'margin:24px 0 0;font-size:12px;color:#7d879a;overflow-wrap:anywhere', f.message.slice(0, 160));
  // Keep keys from the game underneath. A key held while driving must not trigger the reload.
  const shown = Date.now();
  let first: HTMLButtonElement, keys: (e: KeyboardEvent) => void, mine: typeof choices = null;
  if (tier) {
    box.style.cssText = 'max-width:520px;text-align:center';
    const row = el('div', 'display:flex;flex-wrap:wrap;justify-content:center;gap:16px');
    let at = 0;
    const look = [`${BTN}padding:12px 28px;`, `${BTN}padding:12px 28px;background:#2a3346;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25);`];
    const acts = [() => retryLower(), () => reload()];
    const btns = ['Retry on lower quality', 'Reload'].map((label, i) => {
      const b = el('button', look[i], label) as HTMLButtonElement;
      b.type = 'button';
      b.setAttribute(i ? 'data-reload' : 'data-retry-lower', i ? '' : tier);
      b.addEventListener('click', acts[i]);
      b.addEventListener('focus', () => mark(i));
      return b;
    });
    const mark = (i: number) => { at = i; btns.forEach((b, j) => { b.style.cssText = look[j] + (j === i ? RING : 'outline:none'); }); };
    mark(0);
    const k: LoadErrorKeys = {
      move() { const i = 1 - at; mark(i); btns[i].focus(); },
      press() { if (Date.now() - shown > 800) acts[at](); },
    };
    mine = { keys: k };
    keys = (e) => {
      e.stopImmediatePropagation();
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (e.key === 'Enter' && !e.repeat) k.press(); }
      else if (e.key === 'Tab' || e.key?.startsWith('Arrow')) { e.preventDefault(); k.move(); }
    };
    row.append(...btns);
    box.append(title, body, row, detail);
    first = btns[0];
  } else {
    const btn = el('button', BTN + RING, 'Reload') as HTMLButtonElement;
    btn.type = 'button';
    btn.addEventListener('click', reload);
    box.append(title, body, btn, detail);
    first = btn;
    keys = (e) => {
      e.stopImmediatePropagation();
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (e.key === 'Enter' && !e.repeat && Date.now() - shown > 800) reload();
      }
    };
  }
  root.append(box);
  doc.defaultView?.addEventListener('keydown', keys, true);
  closers.set(root, () => { doc.defaultView?.removeEventListener('keydown', keys, true); root.remove(); if (mine && choices === mine) offer(null); });
  doc.exitPointerLock?.();
  doc.body.append(root);
  first.focus();
  if (mine) offer(mine);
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
