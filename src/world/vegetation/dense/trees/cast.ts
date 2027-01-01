/** Photographs that stand for each planting form, with the form's tone, number of lobes and inner density. */
export interface FormCast { cast: string[]; tone?: number; lobes: number; dense: number }

export const FORMS: Record<string, FormCast> = {
  'spreading-crown': { cast: ['fine1', 'fine3', 'fine5', 'fine7', 'rain2', 'rain3', 'park2', 'full7', 'grove7', 'grove1', 'fine6'], lobes: 16, dense: 1.6 },
  'oval-crown': { cast: ['full2', 'avenue8', 'mahogany1', 'gold1', 'full6', 'full9', 'tembusu1', 'full4'], lobes: 12, dense: 1.7 },
  'rounded-crown': { cast: ['fine4', 'fine6', 'full9', 'pelt2', 'grove1', 'full4'], lobes: 14, dense: 1.7 },
  'dense-crown': { cast: ['full8', 'full6', 'tembusu1', 'full2', 'full1'], tone: 0.9, lobes: 14, dense: 2.1 },
  'open-crown': { cast: ['tall1', 'avenue8', 'fine3', 'fine7', 'grove7', 'rain3', 'grove1'], lobes: 10, dense: 1.3 },
  'narrow-crown': { cast: ['full5', 'full10', 'gold1', 'khaya4'], lobes: 6, dense: 1.5 },
  'pruned-vase': { cast: ['khaya4', 'khaya3'], lobes: 0, dense: 1.1 },
  'small-tree': { cast: ['small1', 'frangi3'], lobes: 0, dense: 1.1 },
};

/** Upright crowns any broad form may borrow when the layout asks for a narrower tree than its own photographs. */
export const UPRIGHT = ['full2', 'full6', 'full9', 'full4', 'tembusu1', 'mahogany1', 'gold1', 'avenue8'];
/** Young street trees, 6 to 9 m tall and 3 to 5 m wide. */
export const YOUNG = ['gold1', 'mahogany1', 'full4', 'full9', 'full2'];
/** Finer, looser crowns preferred under circuit floodlights. */
export const LOOSE = ['full2', 'full9', 'full4', 'avenue8', 'mahogany1', 'gold1', 'tall1', 'fine4', 'fine6', 'grove1', 'grove7'];
/** Broad, rounded clumps that look frosted under floodlights. */
export const CLUMPY = ['full1', 'full6', 'full8', 'tembusu1', 'full7'];
