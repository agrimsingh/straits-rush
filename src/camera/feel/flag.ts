import { feelEnabled as shared, type FeelPart } from '../../core/feel';

/** Camera-side view of the shared switch in src/core/feel.ts. */
export function feelEnabled(q: URLSearchParams | undefined, part: FeelPart = 'cam'): boolean {
  return shared(part, q ?? null);
}
