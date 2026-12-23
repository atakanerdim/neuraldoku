/** The puzzles that broke the network, kept in this browser. */
import { parseGrid } from '../engine/grid';
import { countDigits } from './puzzle';

export type Break = {
  /** 81 characters, '.' for an empty cell. */
  givens: string;
  /** NETWORK_ID of the network that failed; a later network may solve the puzzle. */
  network: string;
};

const KEY = 'neuraldoku-breaks';
const KEPT_PER_NETWORK = 5;

export const digitsLeft = ({ givens }: Break) => countDigits(parseGrid(givens));

const isBreak = (item: unknown): item is Break => {
  const { givens, network } = (item ?? {}) as Partial<Record<keyof Break, unknown>>;
  return typeof givens === 'string' && /^[1-9.]{81}$/.test(givens) && typeof network === 'string';
};

export function loadBreaks(): Break[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isBreak) : [];
  } catch {
    return [];
  }
}

/** Newest network first; within one network, the breaks that left the most digits. */
export function addBreak(breaks: readonly Break[], added: Break): Break[] {
  const others = breaks.filter((b) => b.network !== added.network);
  const same = breaks.filter((b) => b.network === added.network && b.givens !== added.givens);
  const best = [added, ...same].sort((a, b) => digitsLeft(b) - digitsLeft(a));
  return [...best.slice(0, KEPT_PER_NETWORK), ...others];
}

export function saveBreaks(breaks: readonly Break[]) {
  try {
    if (breaks.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(breaks));
  } catch {
    // With storage blocked, the list lasts only while the page is open.
  }
}
