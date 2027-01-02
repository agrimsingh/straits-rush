/** Page behaviour and the rotate prompt. */
import { expand } from './css';

const PAGE = `
html.phone,html.phone body{position:fixed;inset:0;width:100%;height:100%;overflow:hidden;overscroll-behavior:none;touch-action:manipulation;-webkit-text-size-adjust:100%;text-size-adjust:100%;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
html.phone #app{touch-action:none}
html.phone.ph-held #ui{visibility:hidden}
html.phone body > pre{top:auto!important;right:auto!important;left:50%!important;bottom:calc(var(--phone-safe-b,0px) + 4px)!important;translate:-50% 0;padding:3px 6px!important;font-size:9px!important;opacity:.8}
`;

const ROTATE = `
&{position:fixed;inset:0;z-index:2147482000;display:none;flex-direction:column;justify-content:center;align-items:flex-start;overflow:hidden;box-sizing:border-box;
padding:calc(env(safe-area-inset-top,0px) + 32px) 32px calc(env(safe-area-inset-bottom,0px) + 96px);background:#1c1c1e;color:#f4f0e6;font:800 15px/1.25 'Barlow Semi Condensed','Arial Narrow',sans-serif;text-transform:uppercase;letter-spacing:.08em;touch-action:none}
&.on{display:flex}
&::before{content:'';position:absolute;left:-20%;right:-20%;top:8%;height:34%;transform:skewY(-12deg);background:linear-gradient(#e8432a 0 5%,transparent 5% 9%,#26262a 9%)}
&::after{content:'';position:absolute;left:0;right:0;bottom:0;height:calc(64px + env(safe-area-inset-bottom,0px));background:repeating-linear-gradient(90deg,rgba(244,240,230,.35) 0 48px,transparent 48px 88px) 0 30px/100% 4px no-repeat,#262628;border-top:4px solid #f4f0e6}
& > *{position:relative;z-index:1}
.ph-rot-art{width:150px;height:150px;margin:0 0 36px 4px}
.ph-rot-art svg{width:100%;height:100%;overflow:visible}
.ph-rot-body{transform-origin:75px 75px;animation:ph-turn 2.6s cubic-bezier(.7,0,.2,1) infinite}
.ph-rot-kick{color:#f2b705;margin:0 0 10px}
h1{margin:0 0 16px;font:900 min(22vw,104px)/.84 'Big Shoulders',Impact,sans-serif;letter-spacing:0;transform:skewX(-8deg);transform-origin:left bottom;text-shadow:0 5px 0 rgba(0,0,0,.55)}
h1 span{display:block}
h1 span + span{color:#e8432a;margin-left:.3em}
.ph-rot-copy{margin:0;max-width:26ch;font-weight:600;font-size:18px;letter-spacing:0;text-transform:none;color:#e2ddd2}
.ph-rot-hint{margin:14px 0 0;max-width:30ch;padding-left:10px;border-left:4px solid #f2b705;font-weight:600;font-size:15px;letter-spacing:0;text-transform:none;color:#c8c3b8}
.ph-rot-acts{display:flex;gap:10px;margin-top:28px}
button{min-height:48px;padding:0 22px;border:0;font:900 26px/1 'Big Shoulders',Impact,sans-serif;text-transform:uppercase;background:#f2b705;color:#1c1c1e;transform:skewX(-8deg)}
button.alt{background:#3a3a3d;color:#f4f0e6}
button[hidden]{display:none}
@keyframes ph-turn{0%,18%{transform:rotate(0)}45%,82%{transform:rotate(-90deg)}100%{transform:rotate(0)}}
@media (prefers-reduced-motion:reduce){.ph-rot-body{animation:none;transform:rotate(-90deg)}}
`;

export const PAGE_CSS = PAGE + expand(ROTATE, 'html.phone .ph-rot');

export const ROTATE_ART = `<svg viewBox="0 0 150 150" aria-hidden="true">
<path d="M128 30A62 62 0 0 0 84 8" fill="none" stroke="#f2b705" stroke-width="7"/><path d="M88 -4v24L68 8z" fill="#f2b705"/>
<g class="ph-rot-body"><rect x="46" y="22" width="58" height="106" rx="7" fill="#141416" stroke="#f4f0e6" stroke-width="6"/>
<path d="M70 34h10l14 82H56z" fill="#3a3a3d"/><path d="M75 40v70" stroke="#f2b705" stroke-width="4" stroke-dasharray="10 9"/>
<path d="M66 92h18l4 16H62z" fill="#e8432a"/></g></svg>`;
