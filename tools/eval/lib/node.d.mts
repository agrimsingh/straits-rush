export const ROOT: string;
export interface TsLoader {
  /** load('src/sim/registry.ts'), path relative to the repo root. */
  load<T = any>(file: string): Promise<T>;
  close(): Promise<void>;
}
export function tsLoader(root?: string): Promise<TsLoader>;
export function syncAssets(root?: string): void;
