/** Results, standings, podium, records and knocked-out screens on landscape phones. */
import { expand } from './css';

const RS = `
.im.im-rs{--d:min(calc(100vw / 1180),calc(100vh / 640),calc(var(--z) * .68));--road:calc(54px + var(--sb));--edge:var(--sl);font-size:13px}
.im-rs .im-mast{padding:var(--st) var(--sr) 0 var(--sl);min-height:0;gap:10px;font-size:12px;white-space:nowrap}
.im-rs .im-mast > div:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis}
.im-rs .im-crumb{gap:8px}
.rs-mast-r{gap:8px;flex:none}
.rs-class{font-size:11px;padding:3px 8px;gap:6px}
.rs-pips{gap:2px}.rs-pips i{width:4px;height:10px}
.rs-tag{font-size:11px;padding:2px 6px}
.rs-cupmark{width:20px;height:20px}
.im-rs .rs-body,.im-rs.rs-records .rs-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,54%);gap:8px;padding:6px 0 0 var(--sl);overflow:visible}
.im-rs.rs-empty .rs-body,.im-rs.rs-out .rs-body{grid-template-columns:1fr;padding:6px var(--sr) 12px var(--sl);align-items:center;justify-content:stretch}
.im-rs .rs-hero{min-height:0;padding:4px 4px 8px 2px;overflow:hidden auto;scrollbar-width:none;flex:initial}
.im-rs .rs-hero > *{flex-shrink:0}
.im-rs .im-kick{font-size:12px}
.im-rs .im-kick b{font-size:18px}
.im-rs .rs-hero .im-hl{font-size:min(12vh,calc(70vw / var(--len,6)));margin:6px 0}
.im-rs .im-copy{font-size:13px;max-width:100%}
.im-rs .im-figs{gap:4px 14px;margin-top:6px}
.im-rs .im-fig b{font-size:24px}
.im-rs .im-fig small{font-size:11px;margin-top:1px}
.im-rs .rs-lead{gap:12px;flex-wrap:nowrap;align-items:flex-end}
.im-rs .rs-place,.im-rs .rs-place.is-wide{font-size:clamp(72px,24vh,110px);padding-left:6px}
.im-rs .rs-place.is-wide{font-size:clamp(60px,19vh,90px)}
.rs-place-s small{font-size:12px;margin-top:4px}
.im-rs .rs-lead-t{flex:1 1 0;padding-bottom:0}
.im-rs .rs-verdict{font-size:clamp(20px,6.4vh,28px)}
.im-rs.rs-results .rs-lead{flex-wrap:wrap;row-gap:8px}
.im-rs.rs-results .rs-lead-t{flex-basis:150px}
.im-rs .rs-spot{flex:1 1 0;min-height:0;height:auto;margin:0}
.im-rs.rs-trial .rs-spot{display:none}
.rs-stamp{font-size:18px;padding:3px 10px;box-shadow:3px 3px 0 rgba(0,0,0,.5)}
.im-rs.rs-trial .rs-hero .im-hl{display:flex;flex-wrap:wrap;column-gap:.25em;font-size:clamp(28px,9vh,40px)}
.rs-bigtime{font-size:clamp(40px,13vh,56px);text-shadow:0 3px 0 rgba(0,0,0,.6)}
.rs-vs,.rs-tier{font-size:13px;margin-top:4px!important;gap:6px;flex-wrap:wrap}
.rs-vs .rs-delta{font-size:15px}
.rs-tier b{font-size:20px}
.rs-targets{gap:4px;margin-top:8px;width:100%}
.im-rs .rs-target{flex:1;min-width:0;padding:5px 7px 4px;box-shadow:inset 0 3px 0 var(--t)}
.rs-target small{font-size:11px;gap:4px;letter-spacing:.04em}
.rs-target b{font-size:18px}
.rs-board > .rs-targets{padding:8px 4px 2px}
.rs-award{margin-top:8px;padding:5px 12px 5px 8px;gap:8px;border-left-width:5px;box-shadow:3px 3px 0 rgba(0,0,0,.45)}
.rs-cup{width:30px;height:36px}
.rs-award-t{gap:8px}.rs-award-t b{font-size:20px}
.rs-award small{font-size:12px;margin-top:2px}

.im-rs .rs-board{padding:8px var(--sr) 4px 22px;margin:0;max-height:none;align-self:stretch}
.im-rs .rs-board::before{clip-path:polygon(14px 0,100% 0,100% 100%,0 100%);border-top-width:3px}
.im-rs .rs-board::after{display:block;width:17px;clip-path:polygon(14px 0,17px 0,3px 100%,0 100%)}
.rs-bh{padding:0 6px 4px;gap:8px}
.im-rs .rs-bh h2{font-size:22px}
.rs-bh small{font-size:11px}
.rs-minimap{width:40px;height:24px}
.im-rs .rs-lanes{--rh:36px;overflow-y:auto;overflow-x:hidden;scrollbar-width:none;touch-action:pan-y}
.im-rs .rs-lane,.im-rs .rs-lanes:not(.rs-table) .rs-lane:not(.rs-th){height:var(--rh);min-height:0;gap:6px;padding:0 6px 0 8px;grid-template-rows:none}
.im-rs .rs-lane::before{width:3px;top:5px;bottom:5px}
.im-rs .rs-lane.is-me::before{top:0;bottom:0}
.im-rs .rs-lane.rs-th,.im-rs .rs-race.has-pts .rs-th{height:22px;font-size:11px;letter-spacing:.03em}
.im-rs .rs-lanes > .rs-lane.is-me{position:sticky;top:22px;bottom:0;z-index:2}
.rs-pin{display:none!important}
.im-rs .rs-race{--cols:24px minmax(0,1fr) 70px 68px}
.im-rs .rs-race.has-pts{--cols:24px minmax(0,1fr) 68px 32px}
.im-rs .rs-race.has-pts .rs-lane > *{grid-area:auto;align-self:center}
.im-rs .rs-race.has-pts .rs-lap{display:none}
.im-rs .rs-ko{--cols:24px minmax(0,1fr) auto 76px}
.im-rs .rs-table{--cols:24px 30px minmax(0,1fr) 44px 38px}
.im-rs .rs-splits{--cols:minmax(0,1fr) 62px 62px 62px}
.rs-splits .rs-th > :nth-child(4){overflow:hidden;text-overflow:ellipsis;display:block;text-align:right}
.rs-splits .rs-lane > :first-child{display:none}
.im-rs .rs-tops{--cols:24px minmax(0,1fr) 80px}
.rs-triallist > .rs-bh{margin-top:8px}
.rs-pos{font-size:22px}
.rs-who{gap:6px}
.rs-who .im-face{width:28px;height:28px}
.rs-name b{font-size:13px;gap:4px;flex-wrap:nowrap}
.rs-name small{font-size:11px}
.rs-you{font-size:10px;padding:1px 4px;letter-spacing:.03em}
.rs-num,.rs-delta{font-size:13px;gap:3px}
.rs-move{font-size:12px}
:is(.rs-move,.rs-delta) i{font-size:9px}
.rs-pts{font-size:20px}
.rs-split{font-size:13px;gap:4px;flex-wrap:wrap}
.rs-split .rs-you{font-size:0;gap:0}.rs-split .rs-fast{font-size:11px}
.rs-legs{gap:2px}.rs-legs i{width:18px;height:20px;font-size:11px}
.rs-cutat{font-size:11px;white-space:normal;text-align:right;line-height:1.1}
.rs-chip{display:none}

.im-rs .rs-road{display:flex;height:var(--road);gap:2px;padding:0 var(--sr) var(--sb) var(--sl);border-top-width:3px}
.rs-road::after{display:none}
.im-rs .rs-act,.im-rs .rs-act.is-main{flex:1 1 auto;min-width:0;min-height:0;padding:0 12px;gap:8px;justify-content:center}
.im-rs .rs-road > .rs-act.is-main{flex-grow:1.6;min-height:0;background:var(--im-yel);color:var(--im-tar);box-shadow:none}
.im-rs .rs-act.is-focus{transform:none;box-shadow:none}
&:not([data-device='gamepad']) .im-rs .rs-road > .rs-act.is-focus:not(.is-main){background:rgba(255,255,255,.1);color:#fff}
&[data-device='gamepad'] .im-rs .rs-act.is-focus{outline:3px solid #fff;outline-offset:-3px}
.im-rs .rs-act:active{filter:brightness(1.2)}
.rs-act-t{align-items:center}
.rs-act-l{font-size:20px}
.rs-act.is-main .rs-act-l{font-size:25px}
.rs-act small{font-size:11px;white-space:nowrap;margin-top:1px;max-width:100%}

/* standings */
.im-rs.rs-standings .rs-hero .im-hl{display:flex;flex-wrap:wrap;column-gap:.22em;font-size:clamp(28px,9vh,40px);margin:4px 0 8px}
.im-rs.rs-standings .rs-place{font-size:clamp(52px,16vh,72px)}
.im-rs .rs-rounds{margin-top:10px;width:100%;max-height:none;overflow:visible;gap:3px}
.rs-rounds li{grid-template-columns:22px 40px minmax(0,1fr) auto;height:28px;gap:8px;padding-right:8px;border-left-width:3px}
.rs-rounds b{font-size:16px}.rs-rname{font-size:12px}.rs-rounds em{font-size:18px}

/* podium */
.im-rs.rs-podium .rs-body{grid-template-columns:minmax(0,1fr) minmax(0,60%);padding:4px var(--sr) 0 var(--sl)}
.im-rs.rs-podium .rs-hero{align-items:flex-start;text-align:left;justify-content:center;overflow:visible}
.im-rs.rs-podium .rs-hero .im-hl{transform-origin:left bottom;font-size:min(13vh,calc(64vw / var(--len,6)))}
.rs-podium .im-hl > *{margin-inline:0}
.rs-bigcup{width:56px;height:66px;margin-bottom:6px}
.rs-score{gap:12px}.rs-score .sr-crests{font-size:24px;margin-top:6px}
.im-rs.rs-podium .rs-board{padding:0}
.rs-pods{gap:6px;height:100%}
.rs-pod-pic{height:min(26vh,120px);margin:0 -10px -10px}
.rs-pod1 .rs-pod-pic{height:min(32vh,150px)}
.rs-pod-block{height:min(22vh,96px);padding:8px 10px;gap:3px;border-top-width:3px}
.rs-pod1 .rs-pod-block{height:min(34vh,150px)}.rs-pod2 .rs-pod-block{height:min(28vh,122px)}
.rs-pod-block .rs-pod-n,.rs-pod1 .rs-pod-block .rs-pod-n{font-size:90px;right:6px}
.rs-pod-block b{font-size:22px;gap:4px}.rs-pod-block span{font-size:18px}.rs-pod-block small{font-size:11px}

/* knocked out */
.im-rs.rs-out .rs-hero .im-hl{font-size:clamp(56px,20vh,90px)}
.rs-out .im-lede{font-size:18px;max-width:70vw}
.im-rs .rs-line{width:min(100%,360px);margin:14px 0 0}
.rs-line li{font-size:12px;gap:6px}
.rs-line li::before{top:9px;height:6px}
.rs-line i{width:24px;height:24px;border-width:4px;font-size:13px}
.rs-line .cut i{border-width:2px}

/* records */
.im-rs .rs-backbtn{min-height:var(--tap);padding:0 14px 0 10px;margin-right:6px;gap:6px;font-size:14px;background:var(--im-chalk);color:var(--im-tar);text-shadow:none}
.im-rs .rs-backbtn:hover{color:var(--im-tar)}
.rs-backbtn i{font-size:26px;line-height:.6}
.rs-records .im-mast{padding-top:calc(var(--st) - 2px);pointer-events:none}
.rs-records .im-mast .rs-backbtn{pointer-events:auto}
.im-rs .rs-filters{position:absolute;top:calc(-1 * var(--tap));right:var(--sr);left:auto;bottom:auto;flex-wrap:nowrap;gap:10px}
.rs-fgroup small{display:none}
.rs-fgroup > div{margin:0;gap:3px}
.im-rs .rs-filter{min-height:var(--tap);padding:0 12px;font-size:18px}
.im-rs.rs-records .rs-hero .im-hl{display:flex;flex-wrap:wrap;column-gap:.22em;font-size:clamp(26px,8.5vh,38px);margin:4px 0}
.rs-records .im-figs{margin-top:0}
.im-rs .rs-records .im-row,.rs-records .im-row{margin-top:8px;width:auto}
.im-rs .rs-act.rs-go,.im-rs .rs-act.rs-go:not(.is-focus){width:auto;min-height:44px;padding:0 18px;background:var(--im-yel);color:var(--im-tar)}
.im-rs .rs-act.rs-go.is-focus{transform:none;box-shadow:none}
.rs-shelf{padding:8px 0 0}
.rs-label{font-size:11px;margin-bottom:3px}
.rs-won{padding:4px 10px 4px 6px;gap:6px}
.rs-won .rs-cup{width:26px;height:32px}
.rs-won b{font-size:17px}.rs-won small{font-size:11px}
.im-rs .rs-recs{--rh:48px;--cols:22px 84px minmax(0,1fr) 112px}
.im-rs .rs-recs .rs-th{display:grid}
.im-rs .rs-recs .rs-lane{grid-template-areas:none;padding:0 6px 0 8px;gap:6px}
.im-rs .rs-recs .rs-lane > *{grid-area:auto}
.im-rs .rs-recs > .rs-lane.is-me{position:relative;top:auto;bottom:auto}
.im-rs .rs-recs .rs-rectime{flex-direction:column;align-items:flex-start;gap:1px}
.rs-recs .im-face{width:30px;height:30px}
.rs-recs .rs-name b > span,.rs-recs .rs-name small{white-space:nowrap}
.rs-recs .rs-name small,.rs-rectime small,.rs-date{font-size:11px}
.rs-rectime b{font-size:21px}
.rs-recsub{gap:5px}
.rs-recsub small + .rs-date{display:none}
@media (max-width:760px){.im-rs.rs-records .rs-body{grid-template-columns:minmax(0,1fr) minmax(0,58%)}.im-rs .rs-recs{--cols:20px 76px minmax(0,1fr) 100px}.rs-recs .im-face{display:none}.rs-rectime b{font-size:19px}.im-rs .rs-filter{padding:0 9px;font-size:16px}.rs-track b{font-size:17px}.im-rs .rs-track{flex:0 0 150px}.im-rs.rs-results .im-fig b{font-size:21px}.im-rs.rs-results .im-figs{gap:4px 10px}.im-rs .rs-track{padding:0 8px}.rs-act-l{font-size:18px}.im-rs .rs-act,.im-rs .rs-act.is-main{padding:0 8px}}
.im-rs .rs-recs .rs-splits4{display:grid;grid-template-columns:1fr 1fr;gap:0 6px;font-size:11px}
.im-rs .rs-th .rs-splits4{display:flex}
.rs-none{padding:12px;gap:6px}
.rs-none-map{width:150px;height:90px;margin:0}
.rs-none h3{font-size:24px}
.im-rs .rs-road.rs-tracks{padding:0 var(--sr) var(--sb) var(--sl)}
.im-rs .rs-track{flex:1 0 130px;max-width:none;padding:0 10px;gap:8px}
.rs-track .rs-thumb,.rs-track small{display:none}
.rs-track b{font-size:18px}.rs-track em{font-size:12px}

@media (max-height:370px){
.im.im-rs{--road:calc(46px + var(--sb));--tap:36px}
.im-rs .im-mast{padding-top:calc(var(--st) - 3px)}
.im-rs .rs-body,.im-rs.rs-records .rs-body{padding-top:4px}
.im-rs .rs-place,.im-rs .rs-place.is-wide{font-size:min(22vh,76px)}
.im-rs .rs-verdict{font-size:20px}
.im-rs .im-fig b{font-size:21px}
.im-rs .rs-board{padding-top:5px}
.im-rs .rs-bh h2{font-size:19px}
.im-rs .rs-lanes{--rh:32px}
.rs-bigtime{font-size:38px}
.im-rs.rs-trial .rs-hero .im-hl,.im-rs.rs-standings .rs-hero .im-hl,.im-rs.rs-records .rs-hero .im-hl{font-size:26px;margin:2px 0 4px}
.im-rs.rs-standings .rs-place{font-size:48px}
.im-rs .rs-rounds{margin-top:6px}
.rs-rounds li{height:24px}
.rs-bigcup{width:40px;height:48px;margin-bottom:4px}
.rs-board > .rs-targets{padding-top:4px}
.im-rs.rs-out .rs-hero .im-hl{font-size:min(18vh,60px)}
.rs-records .im-mast{padding-top:calc(var(--st) - 4px)}
.rs-records .im-kick,.rs-shelf .rs-label{display:none}
.im-rs .rs-act.rs-go,.im-rs .rs-act.rs-go:not(.is-focus){min-height:40px}
.rs-none-map{height:60px}
}
@media (max-width:800px){
.rs-records .im-crumb{font-size:0;gap:0}
.im-rs.rs-records .rs-backbtn{font-size:14px}
.im-rs .rs-filters{gap:6px}
.im-rs .rs-filter{padding:0 8px;font-size:16px}
.im-rs .rs-recs{--cols:20px 78px minmax(0,1fr)}
.im-rs .rs-recs .rs-splits4{display:none}
.im-rs .rs-target{padding-inline:5px}
.rs-target b{font-size:16px}
.im-rs .rs-race{--cols:22px minmax(0,1fr) 66px}
.im-rs .rs-race .rs-lap{display:none}
}
`;

export const RESULTS_CSS = `@media (orientation:landscape){${expand(RS, 'html.phone #ui .sr-root', true)}}`;
