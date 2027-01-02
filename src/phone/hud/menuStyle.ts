/** Menu fit for landscape phones. */
import { expand } from './css';

const L = '(orientation:landscape)';

const COMMON = `
&{--z:clamp(1px,min(calc(100vh / 470),calc(100vw / 900)),1.7px);--sl:calc(var(--phone-safe-l,0px) + 14px);--sr:calc(var(--phone-safe-r,0px) + 14px);--st:calc(var(--phone-safe-t,0px) + 8px);--sb:var(--phone-safe-b,0px);--tap:40px}
&:not([data-device='gamepad']) :is(.im-key,.sr-key,.ev-keys,.rs-act-k,.sy-tabkey,.sy-more){display:none!important}
&:not([data-device='gamepad']) .sr-footer{display:none}
& .sr-footer{font-size:12px}
& button,& [data-nav],& [data-ev]{touch-action:manipulation;-webkit-touch-callout:none}
& :is(.im-roster,.ev-strip,.ev-rounds,.sy-list,.sy-tabrow,.sy-index,.sy-sview,.rs-lanes,.rs-rounds,.rs-tracks,.rs-wons,.rs-hero,.ev-info,.sx-lead,.sx-tiles){overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
& .sy-hit{touch-action:pan-y}
/* A raised layer inside one screen must never paint over the screen or dialog above it. */
& .sr-screen,& .sr-hud{isolation:isolate}
& img{-webkit-user-drag:none;-webkit-touch-callout:none}

.ph-back{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:4px;min-width:44px;height:var(--tap);padding:0 14px 0 10px!important;margin-right:6px!important;background:var(--im-chalk)!important;color:var(--im-tar)!important;font:800 14px/1 var(--im-sans)!important;letter-spacing:.06em;text-transform:uppercase;text-shadow:none}
.ph-back i{font:900 26px/.6 var(--im-head);margin-top:-3px}
.ph-back:active{background:var(--im-yel)!important}
`;

const KIT = `
&{--d:min(calc(100vw / 1180),calc(100vh / 640),calc(var(--z) * .68));--m:var(--d)}
.im{font-size:max(13px,20~)}
.im-mast{left:var(--sl);right:var(--sr);top:var(--st);font-size:13px;min-height:24px}
.im-mark{font-size:max(26px,46~)}
.im-kick,.im-cover .im-kick{font-size:max(12px,20~);letter-spacing:.08em;gap:8px}
.im-kick b{font-size:max(18px,28~);padding-right:8px;border-right-width:2px}
.im .im-hl{margin:6px 0 8px}
.im-lede{font-size:max(15px,26~)}
.im-body > .im-lede{max-width:min(52vw,420px)}
.im-copy{font-size:max(13px,20~);max-width:min(48vw,380px);margin-top:4px!important;line-height:1.25}
.im-row{gap:10px;margin-top:10px}
.im-fig b{font-size:max(24px,40~)}
.im-fig small,.im-tab small,.im-cap{font-size:max(11px,17~);letter-spacing:.06em}
.im-cap b{font-size:16px}
.im-figs{gap:6px 18px;margin-top:8px}
.im .im-go{min-height:46px;font-size:max(26px,44~);padding:0 16px 0 18px;gap:10px}
&:not([data-device='mouse']) .im .im-go:hover{transform:none}
.im .im-act{min-height:44px;min-width:56px;justify-content:center;padding:0 14px;font-size:14px;letter-spacing:.05em;background:rgba(20,20,22,.78);box-shadow:inset 0 -2px 0 rgba(244,240,230,.5)}
.im .im-act:active{background:var(--im-chalk);color:var(--im-tar)}
.im .is-focus{outline-width:2px;outline-offset:2px}
&:not([data-device='gamepad']):not([data-device='keyboard']) .im .is-focus:not(.sr-btn){outline-color:transparent}
.im-stamp{left:auto;right:calc(var(--sr) + 20px);top:64px;font-size:34px;padding:6px 14px;transform:rotate(-6deg);box-shadow:4px 4px 0 var(--im-tar)}
.im-index,.im-strip{border-top-width:3px}
.im-index::after,.im-strip::after{display:none}
`;

