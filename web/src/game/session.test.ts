import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import type { GameRecord } from './events';
import { GameSession } from './session';
import { newRecord } from './state';

const puzzle = generate('hard', 2);
const cell = puzzle.givens.indexOf(0);
const correct = puzzle.solution[cell]!;
const wrong = (correct % 9) + 1;

function start(record?: GameRecord) {
  let time = 1000;
  const saved: GameRecord[] = [];
  const fresh = newRecord(puzzle, { id: 'game', player: 'player', startedAt: new Date(0) });
  const session = new GameSession(
    record ?? fresh,
    (r) => saved.push(r),
    () => time,
  );
  return { session, saved, wait: (ms: number) => (time += ms) };
}

test('paused time does not count', () => {
  const { session, wait } = start();
  wait(3000);
  session.pause();
  wait(60_000);
  expect(session.elapsed()).toBe(3000);
  session.act({ type: 'digit', cell, digit: correct });
  expect(session.state.values[cell]).toBe(0);
  session.resume();
  wait(500);
  session.act({ type: 'digit', cell, digit: correct });
  expect(session.record.events.at(-1)).toMatchObject({ type: 'place', t: 3500 });
});

test('time in which the device slept does not count, and the game waits', () => {
  for (const first of ['tick', 'move'] as const) {
    const { session, wait } = start();
    for (let second = 0; second < 40; second++) {
      wait(1000);
      session.tick();
    }
    wait(8 * 3_600_000);
    if (first === 'move') session.act({ type: 'digit', cell, digit: correct });
    session.tick();
    expect(session.record.events.at(-1)).toMatchObject({
      type: first === 'move' ? 'place' : 'pause',
      t: 40_000,
    });
  }
});

test('a game closed without pausing reopens paused, at the time of the last move', () => {
  const first = start();
  first.wait(2000);
  first.session.act({ type: 'digit', cell, digit: correct });
  first.wait(9999);

  const { session } = start(first.saved.at(-1));
  expect(session.state.status).toBe('paused');
  expect(session.elapsed()).toBe(2000);
  expect(session.state.values[cell]).toBe(correct);
});

test('every event is saved and reported to the screen', () => {
  const { session, saved } = start();
  let calls = 0;
  const stop = session.subscribe(() => calls++);
  session.act({ type: 'note', cell, digit: 1 });
  session.act({ type: 'undo' });
  session.act({ type: 'undo' });
  stop();
  expect(calls).toBe(2);
  expect(saved.at(-1)!.events.map((e) => e.type)).toEqual(['note', 'undo']);
});

test('a hint first shows wrong digits; with none, the steps to a right digit', () => {
  const { session } = start();
  session.act({ type: 'digit', cell, digit: wrong });
  expect(session.help()).toEqual({ kind: 'wrong', cells: [cell] });
  session.act({ type: 'undo' });

  const help = session.help();
  if (help?.kind !== 'steps') throw new Error('expected steps');
  const { placement } = help.steps.at(-1)!;
  expect(puzzle.solution[placement!.cell]).toBe(placement!.digit);
  expect(session.record.events.at(-1)).toMatchObject({ type: 'hint', ...placement });
  expect(session.state.hints).toBe(2);
});

test('each further stage of a hint is logged once, and the next hint starts over', () => {
  const { session } = start();
  session.reveal(1, 0, 'why');
  expect(session.record.events).toEqual([]);
  session.help();
  session.reveal(1, 0, 'why');
  session.reveal(0, 0, 'where');
  session.reveal(1, 0, 'why');
  session.reveal(2, 0, 'digit');
  session.help();
  session.reveal(1, 0, 'why');
  expect(
    session.record.events.map((e) => (e.type === 'hint' || e.type === 'reveal') && e.stage),
  ).toEqual(['where', 'why', 'digit', 'where', 'why']);
  expect(session.state.hints).toBe(2);
});
