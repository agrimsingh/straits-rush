// Live frame sampling for the browser matrix.

/** Longest a measurement may take, waiting for frames included. A first live frame after a tier switch has blocked for 12 s. */
export const FRAME_CAP_MS = 30000;

/**
 * Runs in the page, so it must stay self-contained.
 * Waits until frames are flowing (at least `warm` ms and `lead` frames), then records frame intervals for `ms`.
 * A single slow frame can outlast that window, so recording goes on until there are `least` intervals,
 * the number `timingVerdict` needs. Everything stops after `cap` ms with whatever was recorded.
 */
export function sampleFrames({ ms, warm = 250, lead = 3, least = 5, cap = 30000 }, onStart) {
  return new Promise((resolve) => {
    const t0 = performance.now(), frames = [];
    let seen = 0, start = -1, last = 0, id = 0;
    const finish = () => {
      clearTimeout(stop); cancelAnimationFrame(id);
      resolve({ frames, waitMs: Math.round((start < 0 ? performance.now() : start) - t0) });
    };
    const stop = setTimeout(finish, cap);
    const tick = (t) => {
      const now = performance.now();
      if (start < 0) {
        if (++seen >= lead && now - t0 >= warm) { start = now; last = t; onStart?.(); }
      } else {
        frames.push(t - last); last = t;
        if (now - start >= ms && frames.length >= least) return finish();
      }
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
  });
}
