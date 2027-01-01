/**
 * Temporary screen shown on phones and tablets in place of the game.
 * `?mobile=play` skips it and loads the game; `?mobile=notice` shows it on any device, automated runs included.
 */
import { splash } from '../app/splash';
import { isMobileDevice, type NavLike } from '../core/browser';
import css from './notice.css?inline';

const GAME_TITLE = 'Straits Rush';

export interface NoticeEnv {
  search?: string;
  pathname?: string;
  nav?: NavLike & { webdriver?: boolean };
  capture?: boolean;
}

const off = (v: string | null) => v !== null && ['0', 'false', 'off', 'no'].includes(v.toLowerCase());
/** Same sessions `wantsLoadGuard` and `evaluationGate` leave alone. Kept local so the entry stays small. */
const TOOL_KEYS = ['manual', 'capture', 'cam', 'view', 'sandbox', 'scene', 'perf', 'standalone', 'alpha', 'cinematic', 'only'];

function isToolRun(q: URLSearchParams, pathname: string): boolean {
  const mode = q.get('mode');
  return TOOL_KEYS.some((k) => q.has(k)) || (q.has('lat') && q.has('lon')) || /\/sandbox\/[^/]+/.test(pathname) ||
    mode === 'spectate' || mode === 'sandbox' || off(q.get('hud')) || q.get('quality') === 'cinematic' || !!q.get('without')?.trim();
}

export function wantsMobileNotice(env: NoticeEnv = {}): boolean {
  const q = new URLSearchParams(env.search ?? location.search), f = q.get('mobile')?.toLowerCase();
  if (f === 'notice') return true;
  if (f === 'play') return false;
  const n = env.nav ?? (navigator as NavLike & { webdriver?: boolean });
  if (!isMobileDevice(n)) return false;
  const capture = env.capture ?? !!(window as { __capture?: unknown }).__capture;
  return !(n.webdriver || /HeadlessChrome/.test(n.userAgent ?? '') || capture || isToolRun(q, env.pathname ?? location.pathname));
}

/** The address to open on a computer, without this screen's own flag. */
export function shareLink(href: string): string {
  const u = new URL(href);
  if (u.searchParams.has('mobile')) u.searchParams.delete('mobile');
  return u.href;
}

/** Older copy path for in-app browsers and plain http, where the clipboard API is missing. */
function legacyCopy(root: HTMLElement, text: string): boolean {
  const t = document.createElement('textarea');
  t.value = text; t.readOnly = true; t.className = 'mn-scratch';
  root.append(t);
  try {
    t.focus({ preventScroll: true });
    t.select();
    t.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch { return false; } finally { t.remove(); }
}

function render(): HTMLElement {
  const root = document.createElement('main');
  root.className = 'mn';
  root.setAttribute('data-mobile-notice', '');
  root.innerHTML = `<div class="mn-bg"></div>
<div class="mn-page">
  <div class="mn-corner"><span>Singapore</span><span>1.28 N 103.86 E</span></div>
  <div class="mn-main">
    <div class="mn-brand">
      <span class="mn-tag">The harbour city's racing league</span>
      <h1 class="mn-title" aria-label="${GAME_TITLE}"><span>Straits</span><span>Rush</span></h1>
    </div>
    <section class="mn-card">
      <small>Phones and tablets</small>
      <h2>Mobile support is coming</h2>
      <p>For now, ${GAME_TITLE} needs a desktop browser. Copy the link and open it on your computer.</p>
      <button type="button"><span>Copy link</span></button>
      <div class="mn-status" role="status" aria-live="polite"></div>
      <div class="mn-link" hidden></div>
    </section>
  </div>
</div>`;
  const btn = root.querySelector('button')!, label = btn.querySelector('span')!;
  const status = root.querySelector<HTMLElement>('.mn-status')!, field = root.querySelector<HTMLElement>('.mn-link')!;
  const link = (field.textContent = shareLink(location.href));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const show = (ok: boolean) => {
    clearTimeout(timer);
    label.textContent = ok ? 'Link copied' : 'Copy link';
    btn.classList.toggle('done', ok);
    field.hidden = ok;
    status.textContent = ok ? 'Paste it into a desktop browser.' : 'Copying is blocked here. Press and hold the link to copy it.';
    if (ok) { timer = setTimeout(() => { label.textContent = 'Copy link'; btn.classList.remove('done'); status.textContent = ''; }, 5000); return; }
    const r = document.createRange(), sel = getSelection();
    r.selectNodeContents(field); sel?.removeAllRanges(); sel?.addRange(r);
    field.scrollIntoView({ block: 'nearest' });
  };
  const fallback = () => { const ok = legacyCopy(root, link); btn.focus({ preventScroll: true }); show(ok); };
  btn.addEventListener('click', () => {
    const clip = navigator.clipboard;
    if (!clip?.writeText) return fallback();
    try { clip.writeText(link).then(() => show(true), fallback); } catch { fallback(); }
  });
  return root;
}

/** Returns true when the notice took over the page and the engine must not load. */
export function showMobileNotice(): boolean {
  if (!wantsMobileNotice()) return false;
  if (document.querySelector('[data-mobile-notice]')) return true;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  document.body.append(render());
  document.title = GAME_TITLE;
  splash.done(true);
  return true;
}