const HOME = `
/* title */
.im-title .im-cover{left:calc(var(--sl) + 10px)}
.im.im-title .im-mark{font-size:min(30vh,15vw);margin:12px 0 16px}
.im-title .im-press{display:inline-flex;align-items:center;min-height:44px;padding:0 22px;font-size:26px;background:var(--im-yel);color:var(--im-tar);text-shadow:none;transform:skewX(-8deg)}
.im-title > .im-cap{right:var(--sr);bottom:calc(var(--sb) + 14px)}

/* home */
.im-home .im-hello,.im.im-home .im-caphost{display:none}
.im.im-home .im-mast{top:calc(var(--st) - 2px)}
.im-links{gap:4px}
.im .im-link{min-height:var(--tap);padding:0 12px;font-size:14px;background:rgba(20,20,22,.62);color:var(--im-chalk);text-shadow:none}
.im .im-link:hover{background:rgba(20,20,22,.62);color:var(--im-chalk)}
.im .im-link:active,.im .im-link.is-focus{background:var(--im-yel);color:var(--im-tar)}
.im-home .im-side{top:calc(var(--st) + 48px);right:calc(var(--sr) + 4px)}
.im .im-garage{gap:10px;padding-right:14px}
.im-garage .im-face{width:52px;height:52px}
.im-garage small{font-size:11px}
.im-garage b{font-size:22px}
.im-garage em{font-size:12px}
.im.im-home{--band:calc(58px + var(--sb))}
.im.im-home .im-body{left:var(--sl);top:calc(var(--st) + var(--tap) + 4px);bottom:calc(var(--band) + 14px);translate:none;width:min(60vw,440px);display:flex;flex-direction:column;justify-content:flex-end;align-items:flex-start}
.im-home .im-body > *{flex:none;max-width:100%}
.im.im-home .im-body,.im-home .im-mast,.im-driver .im-mast,.im-col,.im-home .im-side{pointer-events:none}
.im-home .im-body button,.im-mast button,.im-col button,.im-side button{pointer-events:auto}
.is-under :is(.im-body,.im-mast,.im-col,.im-side) button{pointer-events:none}
.im.im-home .im-body > .im-lede{display:block}
.im.im-home .im-hl{font-size:min(calc((100vh - var(--sb) - 250px) / 1.8),15.5vh,calc(78vw / var(--len,6)))}
.im.im-home .im-copy{max-width:340px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.im-home .im-row{gap:16px}
.im-home .im-go .im-face{width:46px;height:46px;margin-left:-18px}
.im-home:not([data-zone='main']) .im-go{opacity:1}
.im-legs{margin-top:8px}
.im-legs i{width:32px;height:6px}
.im-home .im-index{height:var(--band);padding:0 var(--sr) var(--sb) var(--sl);gap:2px}
.im-home .im-tab{padding:0 10px;gap:2px}
.im-home .im-tab:not(.is-locked) small{display:none}
.im-home .im-tab small svg{width:12px;height:12px}
.im-home .im-tab span{font-size:clamp(18px,3vw,24px)}
.im-home .im-tab:nth-child(5) span,.im-home .im-index:has(.is-cont) .im-tab span{font-size:clamp(16px,2.6vw,22px)}
.im-home .im-tab i{font-size:11px;overflow:hidden;text-overflow:ellipsis;max-width:100%}
.im-home .im-tab.is-on{transform:translateY(-6px);box-shadow:0 6px 0 var(--c)}
@media (max-height:370px){
.im.im-home{--band:calc(50px + var(--sb))}
.im.im-home .im-body{bottom:calc(var(--band) + 10px)}
.im.im-home .im-body > .im-kick,.im.im-home .im-body > .im-copy{display:none}
.im.im-home .im-hl{font-size:min(calc((100vh - var(--sb) - 200px) / 1.8),15.5vh,calc(78vw / var(--len,6)));margin:4px 0 6px}
.im-home .im-row{margin-top:8px}
.im-home .im-side{top:calc(var(--st) + var(--tap) + 4px)}
}
`;

