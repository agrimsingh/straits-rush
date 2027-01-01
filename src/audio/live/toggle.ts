/** Small on-screen mute toggle in the game palette. */
export interface Toggle { set(muted: boolean, key: string | null): void; remove(): void }

const svg = (inner: string) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor"/>${inner}</svg>`;
const ON = svg('<path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>');
const OFF = svg('<path stroke="#FF6A4D" d="M17 9l5 6M22 9l-5 6"/>');

export function mountToggle(host: HTMLElement, onClick: () => void): Toggle {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.audioToggle = '';
  b.tabIndex = -1;
  b.style.cssText = `position:${host === document.body ? 'fixed' : 'absolute'};right:14px;bottom:14px;width:34px;height:34px;padding:0;display:grid;place-items:center;` +
    'border:1px solid rgba(159,179,181,.35);border-radius:8px;background:rgba(12,27,33,.72);color:#F3EDE1;opacity:.75;cursor:pointer;pointer-events:auto;z-index:50;transition:opacity .15s,border-color .15s;-webkit-tap-highlight-color:transparent';
  b.onpointerenter = () => { b.style.opacity = '1'; b.style.borderColor = '#FFB21E'; };
  b.onpointerleave = () => { b.style.opacity = '.75'; b.style.borderColor = 'rgba(159,179,181,.35)'; };
  // Keep focus on the game so Space/Enter never re-press the button.
  b.onmousedown = (e) => e.preventDefault();
  b.onpointerdown = (e) => e.stopPropagation();
  b.onclick = (e) => { e.stopPropagation(); onClick(); b.blur(); };
  host.appendChild(b);
  return {
    set(muted, key) {
      b.innerHTML = muted ? OFF : ON;
      const label = (muted ? 'Unmute' : 'Mute') + (key ? ` (${key.replace(/^Key|^Digit/, '')})` : '');
      b.title = label;
      b.setAttribute('aria-label', label);
      b.setAttribute('aria-pressed', String(muted));
    },
    remove: () => b.remove(),
  };
}
