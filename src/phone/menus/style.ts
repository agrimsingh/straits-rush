/**
 * Cheaper paint for the menus on phones: the stage grade is baked into the pictures, and plain
 * shadows and gradients stand in for filters, masks and blend modes. Layout is left alone.
 */
export const MENU_CSS = `
.phone .pm-still { width: 100%; height: 100%; display: block; object-fit: cover; }

.phone .sr-root .im-stage { background: radial-gradient(ellipse at 70% 30%, #3a312a, #141416 70%); background-blend-mode: normal; contain: strict; }
.phone .sr-root .im-stage[data-for='loading'] { background: #1c1c1e; }
.phone .sr-root .im-stage::before, .phone .sr-root .im-stage::after, .phone .sr-root .im-stage .im-grade, .phone .sr-root .im-stage .im-wipe { display: none; }
.phone .sr-root .im-stage .im-frame .im-drift { filter: none; animation: none; transform: scale(1.03); }
.phone .sr-root .im-stage[data-for='loading'] .im-frame .im-drift, .phone .sr-root .im-stage .im-frame[data-look='garage'] .im-drift { transform: none; }
.phone .sr-root .im-stage[data-for='results'] .im-frame::after { content: ''; position: absolute; inset: 0; background: rgba(14, 10, 8, .22); }
.phone .sr-root .im-stage .im-frame .im-drift, .phone .sr-root .im-stage .im-frame .im-drift > img { -webkit-mask-image: none; mask-image: none; }
@media (min-aspect-ratio: 2/1) {
  .phone .sr-root .im-stage:is([data-for='home'], [data-for='loading']) .im-frame .im-drift::after,
  .phone .sr-root .im-stage .im-frame[data-look='garage'] .im-drift::after { content: ''; position: absolute; inset: 0 auto 0 -1px; width: 22%; background: linear-gradient(90deg, #141416, transparent); pointer-events: none; }
  .phone .sr-root .im-stage:not([data-for='home'], [data-for='loading']) .im-frame.is-road .im-drift::after { content: ''; position: absolute; inset: 0 -1px; background: linear-gradient(90deg, #141416, transparent 20%, transparent 82%, #141416); pointer-events: none; }
}
@media (max-aspect-ratio: 1/1) {
  .phone .sr-root .im-stage .im-frame .im-drift { transform: none; }
  .phone .sr-root .im-stage .im-frame .im-drift::after { content: ''; position: absolute; inset: -1px 0; background: linear-gradient(#141416, transparent 18%, transparent 80%, #141416); pointer-events: none; }
}

.phone .sr-root .im { animation: none; }
.phone .sr-root .im .im-hl { filter: none; text-shadow: 0 calc(var(--d) * 6) 0 rgba(20, 14, 10, .6), 0 0 calc(var(--d) * 18) rgba(20, 10, 0, .35); }
.phone .sr-root .im .im-hl > *, .phone .sr-root .im-go::before, .phone .sr-root .im-title .im-mark > *, .phone .sr-root .rs-place-n { -webkit-mask: none; mask: none; }
.phone .sr-root .im-title .im-mark { filter: none; text-shadow: 0 calc(var(--d) * 10) 0 rgba(20, 14, 10, .6); }
.phone .sr-root .im .im-in > .im-hl > *, .phone .sr-root .im-title .im-mark > * { animation-name: pm-slam; }
.phone .sr-root .im .im-in:is([data-move='left'], [data-move='right']) > .im-hl > * { animation-name: im-slide; }
.phone .sr-root .im .im-in[data-move='swap'] > .im-hl > * { animation-name: im-pop; }
.phone .sr-root .im .im-in[data-move='fade'] > .im-hl > * { animation: none; }
.phone .sr-root .im .im-mast, .phone .sr-root .im .im-in > *, .phone .sr-root .im .im-in > .im-hl > *, .phone .sr-root .im .im-index, .phone .sr-root .im .im-strip, .phone .sr-root .im .im-side, .phone .sr-root .im .im-hello { animation-fill-mode: backwards; }
.phone .sr-root .im .im-arr, .phone .sr-root .im .im-press { animation-iteration-count: 4; }
.phone .sr-root .im .ev-m-run { animation-iteration-count: 1; }
.phone .sr-root .im .im-route, .phone .sr-root .im .ev-shot .ev-crest, .phone .sr-root .im .rs-bigcup, .phone .sr-root .sx-side .sy-course { filter: none; }
.phone .sr-root .im .rs-place { filter: none; text-shadow: 0 calc(var(--d) * 8) 0 rgba(14, 10, 8, .65); }
.phone .sr-root .im .im-tint { mix-blend-mode: normal; opacity: .35; }
.phone .sr-root .im .ev-pick .ev-thumb img { filter: none; transition: none; }
.phone .sr-root .im .ev-pick:not(.is-on) .ev-thumb.has-photo { position: relative; }
.phone .sr-root .im .ev-pick:not(.is-on) .ev-thumb.has-photo::after { content: ''; position: absolute; inset: 0; background: rgba(40, 40, 44, .38); }
.phone .sr-root .im.im-assist .im-wash { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(10, 8, 8, .82); }
.phone .sr-root .im.rs-out.is-live .rs-back { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(30, 30, 34, .55); }

.phone .sr-root .sx .sx-grade { backdrop-filter: none; -webkit-backdrop-filter: none; }
.phone .sr-root .sx-settings .sx-grade { background-color: rgba(20, 12, 6, .3); }
.phone .sr-root .sx .sx-blur { display: none; }
.phone .sr-root .sx .sx-back img { filter: none; }
.phone .sr-root .sx-credits .sx-back img { opacity: .7; }
.phone .sr-root .sx-confirm { backdrop-filter: none; -webkit-backdrop-filter: none; background: rgba(12, 8, 5, .82); }
@keyframes pm-slam { from { opacity: 0; transform: scale(1.5) translateX(calc(var(--d) * -40)); } 60% { opacity: 1; } }
`;

export function installMenuStyle(doc: Document = document) {
  if (doc.getElementById('phone-menus')) return;
  const s = doc.createElement('style');
  s.id = 'phone-menus';
  s.textContent = MENU_CSS;
  doc.head.appendChild(s);
}
