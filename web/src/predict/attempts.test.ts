import { expect, test } from 'vitest';
import countingRules from '../../../shared/counting-rules-sample.json';
import type { GameEvent, GameRecord } from '../game/events';
import { attemptsInGame } from './attempts';
import type { Attempt } from './types';

/** Written by hand; ml/tests/test_event_log.py reads the same cases. */
const cases = countingRules as { name: string; events: GameEvent[]; attempts: Attempt[] }[];

test.each(cases)('$name', ({ events, attempts }) => {
  const counted = attemptsInGame({ id: 'game', events } as GameRecord);
  expect(counted.map(({ technique, success }) => ({ technique, success }))).toEqual(attempts);
});
