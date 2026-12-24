/**
 * What a game taught the decision model. The model speaks before each move, sees the outcome, and
 * its surprise moves its ratings: one step of gradient descent after every move (elo.ts).
 */
import { TECHNIQUES } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import { trackPlayer } from '.';
import { attemptsInGame, attemptsOf } from './attempts';
import { DECISION_MODEL } from './decision';
import type { PlayerTracker } from './types';

/** One move, and what the model had said about it. */
export type Call = {
  cell: number;
  technique: Technique;
  /** The chance of success it gave before the move. */
  chance: number;
  /** The chance it gives the next such move, now that it has seen this one. */
  after: number;
  success: boolean;
  /** It had thought the other outcome the likelier one. */
  surprise: boolean;
};

/** The moves of one kind in the game, and the chance it gives such a move before and after it. */
export type Change = {
  technique: Technique;
  moves: number;
  successes: number;
  /** So many successes it had expected, and so far off luck alone can be: a standard deviation. */
  expected: number;
  luck: number;
  from: number;
  to: number;
};

export type Lesson = {
  calls: Call[];
  /** How many of them had the outcome it had thought the likelier one. */
  right: number;
  /** One for every technique the player met in this game, easiest first. */
  kinds: Change[];
};

/** `before`: the games played before this one. */
export function lessonOf(before: readonly GameRecord[], game: GameRecord): Lesson {
  const tracker = trackPlayer(DECISION_MODEL, before);
  const moves = attemptsInGame(game);
  const met = TECHNIQUES.map(({ id }) => id).filter((id) =>
    moves.some(({ technique }) => technique === id),
  );
  const chances = () => met.map((technique) => tracker.predict({ technique }));

  const from = chances();
  const calls = moves.map(({ cell, technique, success }): Call => {
    const chance = tracker.predict({ technique });
    tracker.observe({ technique, success });
    const after = tracker.predict({ technique });
    return { cell, technique, chance, after, success, surprise: chance > 0.5 !== success };
  });
  const to = chances();

  const kinds = met.map((technique, i) => {
    const own = calls.filter((call) => call.technique === technique);
    const successes = own.filter(({ success }) => success).length;
    const expected = own.reduce((sum, { chance }) => sum + chance, 0);
    const luck = Math.sqrt(own.reduce((sum, { chance }) => sum + chance * (1 - chance), 0));
    return { technique, moves: own.length, successes, expected, luck, from: from[i]!, to: to[i]! };
  });
  return { calls, right: calls.filter((call) => !call.surprise).length, kinds };
}

/** Whole percents, as the player reads them. */
const percent = (chance: number) => Math.round(chance * 100);
/** By how many percents it changed its mind. */
export const shiftOf = ({ from, to }: Pick<Change, 'from' | 'to'>): number =>
  percent(to) - percent(from);

/** The kinds of moves worth a note: first those that surprised it, then those on which it changed
 *  its mind. A surprise can leave no trace, when the other moves of its kind made up for it. */
export function notesOf({ kinds, calls }: Lesson): Change[] {
  const surprised = new Set(calls.filter((call) => call.surprise).map((call) => call.technique));
  const weight = (change: Change) =>
    Math.abs(change.to - change.from) + (surprised.has(change.technique) ? 1 : 0);
  return kinds
    .filter((change) => shiftOf(change) !== 0 || surprised.has(change.technique))
    .sort((a, b) => weight(b) - weight(a));
}

/** What the model thinks of the player's skill with one technique, and how it came to think so. */
export type Skill = {
  technique: Technique;
  /** The chance it gives the next move. */
  chance: number;
  /** The outcome of every move so far. */
  outcomes: boolean[];
  /** The chance it gave before each of them, and last the current one. */
  beliefs: number[];
  /** How many of the moves are from the latest game, and the chance it gave before that game. */
  latest: number;
  before: number;
};

/** All techniques, easiest first. */
export function skillsOf(games: readonly GameRecord[]): Skill[] {
  const tracker: PlayerTracker = DECISION_MODEL.startPlayer();
  const skills = TECHNIQUES.map(({ id: technique }): Skill => {
    const chance = tracker.predict({ technique });
    return { technique, chance, outcomes: [], beliefs: [], latest: 0, before: chance };
  });
  const chanceOf = ({ technique }: Skill) => tracker.predict({ technique });

  const attempts = attemptsOf(games);
  const latest = attempts.at(-1)?.game;
  const start = attempts.findIndex(({ game }) => game === latest);
  attempts.forEach(({ technique, success }, i) => {
    if (i === start) for (const skill of skills) skill.before = chanceOf(skill);
    const skill = skills.find((one) => one.technique === technique)!;
    skill.beliefs.push(chanceOf(skill));
    skill.outcomes.push(success);
    if (i >= start) skill.latest++;
    tracker.observe({ technique, success });
  });
  for (const skill of skills) {
    skill.chance = chanceOf(skill);
    skill.beliefs.push(skill.chance);
  }
  return skills;
}
