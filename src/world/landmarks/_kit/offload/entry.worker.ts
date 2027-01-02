// Entry of the build worker. It loads the builder dynamically so that no shared code lands in the entry chunk:
// WebKit evaluates a worker's entry a second time when another chunk imports from it, which splits the kit's state.
const early: MessageEvent[] = [];
self.onmessage = (e) => { early.push(e); };
import('./build.worker').then(() => { for (const e of early.splice(0)) self.onmessage!.call(self, e); }, (e) => setTimeout(() => { throw e; }));
