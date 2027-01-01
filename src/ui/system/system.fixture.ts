import type { Fixture } from '../core/fixtures';

const run = (id: string): Fixture => (ui, p) => import('./staging').then((m) => m.stage(id, ui, p));
export default { toasts: run('toasts'), travel: run('travel') } satisfies Record<string, Fixture>;
