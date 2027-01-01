import type { LoadingManager } from 'three';
import { KTX2Loader as ThreeKTX2Loader, type KTX2LoaderWorkerConfig } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { WorkerPool } from 'three/examples/jsm/utils/WorkerPool.js';
import { memSave } from '../flags';
import { SharedPool, type Client } from './pool';

const cores = (globalThis as { navigator?: { hardwareConcurrency?: number } }).navigator?.hardwareConcurrency ?? 4;

/** Every loader on the page transcodes through this pool. */
export const ktxPool = new SharedPool(Math.max(2, Math.min(4, cores - 2)), 15000);

/** One hidden loader per transcoder folder fetches the transcoder and builds the worker source. */
const hosts = new Map<string, ThreeKTX2Loader>();

function hostFor(from: ThreeKTX2Loader): ThreeKTX2Loader {
  const path = from.transcoderPath;
  let h = hosts.get(path);
  if (!h) {
    const host = (h = new ThreeKTX2Loader());
    host.setTranscoderPath(path);
    host.setWithCredentials(from.withCredentials);
    hosts.set(path, host);
    host.init().catch(() => { if (hosts.get(path) === host) hosts.delete(path); });
  }
  return h;
}

const configKey = (path: string, c: KTX2LoaderWorkerConfig) =>
  path + '|' + Object.keys(c).sort().map((k) => `${k}=${(c as unknown as Record<string, unknown>)[k]}`).join(',');

class ClientPool extends WorkerPool {
  client: Client | null = null;
  constructor(private owner: ThreeKTX2Loader) { super(); }

  attach(host: ThreeKTX2Loader) {
    const config = { ...this.owner.workerConfig };
    this.client = {
      limit: this.pool,
      key: configKey(host.transcoderPath, config),
      create: () => { host.workerConfig = config; return host.workerPool.workerCreator(); },
    };
  }

  override setWorkerLimit(n: number) {
    super.setWorkerLimit(n);
    if (this.client) this.client.limit = n;
  }

  override postMessage(msg: unknown, transfer?: Transferable[]): Promise<MessageEvent> {
    return ktxPool.post(this.client!, msg, transfer);
  }

  override dispose() { if (this.client) ktxPool.drop(this.client); }
}

/**
 * Drop-in for three's KTX2Loader. Each instance keeps its own settings and `dispose()` only abandons
 * its own work, while all instances share one set of transcoder workers.
 */
export class KTX2Loader extends ThreeKTX2Loader {
  private shared: ClientPool | null = null;

  constructor(manager?: LoadingManager) {
    super(manager);
    if (memSave('loaders')) this.workerPool = this.shared = new ClientPool(this);
  }

  override init(): Promise<void> {
    const shared = this.shared;
    if (!shared) return super.init();
    return (this.transcoderPending ??= (() => {
      const host = hostFor(this);
      return host.init().then(() => {
        this.transcoderBinary = host.transcoderBinary;
        shared.attach(host);
      });
    })());
  }

  override dispose() {
    if (this.shared) this.shared.dispose(); else super.dispose();
  }
}
