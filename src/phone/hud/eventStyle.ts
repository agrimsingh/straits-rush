/** Event screen and assist prompt on landscape phones. */
import { expand } from './css';

const EVENT = `
.im.ev,.im.im-assist{--d:min(calc(100vw / 1180),calc(100vh / 640),calc(var(--z) * .68));--gut:var(--sl);font-size:13px}
.ev-mast{padding:calc(var(--st) - 2px) var(--sr) 0 var(--sl);gap:12px;font-size:13px}
.im .ev-back{height:var(--tap);padding:0 14px 0 10px;gap:6px;font-size:14px}
.ev-crumb{gap:8px}
.ev-crumb i{width:18px;height:6px}
.ev-crumb span{padding-left:8px}
.ev-main{padding:4px 0 10px var(--sl);gap:12px}
.ev-left{gap:8px;min-height:0;justify-content:flex-end}
.ev-right{width:min(30vw,220px)}
.ev-map{pointer-events:none}
.ev-left{position:relative;z-index:1}
.im.ev{isolation:isolate}
.im.ev .ev-info{max-width:min(70vw,560px);min-height:0;flex:0 1 auto;overflow:hidden;padding:2px 12px 4px 6px;margin:-2px 0 -4px -6px}
.ev .im-kick{font-size:12px}
.im.ev .im-hl,.im.ev.has-saved .im-hl{display:flex;flex-wrap:wrap;gap:0 .22em;margin:4px 0 5px;font-size:min(11vh,calc(120vw / var(--all,14)))}
.im.ev:is([data-mode='timetrial'],[data-mode='knockout'],.has-saved) .im-hl{font-size:min(8.5vh,calc(110vw / var(--all,14)))}
.im.ev .ev-lede{font-size:14px;max-width:100%}
.im.ev:is([data-mode='timetrial'],[data-mode='knockout']) .ev-lede{display:none}
.im.ev .ev-copy,.im-assist .ev-copy{font-size:13px;margin-top:4px;max-width:100%}
.ev-tag{font-size:11px;gap:5px;letter-spacing:.06em}
.im.ev .ev-figs{gap:4px 14px;margin-top:6px;flex-wrap:nowrap}
.im.ev .ev-fig b{font-size:22px}
.im.ev:is([data-mode='timetrial'],[data-mode='knockout']) .ev-fig b{font-size:18px}
.ev-fig small{font-size:11px;gap:4px;margin-top:1px;letter-spacing:.04em}
.ev-fig--water i{width:34px;height:6px;margin-bottom:7px;outline-width:2px}
.im.ev[data-mode='timetrial'] .ev-figs{display:none}
.im.ev .ev-block{margin-top:6px}
.im.ev .ev-pb{gap:14px}
.im.ev .ev-pb b{font-size:18px;margin-top:2px}
.im.ev .ev-pb b.ev-time{font-size:24px}
.im.ev .ev-pb span{font-size:12px;margin-top:3px}
.ev-pb > .ev-copy{margin:0}
.ev-goals{gap:4px;margin-top:6px}
.im.ev .ev-goal{padding:3px 8px;border-top-width:3px;max-width:130px}
.im.ev .ev-goal span{font-size:11px;gap:3px}
.ev-goal em{display:none}
.im.ev .ev-goal b{font-size:18px}
.ev .ev-cuts{gap:4px;margin-top:0}
.im.ev .ev-cuts li,.im.ev .ev-cuts li.is-final{padding:3px 8px 6px;max-width:90px;background-size:100% 3px,auto}
.ev-cuts small{font-size:11px;letter-spacing:.04em}
.im.ev .ev-cuts b{font-size:18px}
.im.ev[data-mode='knockout'] .ev-block .ev-copy{display:none}
.ev-won{font-size:13px}
.ev-won .sr-trophy{width:20px;height:24px}
.im.ev .ev-crests{margin-top:6px;gap:2px 14px}
.ev-crests b{font-size:20px}
.ev-crests small{font-size:11px}

.ev-launch{flex:none}
.im.ev .ev-gos,.im.ev.has-saved .ev-gos{flex-direction:row;gap:8px;align-items:stretch}
.im.ev .ev-go,.im.ev.has-saved .ev-go:not(.ev-go--alt){min-height:48px;font-size:26px;padding:0 14px 0 0;gap:10px}
.im.ev.has-saved .ev-go--alt{min-height:48px;font-size:18px}
.ev-face,.ev-go--alt .ev-face{width:48px;border-right-width:3px}
.ev-go-text{gap:2px;padding:4px 4px 4px 0}
.ev-go-text small{font-size:11px}
.im.ev .ev-go.is-focus{transform:none;outline:none}
.im.ev .ev-left > .ev-saved{padding:4px 10px 4px 8px;gap:8px;border-left-width:5px;max-width:420px}
.im.ev .ev-left > .ev-saved .ev-crest{width:32px;height:32px}
.ev-saved > div{font-size:12px}
.im.ev .ev-left > .ev-saved b{font-size:18px}
.im.ev.has-saved :is(.ev-crests,.ev-won){display:none}

.im.ev .ev-map{max-height:150px;margin:0 var(--sr) auto 0}
.ev-map-h{font-size:11px;padding:2px 6px;gap:8px}

/* road */
.ev-road{border-top-width:3px;padding-bottom:var(--sb)}
.ev-foot{display:none}
.ev-lane{gap:8px;padding:5px var(--sr) 0 var(--sl)}
.ev-lane .ev-pace{padding:0;gap:10px}
.ev-pace-h{display:none}
.ev-seg{gap:4px;flex:0 1 auto;min-width:0}
.im.ev .ev-lane .ev-cls{min-width:64px;height:var(--tap);padding:0 10px 3px;font-size:19px;box-shadow:inset 0 -3px 0 var(--p)}
.im.ev .ev-cls:not(.is-on){background:rgba(255,255,255,.06)}
.im.ev .ev-cls.is-focus{outline:none}
.ev-note{font-size:12px;min-width:0;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.im.ev .ev-lane .ev-setup{height:var(--tap);margin:0 0 0 auto;padding:0 12px;gap:8px;max-width:42%;min-width:0;flex:0 1 auto;border-left-width:4px}
.im.ev .ev-lane .ev-setup.is-focus{outline:none;background:#3A3A3D;color:inherit}
.im.ev .ev-lane .ev-setup.is-focus small{color:var(--soft)}
.im.ev.is-setup .ev-lane .ev-setup{background:var(--im-chalk);color:var(--ink)}
.im.ev.is-setup .ev-setup small{color:var(--ink)}
.ev-setup-h{font-size:15px;gap:6px}
.ev-setup-h b{font-size:19px}
.ev-setup small{font-size:11px;min-width:0}
.im.ev .ev-strip{padding:8px var(--sr) 6px var(--sl);gap:5px;touch-action:pan-x}
.im.ev .ev-pick{flex:1 0 118px;height:58px}
.im.ev .ev-pick.is-on{transform:translateY(-4px);box-shadow:0 4px 0 var(--c)}
.im.ev .ev-pick.is-focus{outline:none}
.ev-name{padding:14px 7px 4px;gap:0}
.ev-pick.is-on .ev-name{padding-top:3px}
.ev-name b{font-size:15px}
.ev-extra{font-size:11px;letter-spacing:.02em}
.ev-no{font-size:12px;padding:1px 5px}
.im.ev .ev-page{display:none!important}
.ev-rail .ev-strip{mask-image:none!important}
.im.ev[data-mode='gp'] .ev-pick{height:44px;flex-basis:200px}
.ev[data-mode='gp'] .ev-shot{width:40px}
.ev[data-mode='gp'] .ev-name{padding:0 8px}
.ev .ev-rounds,.im.ev[data-mode='gp'] .ev-road:has(.ev-rail) .ev-rounds{padding:6px var(--sr) 6px var(--sl);gap:5px}
.im.ev .ev-rounds li,.im.ev[data-mode='gp'] .ev-road:has(.ev-rail) .ev-rounds li{flex-basis:118px;height:62px}
.ev-rn{width:20px;height:20px;font-size:15px}
.ev-rt{padding:12px 7px 4px}
.ev-rt b{font-size:16px}
.ev-rt small{font-size:11px}
.ev-rt small:nth-child(2){display:none}
.ev-rounds li > em{font-size:14px;padding:2px 6px}

/* setup */
.ev-board.is-lone{margin:0 0 0 auto}
.ev-board.is-lone .ev-board-h{display:none}
.im.ev .ev-board.is-lone .ev-opt{height:var(--tap);width:auto;gap:8px;padding:0 2px 0 12px}
.im.ev .ev-board.is-lone .ev-ctl{width:120px}
.ev-lab{font-size:13px;letter-spacing:.03em}
.ev-sub{font-size:11px;margin-top:1px}
.ev-arr{width:40px;font-size:15px;color:inherit;background:rgba(127,127,127,.18)}
.ev-mid{gap:3px}
.ev-val{font-size:19px;gap:4px}
.ev-val .sr-icon{width:14px;height:14px}
.ev-pips{gap:2px;max-width:80px}
.ev-pips i{height:3px}
.im.ev .ev-right > .ev-board{position:fixed;z-index:5;inset:0;margin:0;padding:calc(var(--st)) var(--sr) calc(var(--sb) + 10px) var(--sl);display:grid;grid-template-columns:1fr 1fr;grid-auto-rows:minmax(48px,auto);align-content:start;gap:6px;background:#141416;overflow-y:auto;animation:none}
.im.ev:is([data-mode='race'],[data-mode='timetrial']):not(.is-setup) .ev-right > .ev-board{display:none}
.im.ev .ev-right > .ev-board .ev-board-h{grid-column:1 / -1;padding:0 0 4px}
.ev-board-h .ev-tag{font:900 28px/1 var(--im-head);letter-spacing:0}
.im .ev-done{height:var(--tap);padding:0 24px;font-size:15px;background:var(--im-yel);color:var(--ink)}
.im.ev .ev-right > .ev-board .ev-opt,.im.ev .ev-right > .ev-board .ev-opt.is-focus{height:auto;min-height:52px;margin:0;padding:0 4px 0 14px;clip-path:none;transform:none;border-left:4px solid var(--c)}
.im.ev .ev-right > .ev-board .ev-opt::before{display:none}
.im.ev .ev-right > .ev-board .ev-ctl{width:min(60%,200px)}
.im.ev .ev-right > .ev-board .ev-val{font-size:18px}
.im.ev .ev-right > .ev-board .ev-lab{white-space:normal}

/* assist prompt */
.ea-band{padding:18px 0;border-block-width:3px}
.ea-in{gap:20px;padding:0 var(--sr) 0 var(--sl)}
.ea-head{width:auto;flex:0 0 30%;max-width:260px;min-width:0}
.im.im-assist .im-hl{font-size:min(12vh,calc(52vw / var(--len,8)))}
.im .ea-back{margin-top:12px}
.ea-opts{gap:10px;flex:1 1 0;min-width:0;max-width:480px}
.im .ea-opt{width:auto;flex:1 1 0;min-width:0}
.ea-lane{height:min(20vh,80px)}
.ea-txt{padding:10px 12px;gap:5px;font-size:14px}
.ea-txt b{font-size:24px;gap:6px;white-space:normal}
.ea-pick{min-height:36px;padding:0 12px;font-size:13px;justify-content:center}
.im .ea-opt.is-focus{transform:none;outline:none}
@media (max-height:370px){
.im.ev,.im.im-assist{--tap:36px}
.ev-mast{padding-top:calc(var(--st) - 4px)}
.ev-main{padding-top:2px;padding-bottom:6px}
.ev-left{gap:5px}
.im.ev .im-hl,.im.ev.has-saved .im-hl,.im.ev:is([data-mode='timetrial'],[data-mode='knockout'],.has-saved) .im-hl{font-size:min(9vh,calc(110vw / var(--all,14)));margin:2px 0 3px}
.im.ev .ev-lede,.im.ev .ev-crests small,.im.ev .ev-info > .im-kick{display:none}
.im.ev .ev-info{max-width:none}
.im.ev .ev-figs{margin-top:2px}
.im.ev .ev-fig b{font-size:19px}
.im.ev .ev-fig{flex-direction:row;align-items:baseline;gap:4px}
.im.ev .ev-fig--water{align-items:center}.im.ev .ev-fig--water i{margin:0}
.im.ev .ev-block{margin-top:3px;display:flex;align-items:center;gap:10px}
.im.ev .ev-pb,.im.ev .ev-tag,.im.ev .ev-cuts li{white-space:nowrap}
.im.ev .ev-cuts{flex:1}
.im.ev .ev-goal{padding:2px 6px}
.im.ev .ev-goals{margin-top:0;flex:1}
.im.ev .ev-pb > div:nth-child(n+3){display:none}
.im.ev .ev-pb b.ev-time{font-size:20px}
.im.ev .ev-goal b,.im.ev .ev-cuts b{font-size:16px}
.im.ev .ev-crests{margin-top:2px}
.im.ev .ev-won{font-size:12px}
.im.ev .ev-go,.im.ev.has-saved .ev-go:not(.ev-go--alt),.im.ev.has-saved .ev-go--alt{min-height:42px}
.im.ev .ev-go{font-size:23px}
.ev-face{width:42px}
.im.ev.has-saved .ev-info,.im.ev .ev-left > .ev-saved .ev-tag{display:none}
.ev-lane{padding-top:4px}
.im.ev .ev-strip{padding-top:6px;padding-bottom:4px}
.im.ev .ev-pick{height:48px}
.im.ev .ev-rounds li,.im.ev[data-mode='gp'] .ev-road:has(.ev-rail) .ev-rounds li{height:50px}
.im.ev .ev-right > .ev-board{grid-auto-rows:minmax(44px,auto);gap:4px}
.im.ev .ev-right > .ev-board .ev-opt,.im.ev .ev-right > .ev-board .ev-opt.is-focus{min-height:44px}
.ea-band{padding-block:10px}
.ea-lane{height:min(16vh,56px)}
.ea-txt{padding:8px 10px;font-size:13px}
.ea-txt b{font-size:21px}
.ea-pick{min-height:30px}
}
@media (max-width:800px){.im.ev .ev-lane .ev-setup small{display:none}.im.ev .ev-lane .ev-setup{flex:none;padding:0 10px}.im.ev .ev-seg{flex:1 1 0}.im.ev .ev-lane .ev-cls{flex:1 1 auto}.im.ev.has-saved .ev-go{font-size:20px;padding-right:8px;gap:6px}.im.ev.has-saved .ev-go--alt{font-size:16px}.im.ev.has-saved .ev-face{width:32px}.im.ev.has-saved .ev-go .im-arr{display:none}.ev-note{display:none}.im.ev .ev-lane .ev-cls{min-width:0;padding:0 4px 3px;font-size:18px}.im.ev .ev-board.is-lone .ev-lab{white-space:normal;font-size:12px}.im.ev .ev-board.is-lone .ev-ctl{width:108px}.im.ev .ev-board.is-lone .ev-arr{width:32px}.im.ev.has-saved .ev-go-text small{display:none}}
@media (max-width:760px){.ev-note{display:none}.im.ev .ev-lane .ev-cls{min-width:0;padding:0 9px 3px}.im.ev .ev-lane .ev-setup{flex:1 1 0;max-width:none}.im.ev:not([data-mode='gp']) .ev-pick,.im.ev .ev-rounds li{flex:0 0 142px}.ev-name b,.ev-rt b{font-size:16px}.im.ev .ev-board.is-lone .ev-lab{white-space:normal;font-size:12px}}
`;

export const EVENT_CSS = `@media (orientation:landscape){${expand(EVENT, 'html.phone #ui .sr-root', true)}}`;
