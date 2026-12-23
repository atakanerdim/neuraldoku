import { seededRandom, shuffled } from '../../engine/random';

/** The numbers 0..count-1 in random order, which depends only on the seed and the epoch. */
export function shuffledIndices(count: number, seed: number, epoch: number): number[] {
  const random = seededRandom(Math.imul(seed + 1, 0x9e3779b1) ^ Math.imul(epoch + 1, 0x85ebca6b));
  return shuffled(
    Array.from({ length: count }, (_, i) => i),
    random,
  );
}
