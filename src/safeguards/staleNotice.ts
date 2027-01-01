export const STALE_TEXT = 'Straits Rush was updated. Reloading…';

/** Covers the game, above the load error screen, while the page reloads. Returns a function that removes it. */
export function showStaleNotice(doc: Document = document): () => void {
  const el = (tag: string, css: string, text = '') => { const e = doc.createElement(tag); e.style.cssText = css; e.textContent = text; return e; };
  const root = el('div', "position:fixed;inset:0;z-index:2147483640;overflow:hidden;display:flex;align-items:center;padding:0 6vw;background:#1c1c1e;color:#f4f0e6;font:800 clamp(14px,1.4vw,22px)/1.2 'Barlow Semi Condensed','Arial Narrow',sans-serif;letter-spacing:.1em;text-transform:uppercase;pointer-events:auto");
  root.setAttribute('data-stale-build', '');
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'assertive');
  const slab = el('div', 'position:absolute;top:-10%;bottom:-10%;right:-12%;width:44%;transform:skewX(-14deg);background:linear-gradient(90deg,transparent 0 18%,#e8432a 18% 21%,transparent 21% 24%,#26262a 24%)');
  const body = el('div', 'position:relative;max-width:min(56vw,900px)');
  const kicker = el('div', 'color:#f2b705;margin-bottom:.6em', 'Pit stop');
  const title = el('div', "font:900 clamp(36px,5.6vw,100px)/.95 'Big Shoulders',Impact,sans-serif;letter-spacing:0;transform:skewX(-8deg);text-shadow:0 .04em 0 rgba(0,0,0,.55)", STALE_TEXT);
  const track = el('div', 'position:absolute;left:0;right:0;bottom:0;height:10px;background:#444');
  const fill = el('div', 'height:100%;background:#f2b705;transform-origin:left;transform:scaleX(.1)');
  body.append(kicker, title);
  track.append(fill);
  root.append(slab, body, track);
  fill.animate?.([{ transform: 'scaleX(.1)' }, { transform: 'scaleX(1)' }], { duration: 1500, easing: 'ease-out', fill: 'forwards' });
  const keys = (e: KeyboardEvent) => e.stopImmediatePropagation();
  doc.defaultView?.addEventListener('keydown', keys, true);
  doc.exitPointerLock?.();
  doc.body.append(root);
  return () => { doc.defaultView?.removeEventListener('keydown', keys, true); root.remove(); };
}
