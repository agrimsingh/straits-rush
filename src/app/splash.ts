/** Drives the startup screen inlined in index.html. Every call is a no-op when that screen is absent. */
interface Boot { step(text: string): void; done(now?: boolean): void; fail(why: string): boolean }
const boot = () => (window as { __boot?: Boot | null }).__boot ?? null;

export const splash = {
  step(text: string) { boot()?.step(text); },
  /** Hand over to the game. `now` skips the fade. */
  done(now = false) { boot()?.done(now); },
  /** Returns false when there is no startup screen to show the error on. */
  fail(why: string) { return boot()?.fail(why) ?? false; },
  get shown() { return !!boot(); },
};

/** Resolves once the menu's pictures have arrived, or after `limit` ms. */
export async function menuPainted(ui: HTMLElement, limit = 1500) {
  const end = performance.now() + limit;
  const frame = () => new Promise((r) => setTimeout(r, 50));
  await frame();
  while (performance.now() < end && [...ui.querySelectorAll('img')].some((i) => !i.complete)) await frame();
}
