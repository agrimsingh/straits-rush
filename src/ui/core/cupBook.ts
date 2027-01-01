/** Shape of the optional gameplay service `uiCups`, which keeps one cup in progress and the trophy table. */
import type { CupRecord } from './records';

export interface CupMemberLike { id: string; racerId: string; kartId: string; name: string; human: boolean }
export interface CupRowLike { rank: number; member: CupMemberLike; points: number; gained: number; prevRank: number; places: number[]; time: number }
export interface SavedCupLike { state: any; savedAt: number; round: number; rounds: number; trackId: string; table: CupRowLike[]; player: CupRowLike | null }
export interface CupCommitLike { state: any; table: CupRowLike[]; done: boolean; improved?: boolean }

export interface CupBookLike {
  saved(available?: Iterable<string>): SavedCupLike | null;
  abandon(): void;
  restart(state: any, seed?: number): any;
  commit(state: any, result: any): CupCommitLike;
  settle(state: any): CupCommitLike;
  trophy(cupId: string, classId?: string): CupRecord | null;
  importTrophies(table: Record<string, CupRecord>): void;
  clear(): void;
}

/** `sim.services.cup` while a cup race runs. */
export interface CupSessionLike { state: any; table: CupRowLike[]; commit: CupCommitLike | null; book: CupBookLike | null; contest?: unknown }

export const asCupBook = (b: any): CupBookLike | undefined => (b && typeof b.saved === 'function' && typeof b.settle === 'function' && typeof b.trophy === 'function' ? b : undefined);
