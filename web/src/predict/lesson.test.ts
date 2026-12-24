import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import { TECHNIQUES } from '../engine/techniques';
import type { Chances } from '../engine/choose';
import type { GameRecord } from '../game/events';
import { newRecord } from '../game/state';
import { attemptsOf } from './attempts';
import { chancesFor } from './decision';
import { playGhost } from './ghost';
import { lessonOf, notesOf, shiftOf, skillsOf } from './lesson';

/** Games of a player who gets each technique right with the given chance. */
function gamesOf(chance: number, count: number): GameRecord[] {
  const chances = Object.fromEntries(TECHNIQUES.map(({ id }) => [id, chance])) as Chances;
  return Array.from({ length: count }, (_, i) => {
    const puzzle = generate(i % 2 === 0 ? 'medium' : 'easy-plus', i + 1);
    const startedAt = new Date(i * 86_400_000);
    const record = newRecord(puzzle, { id: `game-${i}`, player: 'player', startedAt });
    const level = { pace: { slowness: 1, moves: 0 }, chances };
    return { ...record, events: playGhost(record, level, i) };
  });
}

const [first, second] = gamesOf(0.6, 2) as [GameRecord, GameRecord];

test('a lesson starts where the last one ended, and ends where the decision model stands', () => {
  const before = chancesFor([first]);
  const after = chancesFor([first, second]);
  const { calls, kinds } = lessonOf([first], second);
  const attempts = attemptsOf([second]);
  expect(calls).toHaveLength(attempts.length);
  expect(calls[0]!.chance).toBeCloseTo(before[calls[0]!.technique]);
  expect(new Set(kinds.map(({ technique }) => technique))).toEqual(
    new Set(attempts.map(({ technique }) => technique)),
  );
  for (const { technique, moves, successes, from, to } of kinds) {
    expect(from).toBeCloseTo(before[technique]);
    expect(to).toBeCloseTo(after[technique]);
    const own = attempts.filter((attempt) => attempt.technique === technique);
    expect(moves).toBe(own.length);
    expect(successes).toBe(own.filter(({ success }) => success).length);
  }
});

test('between two moves of a kind the chance only moves with what the first one showed', () => {
  const { calls, kinds } = lessonOf([first], second);
  for (const { chance, after, success } of calls)
    expect(Math.sign(after - chance)).toBe(success ? 1 : -1);
  // The last word about a kind is the chance it ends with, unless another kind moved it since.
  const last = calls.at(-1)!;
  expect(last.after).toBeCloseTo(kinds.find((kind) => kind.technique === last.technique)!.to);
  for (const { technique, expected, luck, moves } of kinds) {
    const chances = calls.filter((call) => call.technique === technique).map((call) => call.chance);
    expect(expected).toBeCloseTo(chances.reduce((sum, chance) => sum + chance, 0));
    expect(luck).toBeLessThanOrEqual(Math.sqrt(moves) / 2);
  }
});

test('a surprise is an outcome it had thought the less likely one', () => {
  const { calls, right } = lessonOf([], first);
  for (const { chance, success, surprise } of calls)
    expect(surprise).toBe(success ? chance <= 0.5 : chance > 0.5);
  expect(right).toBe(calls.filter(({ surprise }) => !surprise).length);
  expect(right).toBeLessThan(calls.length);
});

test('a note is about a surprise or a change of a percent, surprises first', () => {
  const lesson = lessonOf([first], second);
  const surprised = (technique: string) =>
    lesson.calls.some((call) => call.surprise && call.technique === technique);
  const notes = notesOf(lesson);
  for (const kind of lesson.kinds)
    expect(notes.includes(kind)).toBe(shiftOf(kind) !== 0 || surprised(kind.technique));

  const order = notes.map(({ technique }) => surprised(technique));
  expect(order).toEqual([...order].sort((a, b) => Number(b) - Number(a)));
  for (const group of [true, false]) {
    const sizes = notes
      .filter(({ technique }) => surprised(technique) === group)
      .map(({ from, to }) => Math.abs(to - from));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  }
});

test('a game without a move teaches nothing', () => {
  expect(lessonOf([first], { ...second, events: [] })).toEqual({
    calls: [],
    right: 0,
    kinds: [],
  });
});

test('the skills hold every move, and a belief before each of them and after the last', () => {
  const games = [first, second];
  const skills = skillsOf(games);
  expect(skills.map(({ technique }) => technique)).toEqual(TECHNIQUES.map(({ id }) => id));
  expect(skills.flatMap(({ outcomes }) => outcomes)).toHaveLength(attemptsOf(games).length);
  const now = chancesFor(games);
  for (const { technique, chance, outcomes, beliefs } of skills) {
    expect(chance).toBe(now[technique]);
    expect(beliefs).toHaveLength(outcomes.length + 1);
    expect(beliefs.at(-1)).toBe(chance);
  }
});

test('the skills tell what the latest game changed, as its lesson does', () => {
  const { kinds } = lessonOf([first], second);
  const before = chancesFor([first]);
  // The order of the records does not matter, only when the games were played.
  for (const skill of skillsOf([second, first])) {
    const change = kinds.find(({ technique }) => technique === skill.technique);
    expect(skill.latest).toBe(change?.moves ?? 0);
    expect(skill.before).toBe(before[skill.technique]);
    if (change) expect([skill.before, skill.chance]).toEqual([change.from, change.to]);
  }
  // A game without a move is no news.
  const later = { ...second, id: 'later', startedAt: '2030-01-01T00:00:00.000Z', events: [] };
  expect(skillsOf([first, second, later])).toEqual(skillsOf([first, second]));
});
