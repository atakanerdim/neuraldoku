import { expect, test } from 'vitest';
import eventLog from '../../../shared/event-log-sample.json';
import modelSample from '../../../shared/player-models-sample.json';
import { createModels, MODELS, predictionsFor } from '.';
import { TECHNIQUES } from '../engine/techniques';
import type { LogExport } from '../game/events';
import { attemptsOf } from './attempts';
import type { ModelParameters } from './parameters';
import type { Attempt, ModelId } from './types';

/** Written by ml/tests/test_web_sample.py. */
const sample = modelSample as {
  parameters: ModelParameters;
  attemptsFromLog: number;
  attempts: Attempt[];
  predictions: Record<ModelId, number[]>;
};

test('attempts read from the log match Python', () => {
  const { games } = eventLog as LogExport;
  const attempts = attemptsOf([...games].reverse());
  expect(attempts.map(({ technique, success }) => ({ technique, success }))).toEqual(
    sample.attempts.slice(0, sample.attemptsFromLog),
  );
});

test.each(Object.values(createModels(sample.parameters)))(
  '$name gives the same chances as Python',
  (model) => {
    const expected = sample.predictions[model.id];
    const ours = predictionsFor(model, sample.attempts).map(({ chance }) => chance);
    expect(ours).toHaveLength(expected.length);
    ours.forEach((chance, i) => expect(chance).toBeCloseTo(expected[i]!, 10));
  },
);

test('with the starting parameters, all models give a new player the same chances', () => {
  const [first, ...others] = Object.values(MODELS).map((model) => {
    const tracker = model.startPlayer();
    return TECHNIQUES.map(({ id }) => tracker.predict({ technique: id }));
  });
  for (const chances of others)
    chances.forEach((chance, i) => expect(chance).toBeCloseTo(first![i]!, 10));
});
