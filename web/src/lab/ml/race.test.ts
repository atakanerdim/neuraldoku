import { describe, expect, test } from 'vitest';
import { meanLoss } from './network';
import {
  advanceRace,
  createRace,
  MAX_STEPS,
  RACE_COUNT,
  raceFinished,
  sgdLimit,
  surfaceLoss,
  type Race,
  type RaceConfig,
} from './race';

const base: RaceConfig = {
  scaled: false,
  learningRate: 0.03,
  momentum: 0.9,
  batchSize: RACE_COUNT,
  seed: 1,
};

function finish(config: RaceConfig): Race {
  let race = createRace(config);
  while (!raceFinished(race)) race = advanceRace(race);
  return race;
}

const excess = (race: Race, id: string) => {
  const racer = race.racers.find((r) => r.id === id)!;
  return surfaceLoss(race.surface, racer.path.at(-1)!) - race.surface.minimum;
};

test.each([true, false])("the map's loss equals the true loss (scaled: %s)", (scaled) => {
  const { surface, inputs, targets } = createRace({ ...base, scaled });
  const all = targets.map((_, i) => i);
  for (const point of [surface.best, [0, 0], [3, -2]] as const) {
    const network = {
      sizes: [1, 1],
      activation: 'tanh' as const,
      params: Float64Array.from(point),
    };
    const actual = meanLoss(network, 'regression', inputs, targets, all);
    expect(surfaceLoss(surface, point)).toBeCloseTo(actual, 8);
  }
});

test('the best point is close to the rule that generated the data', () => {
  const { best } = createRace(base).surface;
  expect(Math.abs(best[0] - 2.5)).toBeLessThan(0.3);
  expect(Math.abs(best[1] - 4)).toBeLessThan(0.8);
});

describe('stability limit of SGD', () => {
  const limit = sgdLimit(createRace(base).surface);

  test('converges just below the limit', () => {
    const race = finish({ ...base, learningRate: 0.95 * limit });
    expect(excess(race, 'sgd')).toBeLessThan(0.1);
  });

  test('moves away just above the limit', () => {
    const race = finish({ ...base, learningRate: 1.05 * limit });
    expect(excess(race, 'sgd')).toBeGreaterThan(excess(createRace(base), 'sgd'));
  });
});

test('scaling makes the valley round', () => {
  const [large, small] = createRace({ ...base, scaled: true }).surface.eigenvalues;
  expect(large / small).toBeCloseTo(1, 8);
  const raw = createRace(base).surface.eigenvalues;
  expect(raw[0] / raw[1]).toBeGreaterThan(20);
});

test('with the default settings every optimizer gets close to the bottom', () => {
  const race = finish(base);
  expect(race.step).toBe(MAX_STEPS);
  const start = excess(createRace(base), 'sgd');
  for (const { id } of race.racers) expect(excess(race, id) / start).toBeLessThan(0.01);
});
