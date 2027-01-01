// Walks the player path from page load through the menus into a race and drives it.
// `io` hides the browser so the walk can be tested: { now, sleep, state, key, click, phase, record, log }.
import { KEYS, PHASES, SCREENS, SELECTORS } from './page.mjs';

export class RunError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}
const fail = (kind, m) => { throw new RunError(kind, m); };

export const PACE = { blank: 30000, poll: 300, settle: 1200, retry: 3000, tries: 6, preboot: 5000, passing: 60000, drive: 1000 };

const known = (s) => SCREENS.path.includes(s);

/**
 * io.state() resolves to the page state, or null when the page did not answer in time.
 * io.click(what, preboot) resolves to whether something was clicked.
 */
/** `out` fills in as the walk goes, so a failed run still shows how far it got. */
export async function drive(io, { timeouts, raceSeconds, menuSeconds = 0, skip = 0, pace = PACE }, out = { path: [], extra: [], warnings: [] }) {
  const t0 = io.now();
  let page = null, passingSince = null, last = null;

  const look = async () => {
    const s = await io.state();
    if (!s) return null;
    if (s.page != null) {
      if (page !== null && s.page !== page) fail('reloaded', 'the page reloaded during the run');
      page = s.page;
    }
    if (s.tier) out.tier = s.tier;
    if (s.track) out.track ??= s.track;
    if (s.lost) { out.contextLost = s.lostWhy ?? ''; fail('context-lost', `WebGL context lost${s.lostWhy ? `: ${s.lostWhy}` : ''}`); }
    if (s.bootError) fail('boot-failed', `the game could not start: ${s.bootError}`);
    if (s.loadError) {
      if (!s.passing) fail('load-error', `load error: ${s.loadError}`);
      passingSince ??= io.now();
      if (io.now() - passingSince > pace.passing) fail('load-error', `load error: ${s.loadError}`);
    } else passingSince = null;
    last = s;
    return s;
  };
  const where = () => (last?.notice ? `notice '${last.notice}'` : last?.screen ? `screen '${last.screen}'` : last?.track ? `race on ${last.track}` : 'no screen');

  // Presses on whatever is in front, spaced out, falling back to a click when Enter does nothing.
  let front = null, since = 0, pressed = 0, tries = 0;
  const ignored = new Set();
  let under = null;
  const giveUp = (n) => { ignored.add(n); out.warnings.push(`notice '${n}' stayed open`); front = null; return false; };
  const noticeOf = (s) => (s.notice && !ignored.has(s.notice) ? s.notice : null);
  const track = (id) => { if (id !== front) { front = id; since = io.now(); pressed = 0; tries = 0; } };
  const due = (wait = pace.settle) => io.now() - since >= wait && (!tries || io.now() - pressed >= pace.retry);
  const act = async (fn) => { tries++; pressed = io.now(); await fn(); };
  const noteExtra = (name) => { if (!out.extra.includes(name)) { out.extra.push(name); io.log(`extra screen: ${name}`); } };

  /** Dismiss a notice outside the screen stack. True while one is being handled. */
  const handleNotice = async (s, wait) => {
    const n = noticeOf(s);
    if (!n) return false;
    track(`notice:${n}`);
    // The menu moved underneath, so this notice does not block play.
    if (tries && under && s.screen && s.screen !== under) return giveUp(n);
    if (!due(wait)) return true;
    noteExtra(n);
    if (tries >= 4) return giveUp(n);
    under = s.screen;
    await act(async () => { if (tries <= 2 || !(await io.click({ notice: true }, !s.engine))) await io.key(KEYS.confirm); });
    return true;
  };
  const advance = async (screen) => {
    if (tries >= pace.tries) fail('menu-stuck', `stuck on screen '${screen}' after ${tries} tries`);
    const sel = SELECTORS.click[screen];
    await act(async () => {
      // Known click targets first; Enter otherwise. Later tries swap the two.
      const clickFirst = sel ? tries % 3 !== 0 : !known(screen) && tries > 2 && tries % 2 === 1;
      if (clickFirst && (await io.click(sel ? { selector: sel } : {}, false))) return;
      await io.key(KEYS.confirm);
    });
  };

  // Boot.
  io.phase('boot');
  const said = () => (last?.text ? `; the page says: ${last.text}` : '');
  for (;;) {
    if (io.now() - t0 > timeouts.boot * 1000) fail('no-menu', `no menu after ${timeouts.boot}s (${where()})${said()}`);
    const s = await look();
    if (s) {
      if (s.ready && s.screen) break;
      if (s.ready && s.track) fail('no-menu', `the game went straight into a race on ${s.track} without the menu`);
      if (s.ready && s.menus === false) fail('no-menu', 'the menu is turned off for this URL');
      if (!(await handleNotice(s, s.engine ? pace.settle : pace.preboot))) {
        track(s.ready ? 'blank' : null);
        if (s.ready && io.now() - since > pace.blank) fail('no-menu', `the game started but showed no menu${said()}`);
      }
    }
    await io.sleep(pace.poll);
  }
  out.bootS = (io.now() - t0) / 1000;
  front = null;

  // Menus.
  io.phase('menu');
  const m0 = io.now();
  let launched = m0, skipped = false;
  for (;;) {
    if (io.now() - m0 > timeouts.menu * 1000) fail('no-race', `race not reached after ${timeouts.menu}s in the menus (${where()}; path ${out.path.join(' > ') || 'none'})`);
    const s = await look();
    if (s) {
      if (s.screen === SCREENS.loading || (!s.screen && s.track)) break;
      if (s.screen && out.path.at(-1) !== s.screen) {
        out.path.push(s.screen); io.log(`menu: ${s.screen}`);
        if (!known(s.screen)) noteExtra(s.screen);
        if (out.path.length > 30) fail('menu-stuck', `going in circles in the menus: ${out.path.slice(-6).join(' > ')}`);
      }
      if (!(await handleNotice(s))) {
        track(s.screen);
        if (s.screen) {
          // Every run spends the same time in the menus before it launches.
          const early = s.screen === SCREENS.track && io.now() - m0 < menuSeconds * 1000;
          if (due() && !early) {
            if (s.screen === SCREENS.track && skip && !skipped) {
              skipped = true;
              for (let i = 0; i < skip; i++) { await io.key(KEYS.next); await io.sleep(600); }
            }
            launched = io.now();
            await advance(s.screen);
          }
        }
      }
    }
    await io.sleep(pace.poll);
  }
  const missing = SCREENS.expected.filter((x) => !out.path.includes(x));
  if (missing.length) out.warnings.push(`did not pass menu screen ${missing.join(', ')}`);
  front = null;

  // Loading.
  io.phase('loading');
  const l0 = io.now();
  let s1;
  for (;;) {
    if (io.now() - l0 > timeouts.load * 1000) fail('no-race', `race not reached after ${timeouts.load}s of loading (${where()})`);
    const s = await look();
    if (s && s.screen !== SCREENS.loading) {
      if (!s.screen && s.track) { s1 = s; break; }
      if (s.screen && (known(s.screen) || SCREENS.ended.includes(s.screen))) fail('no-race', `loading ended on screen '${s.screen}' instead of the race`);
      if (s.screen) { track(s.screen); noteExtra(s.screen); if (due()) await advance(s.screen); }
    }
    await io.sleep(pace.poll);
  }
  out.menuS = (l0 - m0) / 1000;
  out.loadS = (io.now() - launched) / 1000;
  out.track = s1.track; out.tier = s1.tier ?? null; out.mode = s1.mode ?? null;
  front = null;

  /** True when the race is in front and playable. */
  const inRace = async (s) => {
    if (!s.track) fail('left-race', `the race ended early (${where()})`);
    if (s.track !== out.track) fail('left-race', `the track changed from ${out.track} to ${s.track}`);
    if (SCREENS.ended.includes(s.screen) || known(s.screen)) fail('left-race', `screen '${s.screen}' replaced the race`);
    if (await handleNotice(s)) return false;
    if (!s.screen) { track(null); return true; }
    track(s.screen);
    if (s.screen === SCREENS.paused) { if (!out.warnings.includes('the race was paused')) out.warnings.push('the race was paused'); }
    else noteExtra(s.screen);
    if (due()) await advance(s.screen);
    return false;
  };

  // Countdown.
  io.phase('countdown');
  const c0 = io.now();
  let s2;
  await io.key(KEYS.throttle, 'down');
  for (;;) {
    if (io.now() - c0 > timeouts.countdown * 1000) fail('no-race', `the race did not start within ${timeouts.countdown}s (${where()}, phase ${last?.phase})`);
    const s = await look();
    if (s && (await inRace(s)) && s.phase && !PHASES.waiting.includes(s.phase) && !s.held) { s2 = s; break; }
    await io.sleep(pace.poll);
  }
  if (s2.phase !== PHASES.racing) fail('no-race', `unexpected race phase '${s2.phase}'`);

  // Race.
  io.phase('race');
  await io.key(KEYS.throttle, 'down');
  await io.record(true);
  const r0 = io.now();
  let s3 = s2;
  while (io.now() - r0 < raceSeconds * 1000) {
    await io.sleep(Math.min(pace.drive, Math.max(0, raceSeconds * 1000 - (io.now() - r0))));
    const s = await look();
    if (!s) continue;
    s3 = s;
    if (s.phase !== PHASES.racing && s.phase) { out.warnings.push(`race reached phase '${s.phase}' early`); break; }
    const was = front;
    if ((await inRace(s)) && was) await io.key(KEYS.throttle, 'down');
  }
  await io.record(false);
  await io.key(KEYS.throttle, 'up');
  const end = await look();
  if (end) { await inRace(end); s3 = end; }
  out.simS = (s3.simT ?? 0) - (s2.simT ?? 0);
  if (!(out.simS > 0)) fail('no-race', 'the simulation did not advance during the race');
  if (Number.isFinite(s2.dist) && Number.isFinite(s3.dist)) {
    out.distance = Math.round(s3.dist - s2.dist);
    if (out.distance < 5) out.warnings.push(`the kart moved only ${out.distance} m`);
  }
  if (s3.tier && s1.tier && s3.tier !== s1.tier) { out.warnings.push(`tier changed from ${s1.tier} to ${s3.tier} during the race`); out.tier = s1.tier; }
  return out;
}
