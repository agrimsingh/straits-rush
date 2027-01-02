export class RunError extends Error { kind: string; constructor(kind: string, message: string) }
export interface PageState { page?: number | null; ready?: boolean; engine?: boolean; menus?: boolean | null; screen?: string | null; track?: string | null; phase?: string | null; simT?: number; tier?: string; dist?: number | null; notice?: string; lost?: number; lostWhy?: string; loadError?: string; passing?: boolean; bootError?: string; held?: boolean; text?: string }
export interface Io {
  now(): number; sleep(ms: number): Promise<void>; state(): Promise<PageState | null>; key(k: string, type?: 'down' | 'up'): Promise<void>;
  click(what: { selector?: string; notice?: boolean }, preboot: boolean): Promise<boolean>; phase(p: string): void; record(on: boolean): Promise<void>; log(m: string): void;
}
export interface DriveResult { path: string[]; extra: string[]; warnings: string[]; bootS: number; menuS: number; loadS: number; track: string; tier: string | null; simS: number; distance?: number; contextLost?: string }
export function drive(io: Io, o: { timeouts: Record<'boot' | 'menu' | 'load' | 'countdown', number>; raceSeconds: number; menuSeconds?: number; skip?: number }, out?: Partial<DriveResult>): Promise<DriveResult>;
