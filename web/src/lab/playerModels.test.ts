import { describe, expect, test } from 'vitest';
import { TECHNIQUES } from '../engine/techniques';
import { MODELS } from '../predict';
import { logLoss } from '../profile/analysis';
import {
  beforeLearning,
  beliefs,
  CASE_TECHNIQUE,
  CASES,
  gameSettings,
  MAX_RESULTS,
  OWN_RESULTS,
  mostTelling,
  otherTechnique,
  parseResults,
  predictions,
  resultsWith,
  type OpenModel,
  type Settings,
} from './playerModels';

const GAME = gameSettings(CASE_TECHNIQUE);
const after = (model: OpenModel, results: string, changes: Partial<Settings> = {}) =>
  beliefs(model, CASE_TECHNIQUE, { ...GAME, ...changes }, parseResults(results)).at(-1)!;

describe.each(['markov', 'bkt', 'elo'] as const)('%s', (id) => {
  test('with the game’s settings, it is the game’s own model', () => {
    const results = parseResults('+-++--+');
    for (const { id: technique } of TECHNIQUES) {
      const tracker = MODELS[id].startPlayer();
      const expected = [tracker.predict({ technique })];
      for (const success of results) {
        tracker.observe({ technique, success });
        expected.push(tracker.predict({ technique }));
      }
      const ours = beliefs(id, technique, gameSettings(technique), results);
      expect(ours.map(({ chance }) => chance)).toEqual(expected);
    }
  });
});

test('hidden Markov: one miss, worked out by hand', () => {
  const settings = { ...GAME, known: 0.5, learn: 0.2, slip: 0.1, guess: 0.3 };
  const [start, end] = beliefs('bkt', CASE_TECHNIQUE, settings, [false]);
  expect(start!.chance).toBeCloseTo(0.5 * 0.9 + 0.5 * 0.3, 10);
  // Bayes: 0.5 · 0.1 / (0.5 · 0.1 + 0.5 · 0.7) = 0.125; learning: 0.125 + 0.875 · 0.2 = 0.3.
  expect(end!.known).toBeCloseTo(0.3, 10);
  expect(beforeLearning(end!.known!, settings.learn)).toBeCloseTo(0.125, 10);
});

test('hidden Markov: with slip and guess at one half, results say nothing', () => {
  const settings = { slip: 0.5, guess: 0.5, learn: 0 };
  expect(after('bkt', '+++', settings).known).toBeCloseTo(GAME.known, 10);
  expect(after('bkt', '---', settings).known).toBeCloseTo(GAME.known, 10);
});

test('only Elo carries success over to another technique', () => {
  const change = (model: OpenModel) =>
    after(model, '++++++').otherChance - after(model, '').otherChance;
  expect(change('markov')).toBe(0);
  expect(change('bkt')).toBe(0);
  expect(change('elo')).toBeGreaterThan(0.05);
  expect(otherTechnique('x-wing')).not.toBe('x-wing');
});

test('the player’s own results: the latest ones, and the technique with the most misses', () => {
  const attempts = [
    ...Array.from({ length: 50 }, (_, i) => ({
      technique: 'hidden-single' as const,
      success: i !== 49,
    })),
    { technique: 'naked-pair' as const, success: false },
    { technique: 'naked-pair' as const, success: false },
  ];
  expect(resultsWith(attempts, 'hidden-single')).toHaveLength(OWN_RESULTS);
  expect(OWN_RESULTS).toBeLessThan(MAX_RESULTS);
  expect(resultsWith(attempts, 'hidden-single').at(-1)).toBe(false);
  expect(mostTelling(attempts)).toBe('naked-pair');
  expect(mostTelling(attempts.slice(0, 49))).toBeNull();
  expect(mostTelling([])).toBeNull();
});

describe('what the ready-made cases show', () => {
  const caseOf = (id: string) => {
    const { model, results, changes } = CASES.find((c) => c.id === id)!;
    const path = (of: OpenModel, extra: Partial<Settings>) =>
      beliefs(of, CASE_TECHNIQUE, { ...GAME, ...extra }, results);
    return { model, results, changes, path };
  };

  test('one slip: Markov drops by far the most, hidden Markov the least', () => {
    const { path } = caseOf('slip');
    const drop = (model: OpenModel) => {
      const [before, end] = path(model, {}).slice(-2);
      return before!.chance - end!.chance;
    };
    expect(drop('markov')).toBeGreaterThan(0.4);
    expect(drop('elo')).toBeLessThan(0.15);
    expect(drop('bkt')).toBeLessThan(0.01);
  });

  test('lucky guess: the success proves less when guessing is easy', () => {
    const { changes, path } = caseOf('guess');
    const rise = (extra: Partial<Settings>) => {
      const [before, end] = path('bkt', extra).slice(-2);
      return end!.known! - before!.known!;
    };
    expect(rise(changes)).toBeGreaterThan(0);
    expect(rise(changes)).toBeLessThan(0.75 * rise({}));
  });

  test('nobody ever learns: changing its mind takes many more successes', () => {
    const { results, changes, path } = caseOf('learn');
    const misses = results.indexOf(true);
    const needed = (extra: Partial<Settings>) =>
      path('bkt', extra)
        .slice(misses)
        .findIndex(({ known }) => known! > 0.5);
    expect(needed({})).toBe(2);
    expect(needed(changes)).toBe(11);
  });

  test('overreacting: on alternating results, larger steps predict worse', () => {
    const { results, changes } = caseOf('step');
    const loss = (extra: Partial<Settings>) =>
      logLoss(predictions('elo', CASE_TECHNIQUE, { ...GAME, ...extra }, results));
    expect(loss(changes)).toBeGreaterThan(loss({}) + 0.1);
  });
});
