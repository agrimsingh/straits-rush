import '../perf/mem/softcanvas/boot';
import { GAME_TITLE } from '../core/brand';
import { parseParams } from '../core/params';
import { preparePhone } from '../phone/core/boot';
import { hasTrackView, loadStandalone } from '../core/registry';
import { tracks } from '../sim/registry';
import { App } from './app';
import { installDebugApi } from './debugApi';
import { splash } from './splash';

document.title = GAME_TITLE;
const params = parseParams(location.search, location.pathname);
const host = document.getElementById('app')!, ui = document.getElementById('ui')!;

async function main() {
  splash.step('Loading the city');
  const want = params.raw.get('standalone');
  const realTrack = [...tracks.values()].some((t) => !t.stub || hasTrackView(t.id));
  const alone = want || (!location.search && !realTrack) ? await loadStandalone() : [];
  const pick = want ? alone.find((a) => a.id === want) : !location.search && !realTrack ? alone.find((a) => a.fallbackDefault) : undefined;
  if (pick) { splash.done(true); return pick.mount(host, params); }
  await preparePhone(params);
  const app = new App(host, ui, params);
  const ready = app.boot();
  // Registered before the debug API so the hand-off starts ahead of `isReady`.
  ready.then(() => splash.done(params.manual), () => {});
  installDebugApi(app, ready);
  await ready.catch((err) => { app.fail('boot', err); throw err; });
}
main().catch((err) => {
  console.error(err);
  ui.style.padding = '24px';
  ui.textContent = `${GAME_TITLE} could not start: ${err?.message ?? err}`;
  splash.fail(String(err?.message ?? err));
});