const DRIVER = `
.im.im-driver{--band:calc(76px + var(--sb));--colw:min(46vw,360px)}
&:not(.high-contrast) .im.im-driver .im-wash{background:linear-gradient(90deg,rgba(10,10,14,.9),rgba(10,10,14,.8) 36%,transparent 54%),linear-gradient(rgba(10,10,14,.6),transparent 18%)}
.im-driver .im-mast{top:calc(var(--st) - 2px)}
.im-steps{gap:4px}
.im-steps .im-crumb{display:none}
.im .im-step{height:var(--tap);padding:0 12px 0 6px;gap:8px;font-size:14px;background:rgba(20,20,22,.62);text-shadow:none}
.im .im-step.is-on{background:var(--im-yel)}
.im-step b{width:26px;height:26px}
.im-step span{max-width:120px;overflow:hidden;text-overflow:ellipsis}
/* One flex column: text, then stats taking what is left, then the buttons. Nothing can overlap. */
.im-col{left:var(--sl);top:calc(var(--st) + var(--tap) + 6px);bottom:calc(var(--band) + 8px);width:var(--colw);display:flex;flex-direction:column;justify-content:flex-start;align-items:flex-start;gap:4px}
.im.im-driver .im-body{display:contents}
.im.im-driver .im-body > *{flex:none;max-width:100%}
.im.im-driver .im-kick{font-size:12px;white-space:nowrap;line-height:1.2}
.im.im-driver .im-hl,.im.im-driver[data-zone='k'] .im-hl{font-size:min(10.5vh,calc(var(--colw) * 1.4 / var(--len,6)));margin:2px 0;white-space:nowrap}
.im.im-driver .im-hl > *{margin-right:.18em}
.im.im-driver .im-body > .im-lede{font-size:14px;max-width:100%;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.25}
.im.im-driver .im-copy,.im.im-driver .im-ground{display:none}
.im.im-driver .im-row{position:relative;order:2;margin:2px 0 0;gap:6px;flex-wrap:nowrap;max-width:none}
.im.im-driver .im-go{font-size:24px;padding:0 12px 0 14px;gap:8px}
.im.im-driver .im-act{font-size:13px;padding:0 10px;min-width:0;min-height:46px}
.im-stats{order:1;flex:1 1 0;min-height:0;width:100%;margin:0;display:grid;grid-template-rows:auto repeat(5,minmax(0,16px));align-content:end;gap:0;padding-right:4px;overflow:hidden;pointer-events:none}
@media (min-height:600px){.im.im-driver .im-copy{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}}
.im-stats-h{padding-bottom:3px;margin-bottom:2px;border-bottom-width:1px}
.im-blurb{font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.im-versus{font-size:11px}
.im-srow{grid-template-columns:92px 1fr 38px 24px;gap:6px;font-size:11px;min-height:0;line-height:1;letter-spacing:.03em}
.im-srow div{height:min(7px,60%)}
.im-srow b{font-size:15px}
@media (max-height:370px){
.im.im-driver{--band:calc(64px + var(--sb))}
.im-col{gap:2px;top:calc(var(--st) + var(--tap) + 2px);bottom:calc(var(--band) + 6px)}
.im.im-driver .im-hl,.im.im-driver[data-zone='k'] .im-hl{font-size:min(9.5vh,calc(var(--colw) * 1.4 / var(--len,6)));margin:0}
.im.im-driver .im-body > .im-lede{font-size:13px}
.im-stats{grid-template-rows:repeat(5,minmax(0,15px))}
.im-stats-h{display:none}
.im-srow b{font-size:13px}
.im.im-driver .im-go,.im.im-driver .im-act{min-height:42px}
.im.im-driver .im-go{font-size:22px}
}
@media (max-height:300px){.im.im-driver .im-body > .im-lede,.im.im-driver .im-kick{display:none}}
.im.im-driver .im-strip{height:var(--band);padding:0 0 var(--sb);align-items:stretch}
.im-roster,.im-roster.is-many{gap:4px;overflow-x:auto;overflow-y:hidden;padding:8px var(--sr) 6px var(--sl);align-items:stretch;scrollbar-width:none;scroll-padding:0 var(--sl)}
.im-roster::-webkit-scrollbar{display:none}
.im.im-driver .im-pick,.im-roster.is-many .im-pick{flex:1 0 64px;max-width:120px;height:auto}
.im.im-driver .im-pick--k{flex-basis:104px;max-width:160px}
.im.im-driver .im-pick.is-on{transform:none;outline-width:3px;outline-offset:-3px;margin:0}
.im.im-driver .im-pick small{font-size:14px;padding:1px 3px}
.im-kept,.im-standin{width:16px;height:16px;padding:2px}
.im.im-driver .im-fallback{left:50%;right:6%;top:16%;height:56%}
`;

const LOADING = `
.im-loading .im-mast{top:calc(var(--st) + 4px)}
.im.im-loading .im-body{left:calc(var(--sl) + 6px);top:calc(var(--st) + 40px);bottom:calc(var(--sb) + 76px);translate:none;width:min(64vw,520px);display:flex;flex-direction:column;justify-content:center;align-items:flex-start}
.im.im-loading .im-hl{font-size:min(17vh,calc(90vw / var(--len,6)));text-shadow:0 3px 0 rgba(20,14,10,.6)}
.im-loading .im-body > .im-lede{max-width:100%}
.im-tags{margin-top:8px!important;font-size:13px}
.im-tags span + span::before{margin:0 8px}
.im-loading .im-figs{row-gap:6px}
.im-cupline{font-size:14px;gap:8px;margin-bottom:6px}
.im-cupline span{width:28px;height:28px}
.im-loading .im-map{right:var(--sr);top:calc(var(--st) + 8px);width:min(26vw,190px);height:min(40vh,150px);padding:8px}
.im-loading .im-loadbar{height:calc(64px + var(--sb));padding:0 var(--sr) var(--sb) var(--sl);gap:16px;border-top-width:5px}
.im-prog{top:-5px;height:5px}
.im-tip{gap:12px;max-width:none;min-width:0}
.im-tip > svg{width:26px;height:26px}
.im-tip small,.im-pct small{font-size:11px;white-space:nowrap}
.im-tip p{font-size:14px;line-height:1.2}
.im-pct b{font-size:34px}
@media (max-height:370px){
.im.im-loading .im-body{top:calc(var(--st) + 34px);bottom:calc(var(--sb) + 62px)}
.im.im-loading .im-hl{font-size:min(14vh,calc(90vw / var(--len,6)));margin:4px 0 6px}
.im-loading .im-body > .im-lede{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}
.im-tags{margin-top:5px!important}
.im-loading .im-figs{margin-top:5px;flex-wrap:nowrap}
.im-loading .im-loadbar{height:calc(54px + var(--sb))}
.im-tip p{font-size:13px}
.im-pct b{font-size:28px}
}
`;

export const MENU_CSS = expand(COMMON, 'html.phone #ui .sr-root', true) + `@media ${L}{${expand(KIT + HOME + DRIVER + LOADING, 'html.phone #ui .sr-root', true)}}`;
