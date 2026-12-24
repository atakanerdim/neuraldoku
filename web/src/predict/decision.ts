/** The decision step of the loop: from the player's history to the next puzzle's difficulty. */
import type { Chances } from '../engine/choose';
import type { Level } from '../engine/difficulty';
import { TECHNIQUES } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { MODELS, trackPlayer } from '.';
import { attemptsOf } from './attempts';
import type { PlayerModel } from './types';

/** `race`: a puzzle picked as for `personal`, played against a ghost (ghost.ts). */
export type GameChoice = Level | 'personal' | 'daily' | 'race';

/**
 * The model that picks the difficulty. Three models vote, and Elo starts with most of the weight:
 * its overall ability carries success with one technique over to untried ones, while Markov and
 * BKT track each technique alone. They gain weight with players whom they predict better.
 */
export const DECISION_MODEL = MODELS.vote;

export function chancesFor(
  games: readonly GameRecord[],
  model: PlayerModel = DECISION_MODEL,
): Chances {
  const tracker = trackPlayer(model, games);
  return Object.fromEntries(
    TECHNIQUES.map(({ id }) => [id, tracker.predict({ technique: id })]),
  ) as Chances;
}

/** One in this many “Pick for me” games tries a technique the player has not met. */
const TRY_NEW_EVERY = 5;

/**
 * The techniques the next “Pick for me” game may try: those without a single attempt, if it is
 * time for one. The model learns only from what the player meets, and the puzzles closest to the
 * target rarely hold anything new (technical report, section 6).
 */
export function untriedFor(games: readonly GameRecord[]): Technique[] {
  const picked = games.filter(({ choice, race }) => choice && !race).length;
  if ((picked + 1) % TRY_NEW_EVERY !== 0) return [];
  const met = new Set(attemptsOf(games).map(({ technique }) => technique));
  return TECHNIQUES.map(({ id }) => id).filter((technique) => !met.has(technique));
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
