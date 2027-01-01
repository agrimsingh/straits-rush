/** Pause, settings, confirm and credits on landscape phones. */
import { expand } from './css';

const SYS = `
& .sx{--u:calc(var(--z) * .62);--g:var(--sl);--band:calc(50px + var(--sb));font-size:14px}
.sx .sy-eyebrow,.sx-lead header .sy-eyebrow,.sx-lead .sy-status-head .sy-eyebrow{font-size:12px;letter-spacing:.07em}
.sx-n{display:none}
.sx-road{height:var(--band);padding:0 var(--sr) var(--sb) var(--sl);border-top-width:3px}
.sx-road::after{display:none}
.sx .sy-note{font-size:12px}
.sx .sy-switch{gap:8px}
.sx .sy-switch-word{font-size:18px}
.sx .sy-row .sy-track,.sx .sy-row:not(.is-on):not(.is-focus) .sy-track{width:40px;height:20px;flex:none}
.sx .sy-row .sy-track i,.sx .sy-row:not(.is-on):not(.is-focus) .sy-track i{top:3px;left:3px;width:15px;height:14px}
.sx .sy-row.is-on .sy-track i{transform:translateX(19px)}
.sx .sy-arrow,.sx .sy-quick .sy-arrow{width:40px;height:40px;opacity:1;background:rgba(127,127,127,.2)}
.sx .sy-step-val{font-size:19px}
.sx .sy-rail{height:10px}
.sx .sy-knob{width:8px;height:24px;margin:-12px 0 0 -4px}
.sx .sy-val{font-size:20px;width:2.6em}
.sx .sy-btn.sr-btn{min-height:44px;font-size:14px;padding:6px 14px;gap:10px}

/* pause: state on the left, actions on the right */
& .sx-pause{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);grid-template-rows:auto minmax(0,1fr);gap:10px 16px;padding:calc(var(--st) + 4px) var(--sr) calc(var(--sb) + 10px) var(--sl);overflow:hidden;align-content:stretch}
.sx-pause .im-skid,.sx-pause .sx-side{display:none}
.sx-pause .sx-shade{background:rgba(18,12,8,.8)}
.sx-field{display:contents}
.sx-lead{grid-area:1 / 1 / 3 / 2;width:auto;gap:8px;justify-content:center;min-height:0;overflow:hidden auto;padding:0 6px 0 4px;margin-left:-4px;scrollbar-width:none}
.sx-lead > *{flex:none}
.sx-lead::before{display:none}
.sx-lead header h1{font-size:20px;padding:3px 10px}
.sx-lead header .sy-eyebrow{padding:0 10px}
.sx-lead .sy-status-head h2,.sx-lead:has(.sx-hero) .sy-status-head h2{font-size:clamp(26px,8vh,36px)}
.sx-lead .sy-where{font-size:12px;padding:3px 8px}
.sx-hero{margin:4px 0}
.sx-hero > small{display:none}
.sx-hero .sy-place{font-size:clamp(64px,22vh,100px)}
.sx-hero .sr-mono{font-size:clamp(48px,15vh,68px)}
.sx-lead .sy-stats{gap:6px}
.sx-lead .sy-stats .sy-stat{padding:6px 10px;gap:2px}
.sx-lead .sy-stats .sy-stat b,.sx-lead .sy-stats .sr-mono{font-size:24px}
.sx .sy-stat small{font-size:11px}
.sx-lead .sy-rounds{width:100%;font-size:12px;padding:6px 8px}
.sx-pause .sx-road{grid-area:1 / 2;position:static;height:auto;padding:0;background:none;border:0;order:0}
.sx .sx-road .sy-acts{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.sx-pause .sy-act.sr-btn,.sx-pause.is-dense .sy-act.sr-btn{flex-direction:row;align-items:center;justify-content:flex-start;gap:10px;min-height:46px;padding:0 14px;font-size:22px;background:rgba(40,40,44,.95);color:var(--im-chalk);box-shadow:inset 4px 0 0 rgba(244,240,230,.35);white-space:normal;line-height:1}
.sx-pause .sy-act .sr-btn-icon{display:inline-flex;font-size:16px}
.sx-pause .sy-act[data-nav='resume'].sr-btn{grid-column:1 / -1;min-height:54px;font-size:30px;background:var(--c);color:var(--on);box-shadow:none}
.sx-pause .sy-act.sr-btn--danger{color:#FF8A73;box-shadow:inset 4px 0 0 var(--sr-coral)}
.sx-pause .sy-act.sr-btn--danger:nth-child(even){grid-column:1 / -1}
.sx-pause .sy-act.sr-btn.is-focus:not([data-nav='resume']){transform:none;background:#4a4a50;color:var(--im-chalk);box-shadow:inset 4px 0 0 var(--im-yel)}
.sx-pause .sy-act.sr-btn.is-focus{transform:none}
.sx-pause .sy-act[data-nav='resume'].sr-btn.is-focus{box-shadow:none}
&[data-device='gamepad'] .sx-pause .sy-act.sr-btn.is-focus{outline:3px solid #fff;outline-offset:-3px}
.sx-pause .sy-act.sr-btn:active{filter:brightness(1.25)}
.sx .sy-quick{grid-area:2 / 2;display:flex;flex-direction:column;align-items:stretch;gap:4px;min-height:0;order:0}
.sx .sy-quick > .sy-eyebrow{align-self:flex-start;padding:0;background:none}
.sx .sy-quick-about,.sx .sy-quick:has([data-about].is-focus) .sy-quick-about{display:none}
.sx-tiles{display:grid;grid-template-columns:1fr 1fr;gap:4px;overflow-y:auto;min-height:0;align-content:start}
.sx .sy-quick .sy-row{max-width:none;min-height:44px;padding:4px 8px;gap:6px;font-size:12px;line-height:1.1;box-shadow:inset 0 -3px 0 rgba(244,240,230,.3)}
.sx .sy-quick .sy-row.is-on{box-shadow:inset 0 -3px 0 var(--c)}
.sx .sy-quick .sy-row.is-focus{transform:none;background:var(--tag);color:var(--im-chalk);--on:#1C1C1E}
.sx .sy-quick .sy-row.is-focus .sy-track{background:#55524D}
.sx .sy-quick .sy-row.is-on.is-focus .sy-track{background:var(--c)}
.sx .sy-quick .sy-row.is-on.is-focus .sy-track i{background:#1C1C1E}
.sx .sy-quick :is(.sy-row-icon,.sy-switch-word){display:none}
.sx .sy-quick .sy-row-label{flex:1;min-width:0}
.sx .sy-quick .sy-step{grid-column:1 / -1}
.sx .sy-quick .sy-stepper{grid-template-columns:40px 90px 40px}
.sx .sy-quick-note{font-size:12px;padding:2px 0;background:none}

/* settings */
& .sx-settings,& .sx-credits{padding:calc(var(--st) - 2px) var(--sr) calc(var(--band) + 8px) var(--sl)}
& .sx-credits{padding-bottom:calc(var(--sb) + 8px)}
.sx-credits .sx-road{display:none}
.sx .sy-head{gap:12px;margin-bottom:8px;flex-wrap:nowrap;min-height:var(--tap)}
.sx .sy-head .sy-backbtn{display:grid;place-items:center;width:44px;height:var(--tap);min-height:var(--tap);font-size:18px;flex:none}
.sx .sy-head h1{font-size:32px}
.sx .sy-titles .sy-eyebrow{display:none}
.sx .sx-road .sy-tabrow{gap:2px}
.sx .sx-road .sy-tab{align-items:center;justify-content:center;padding:0 8px;font-size:22px;min-width:0}
.sx .sx-road .sy-tab.is-on{transform:none;box-shadow:none}
.sx .sx-road .sy-tab.is-focus{outline:none}
.sx .sy-split{display:grid;grid-template-columns:minmax(0,1.9fr) minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:16px}
.sx .sy-sbox > .sy-list{gap:4px;padding:0 10px 8px 0}
.sx .sy-section{padding:6px 0 2px}
.sx .sy-section:first-child{padding-top:0}
.sx .sy-list .sy-row{min-height:46px;padding:3px 12px;gap:10px;font-size:14px;flex-wrap:nowrap;flex:none}
.sx .sy-list .sy-row::before{display:none}
.sx .sy-list .sy-row.is-focus{translate:none}
.sx .sy-slider .sy-row-label{flex:1 1 0;min-width:0}
.sx .sy-slider .sy-slide{width:62%;gap:4px;flex:none}
.sx .sy-hit{touch-action:pan-y;flex:1;width:auto;min-width:60px;height:40px;padding:0 6px}
.sx .sy-stepper{grid-template-columns:40px 6.5em 40px}
.sx .sy-info{order:0;align-self:start;padding:4px 0;gap:8px;min-height:0;max-height:100%;overflow:hidden}
.sx .sy-info h2{display:block;font-size:34px}
.sx .sy-info p,.sx .sy-info p.sy-filler{display:block;font-size:14px}
.sx .sy-info p:empty{display:none}
.sx .sy-info .sy-facts{display:block}
.sx .sy-facts > div{font-size:12px;padding:4px 0}
.sx .sy-facts dd{font-size:17px}
.sx .sy-info :is(.sy-hudprev,.sy-mixer,.sy-fig){display:none}
.sx .sy-card{font-size:13px;padding:8px 12px;gap:10px;flex:none}
.sx .sy-foot{flex:none;margin-top:6px}
.ph-how{flex:none;margin-left:auto;padding:4px 8px;font-size:12px;font-weight:800;letter-spacing:.04em;background:rgba(244,240,230,.14);white-space:nowrap}
.is-focus > .ph-how{background:rgba(0,0,0,.18)}

/* confirm */
.sx-confirm .sy-dialog{flex-direction:row;align-items:center;gap:24px;padding:24px calc(5vw + var(--sr)) 24px calc(5vw + var(--sl));border-block-width:3px}
.sx-ask{flex:0 1 380px;gap:8px}
.sx-confirm .sy-dialog-icon{display:none}
.sx-confirm .sy-dialog h2{font-size:clamp(32px,11vh,46px)}
.sx-confirm .sy-dialog p{font-size:15px}
.sx-confirm .sy-actions{flex-direction:column-reverse;gap:8px}
.sx-confirm .sy-actions .sy-btn.sr-btn{min-width:170px;min-height:48px;font-size:26px}
.sx-confirm .sy-actions .sy-btn.sr-btn.is-focus{transform:none}

/* credits */
.sx .sy-credits-body{grid-template-columns:170px minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:10px}
.sx .sy-index{flex-direction:column;gap:2px;overflow-y:auto;padding:0}
.sx .sy-index .sy-idx{min-height:40px;font-size:17px;padding:4px 10px;white-space:normal;text-align:left}
.sx .sy-index .sy-idx.is-on{translate:none}
.sx .sy-rollbox{border-top-width:3px}
.sx .sy-doc{font-size:14px;padding:16px 18px}
.sx .sy-roll-logo .im-mark{font-size:56px}
& .sx .sy-group-title{font-size:30px}
& .sx .sy-piece h3{font-size:22px}
.sx .sy-piece th{font-size:12px}
.sx-credits .sy-auto{min-height:var(--tap);font-size:13px;padding:0 14px;margin-left:auto}

@media (max-height:370px){
& .sx{--band:calc(44px + var(--sb));--tap:36px}
& .sx-pause{gap:6px 12px;padding-top:var(--st);padding-bottom:calc(var(--sb) + 6px)}
.sx-lead{gap:5px;justify-content:safe center}
.sx-lead header h1{font-size:17px}
.sx-lead .sy-status-head h2,.sx-lead:has(.sx-hero) .sy-status-head h2{font-size:24px}
.sx-hero{margin:0}
.sx-hero .sy-place{font-size:min(19vh,64px)}
.sx-hero .sr-mono{font-size:min(13vh,44px)}
.sx-lead .sy-stats .sy-stat{padding:4px 8px}
.sx-lead .sy-stats .sy-stat b,.sx-lead .sy-stats .sr-mono{font-size:20px}
.sx .sx-road .sy-acts{gap:4px}
.sx-pause .sy-act.sr-btn,.sx-pause.is-dense .sy-act.sr-btn{min-height:40px;font-size:20px}
.sx-pause .sy-act[data-nav='resume'].sr-btn{min-height:46px;font-size:26px}
.sx .sy-quick > .sy-eyebrow,.sx .sy-quick-note{display:none}
.sx .sy-quick .sy-row{min-height:40px}
& .sx-settings{padding-top:calc(var(--st) - 4px);padding-bottom:calc(var(--band) + 4px)}
.sx .sy-head{margin-bottom:4px}
.sx .sy-head h1{font-size:28px}
.sx .sy-info h2{font-size:28px}
.sx-confirm .sy-dialog{padding-block:16px}
}
`;

export const SYSTEM_CSS = `@media (orientation:landscape){${expand(SYS, 'html.phone #ui .sr-root', true)}}`;
