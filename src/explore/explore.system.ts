import type { GameSystem } from '../core/world-types';
import type { Course } from './course';
import { Explorer } from './explorer';

export default (): GameSystem => {
  let ex: Explorer | null = null;
  let course: Course | null = null;
  let clock = 0;
  return {
    id: 'explore',
    order: -6,
    inSandbox: false,
    init(ctx) {
      ex = new Explorer(ctx, async (at) => {
        // Only loaded for the developer test course.
        const { buildCourse } = await import('./course');
        course?.dispose();
        course = buildCourse(ctx, ex!, at);
        clock = 0;
        return course.start;
      });
      ctx.services.provide('explore', ex);
      // `?walk=` or `?fly=` on their own imply free roam.
      const P = ctx.params;
      if (!P.mode && !P.track && !P.autoplay && (P.raw.has('walk') || P.raw.has('fly'))) { P.mode = 'freeroam'; P.menu = false; }
    },
    onRaceStart(race) { ex?.start(race); },
    update(f) {
      if (course) { clock += f.dt; course.update(clock); }
      ex?.update(f);
    },
    lateUpdate(f) { ex?.lateUpdate(f); },
    onRaceEnd() { ex?.stop(); course?.dispose(); course = null; },
    dispose() { ex?.dispose(); ex = null; },
  };
};
