/** Query keys the game reads. Keys nobody reads, such as tracking tags on shared links, leave the menu on. */

/** Keys that keep the menu. */
export const MENU_PARAMS = new Set(['quality', 'hud', 'debug', 'time', 'weather', 'volume', 'mute', 'audio', 'playSettle', 'startLimit', 'shadercheck', 'compileBatch', 'menuWarm', 'ramp', 'padpreset', 'ramptail', 'linkahead', 'herowarm', 'warmext', 'feel', 'splash', 'mobile', 'recovery', 'staleBuild', 'loadGuard', 'startHold', 'memsave']);

const words = (s: string) => new Set(s.split(/\s+/).filter(Boolean));

/** Keys that open a test or review route straight into the game. */
export const KNOWN_PARAMS = words(`
  ao dpr exposure glow phonecity phonelm post reflect relight shadows texcap texfmt texremap touchHints
  aa aadebug allsettings alpha alt asqfit assistPrompt audience audiomode audiorec audiotoggle autoplay autoq avatar
  avatarSet avenue avenue2 avenue3 aware bakedcore bakedhall baybaked baybaked.off baycluster baylook baytrack bclose
  bearing beds bn-pertower bob bold-trace-night bootPrefetch bscans cabin cam camera camstep capture cbdnight ccphoto
  cecila cecila2 charmatch charset cinematic class clearfx coat coatswap commuters countdown crowdAt crowdDebug
  crowdDecks crowdFloor crowdMap crowdOnlookers crowdPlaces crowdPreload crowdScale daytrace dbtab decks demo detail
  device dinefit dinegroup dinegroup2 dinelamp draworder duskgap dusklive dynres edgevis espgeo extras fanmotion
  fanmotionForce fanmotionGain farsideLod farsideTune feelTheme fieldworker fixtures fixtures2 fixturesAll fleetshare
  fly flyer flyerpace follow forest-canopy fov frameoff fxrich gardenA gardenSpans geo ghost ghost-kart gibake
  glidemeter gpumem gpuprobe gputimer grove1Lod gtreesC handfit hazeneutral hazestep hdri hedgelod hero herolod
  heromerge heroplan heroprepass herorange herorefl hokientrees hopea hostForce hostLean hudperf hullfit hulllight
  impacts indoor indoor2 indoorLook indoorlook inshade interiors it kart karts keepbody lat lightning live lmahead
  lmbake lmcalm lmcredit lmfree lmgain lmGate lmglass lmglass1 lmlod lmmem lmmirror lmpack lmprefetch lmproto lmproxy
  lmreal lmshare lmtier lmtrim lmworker lon longexp look manual market marketLook maxwell-canopy mbsev menu mode
  modules muted mwphoto nearleaf night-esplanade nightbough nightfield nightfoot nightformb nightraffles nightwalk
  noart occlusion occlusiondebug only pace pad palmstands parkb parks pbr pbroff pedfit pedfitLook pedfitRaw
  pedfitSwap perf persist photo physmat pitch poolMem poolMs poolShare pov prepass prewarm probecost probedebug probes
  promenade puddles racelight racer rain rainfolk readback record release render replay replay-loop replay-paused
  replay-speed replay-t results rich riders riverside roadLayers roadLights roadtex robinsonc rooms rskip sandbox scene
  screen seed shadowfix shed shoplive shoptune sitetrees sitetrees2 slipway smday speed ssgi ssgidebug standalone
  standrig stands standsTris step streamBudget streamCull streamFade streamMem streamOcclusion streamPrewarm
  streamstress street stressAlt stressDensity stressFar stressLod stressOcc stressOpt stressRoute stressShadow
  stressStart sunmask suntecDev texpack tnTris towersphys traceExport traceTune traceWear track tracknight trafficBuses
  trafficDebug trafficDensity trafficMax trafficOff trafficParking trafficSource trafficY transit trial trialFade
  trialFill trialGain trialGrey trialKids trialLean trialPace trialReuse trialRoster trialSplit trialTex trialTexMB
  trialWarm tsChase tslean tsscan tsshare tsWater vegcontact vegdebug vegdefer vegdense vegdensebundle vegdenseparts
  vegdenseroute vegdensezones vegfit vegfit7 vegfull veggrown veghero vegmem vegstands vegstands2 vegstands3 vegstands4
  vegstream vegtest vegtris vegwebp vehmerge verges view volumeCache volumeReach vprobe walk water watergate
  watergatedebug wear wearoff wet wind with without
`);

/** Families of keys named after the layer they switch. */
export const KNOWN_PREFIXES = ['it.', 'sky.', 'mm.', 'roadsit.', 'st.', 'sm.', 'smday.', 'fixtures-', 'memsave.'];

/** Keys read only inside sandboxes, standalone pages and preview tools, which never reach the menu. */
export const SIDE_PARAMS = words(`
  agl all art assets assist at autodrive beat before behind bg bloom body break budget bview cast cat char charges clip
  ctx drift drive extent faults feature fill finish fit flod forcelod from fx go grid ground group h id idle ids
  instant item itemlod kind kit labels layers layout lead light lineup lock lod lvl mark mood motion n night nobatch
  old once open orbit pan pass passengers period phase pin preset px r0 r1 r2 racing rand real reel res review rig
  rivals road room rot s scale scenario set shot show side skipintro species spin src still stock stress style sun
  sweep t theme tint tod tuner turn u umbrella variant wall x y z
`);

export const isKnownParam = (k: string) => KNOWN_PARAMS.has(k) || KNOWN_PREFIXES.some((p) => k.startsWith(p));

const automated = () => typeof navigator !== 'undefined' && (navigator.webdriver === true || /HeadlessChrome/.test(navigator.userAgent ?? '') || !!(globalThis as { __capture?: unknown }).__capture);

/** Whether the query asks for a test route. Automated runs treat every unrecognised key as one, for keys built at run time. */
export function isTestRoute(q: URLSearchParams, auto = automated()): boolean {
  for (const k of q.keys()) {
    if (MENU_PARAMS.has(k)) continue;
    if (auto ? !/^(utm_|fbclid|gclid|ref$)/.test(k) : isKnownParam(k)) return true;
  }
  return false;
}
