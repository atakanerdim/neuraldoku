/**
 * The player's own moves as training data. Which digits count follows predict/attempts.ts (the
 * first digit in a cell, no hint before it), so the lab and the player models read the same log.
 */
import { TECHNIQUES } from '../../engine/techniques';
import type { GameRecord } from '../../game/events';
import { replay, apply } from '../../game/state';
import { attemptsInGame } from '../../predict/attempts';
import { isQuick } from '../land/land';
import { LABEL_SCALE, scaled, TRAIN_COUNT, VALIDATION_COUNT } from './data';
import type { Dataset, Scale } from './data';
import type { Task } from './network';
import { shuffledIndices } from './random';

/** One digit the player placed without help, and what was known just before it. */
export interface Move {
  game: string;
  /** Active time since the previous digit. */
  seconds: number;
  /** Empty cells on the board before the move. */
  empty: number;
  /** Position of the needed technique in the engine's list: 0 is the easiest. */
  difficulty: number;
  mistake: boolean;
}

/** Two digits within the same instant would have an infinitely small logarithm. */
const SHORTEST_SECONDS = 0.5;

/**
 * Left out: the first digit (its time goes to reading the board) and the first digit after a
 * hint, a check or a hint offer (it was not played unaided).
 */
export function movesInGame(record: GameRecord): Move[] {
  const attempts = new Map(attemptsInGame(record).map((attempt) => [attempt.cell, attempt]));
  const moves: Move[] = [];
  let state = replay({ ...record, events: [] });
  let from: number | null = null;
  for (const event of record.events) {
    if (event.type === 'hint' || event.type === 'check' || event.type === 'offer') from = null;
    if (event.type === 'place') {
      const attempt = attempts.get(event.cell);
      if (from !== null && attempt?.t === event.t) {
        moves.push({
          game: record.id,
          seconds: Math.max((event.t - from) / 1000, SHORTEST_SECONDS),
          empty: state.values.filter((digit) => digit === 0).length,
          difficulty: TECHNIQUES.findIndex(({ id }) => id === attempt.technique),
          mistake: !attempt.success,
        });
      }
      from = event.t;
    }
    state = apply(state, event);
  }
  return moves;
}

/** The latest moves, oldest first; as many as there are generated examples. */
export const latestMoves = (games: readonly GameRecord[]): Move[] =>
  [...games]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .flatMap(movesInGame)
    .slice(-(TRAIN_COUNT + VALIDATION_COUNT));

export const MIN_MOVES = 50;
/** Without a few mistakes (and a few clean moves) there is nothing to tell apart. */
export const MIN_PER_CLASS = 5;

export interface Shortage {
  what: 'moves' | 'mistakes' | 'clean moves';
  have: number;
  need: number;
}

/** What is still missing before the player's moves can train this task; null if nothing is. */
export function shortage(moves: readonly Move[], task: Task): Shortage | null {
  if (moves.length < MIN_MOVES) return { what: 'moves', have: moves.length, need: MIN_MOVES };
  if (task === 'regression') return null;
  const mistakes = moves.filter((move) => move.mistake).length;
  const clean = moves.length - mistakes;
  if (mistakes < MIN_PER_CLASS) return { what: 'mistakes', have: mistakes, need: MIN_PER_CLASS };
  if (clean < MIN_PER_CLASS) return { what: 'clean moves', have: clean, need: MIN_PER_CLASS };
  return null;
}

/** Scale of the training examples only: validation data must not leak into what the model sees. */
function scaleOf(values: readonly number[]): Scale {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  // If every example has the same value (only hidden singles, say), it is just shifted to 0.
  return { mean, deviation: Math.sqrt(variance) || 1 };
}

const VALIDATION_SHARE = VALIDATION_COUNT / (TRAIN_COUNT + VALIDATION_COUNT);

/** Mistakes are rare, so for classification each class is split on its own. */
function split(targets: readonly number[], task: Task, seed: number) {
  const all = targets.map((_, n) => n);
  const groups =
    task === 'regression' ? [all] : [0, 1].map((label) => all.filter((n) => targets[n] === label));
  const parts = groups.map((group) => {
    const order = shuffledIndices(group.length, seed, 0).map((i) => group[i]!);
    const cut = Math.round(group.length * VALIDATION_SHARE);
    return { validation: order.slice(0, cut), train: order.slice(cut) };
  });
  return {
    train: parts.flatMap((part) => part.train),
    validation: parts.flatMap((part) => part.validation),
  };
}

/** A move that needs more than looking at one cell, one row, one column or one box. */
export const isTricky = ({ difficulty }: Move) => !isQuick(TECHNIQUES[difficulty]!.id);

/**
 * Regression: empty cells and tricky or not → time. Classification: difficulty and pace → mistake.
 * Times are used as logarithms, because a few long thinks would otherwise outweigh everything
 * else; pace is the negative logarithm, so that a larger value is faster.
 */
export function gameDataset(moves: readonly Move[], task: Task, seed: number): Dataset {
  const raw = moves.map((move) => {
    const { empty, difficulty, seconds, mistake } = move;
    return task === 'regression'
      ? { inputs: [empty, Number(isTricky(move))], target: Math.log(seconds) }
      : { inputs: [difficulty, -Math.log(seconds)], target: mistake ? 1 : 0 };
  });
  const rawTargets = raw.map((r) => r.target);
  const parts = split(rawTargets, task, seed);
  const inputScales = raw[0]!.inputs.map((_, i) =>
    scaleOf(parts.train.map((n) => raw[n]!.inputs[i]!)),
  );
  const targetScale =
    task === 'regression' ? scaleOf(parts.train.map((n) => rawTargets[n]!)) : LABEL_SCALE;
  return {
    task,
    source: 'game',
    inputs: raw.map((r) => r.inputs.map((value, i) => scaled(inputScales[i]!, value))),
    inputScales,
    targets: rawTargets.map((target) => scaled(targetScale, target)),
    targetScale,
    ...parts,
  };
}
