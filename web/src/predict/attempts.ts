/**
 * Turns the event log into the attempts the models read.
 * The counting rules are the same as in ml/src/sudoku_ml/event_log.py; both are tested on
 * shared/counting-rules-sample.json:
 * - A cell counts at most once per game; the first digit or hint decides.
 * - A hint taken before the digit counts as a failure.
 * - Cells whose technique the engine does not know are skipped.
 */
import { hardestOf } from '../engine/techniques';
import type { GameRecord } from '../game/events';
import type { Attempt } from './types';

/** An attempt and its place in the log. */
export type LoggedAttempt = Attempt & { game: string; cell: number; t: number };

export function attemptsInGame({ id, events }: GameRecord): LoggedAttempt[] {
  const attempts: LoggedAttempt[] = [];
  const decided = new Set<number>();
  for (const event of events) {
    if ((event.type !== 'place' && event.type !== 'hint') || decided.has(event.cell)) continue;
    const { cell, t } = event;
    decided.add(cell);
    if (event.type === 'hint') {
      attempts.push({
        technique: hardestOf(event.techniques),
        success: false,
        game: id,
        cell,
        t,
      });
    } else if (event.technique !== null) {
      attempts.push({ technique: event.technique, success: event.correct, game: id, cell, t });
    }
  }
  return attempts;
}

/** The attempts of all games, in the order the games started. */
export const attemptsOf = (games: readonly GameRecord[]): LoggedAttempt[] =>
  [...games].sort((a, b) => a.startedAt.localeCompare(b.startedAt)).flatMap(attemptsInGame);
