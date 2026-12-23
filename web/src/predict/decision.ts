/** The decision step of the loop: from the player's history to the next puzzle's difficulty. */
import type { Chances } from '../engine/choose';
import type { Level } from '../engine/difficulty';
import { TECHNIQUES } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { MODELS, trackPlayer } from '.';

/** `race`: a puzzle picked as for `personal`, played against a ghost (ghost.ts). */
export type GameChoice = Level | 'personal' | 'daily' | 'race';

/**
 * The model that picks the difficulty. Elo's overall ability carries success with one
 * technique over to untried ones; Markov and BKT track each technique alone, so they do not.
 */
export const DECISION_MODEL = MODELS.elo;

export function chancesFor(games: readonly GameRecord[]): Chances {
  const tracker = trackPlayer(DECISION_MODEL, games);
  return Object.fromEntries(
    TECHNIQUES.map(({ id }) => [id, tracker.predict({ technique: id })]),
  ) as Chances;
}

/** Target success is the player's setting; the 85% default is an untested hypothesis. */
export const TARGETS = { min: 0.5, max: 0.95, step: 0.05, initial: 0.85 };
const KEY = 'neuraldoku-target';

export function loadTarget(): number {
  try {
    const saved = Number(localStorage.getItem(KEY));
    return saved >= TARGETS.min && saved <= TARGETS.max ? saved : TARGETS.initial;
  } catch {
    return TARGETS.initial;
  }
}

export function saveTarget(target: number) {
  try {
    localStorage.setItem(KEY, String(target));
  } catch {
    // With storage blocked, the setting lasts only for this tab.
  }
}
