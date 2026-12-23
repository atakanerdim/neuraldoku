/**
 * Results of language models on Sudoku-Extreme, copied from a paper. We did not measure them:
 * calling these models costs money.
 *
 * Source: Davis et al., "Lattice Deduction Transformers", arXiv 2605.08605v2, appendix J, table 25
 * (October 2026). The first 50 puzzles of the paper's test order, no examples given, reasoning
 * effort "high", at most 100,000 output tokens and one hour. No answer counts as not solved.
 */
export const PUBLISHED = {
  url: 'https://arxiv.org/abs/2605.08605',
  puzzles: 50,
  models: [
    { name: 'GPT-6 Astra', solvedPercent: 68, dollarsPerPuzzle: 1.42 },
    { name: 'Claude Opus 5.5', solvedPercent: 54, dollarsPerPuzzle: 1.02 },
    { name: 'GPT-6.1 Sol', solvedPercent: 44, dollarsPerPuzzle: 0.19 },
  ],
} as const;
