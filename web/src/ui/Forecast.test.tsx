import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { generate } from '../engine/generator';
import type { GameRecord } from '../game/events';
import { newRecord, replay } from '../game/state';
import type { Forecast } from '../predict/forecast';
import { ForecastNote, ForecastResult } from './Forecast';
import { formatMinutes } from './labels';

const MINUTE = 60_000;
const forecast: Forecast = {
  model: 'time-1',
  expected: 40 * MINUTE,
  low: 22 * MINUTE,
  high: 75 * MINUTE,
  games: 7,
  sameLevel: 3,
};

function finish(minutes: number, given?: Forecast) {
  const start = newRecord(generate('easy', 1), {
    id: 'game',
    player: 'player',
    startedAt: new Date(0),
    forecast: given,
  });
  const record: GameRecord = { ...start, events: [{ t: minutes * MINUTE, type: 'complete' }] };
  return render(<ForecastResult record={record} state={replay(record)} />);
}

test.each([
  [21, 'The time forecast was wrong: you were faster'],
  [40, 'The time forecast held'],
  [76, 'The time forecast was wrong: you took longer'],
])('after %d minutes: %s', (minutes, heading) => {
  finish(minutes, forecast);
  expect(screen.getByRole('heading')).toHaveTextContent(heading);
  const result = screen.getByRole('region', { name: 'Time forecast' });
  expect(result).toHaveTextContent('about 40 min, likely 22 min to 1 h 15 min.');
  expect(result).toHaveTextContent('7 finished games of yours, 3 of them on Easy.');
});

test('a record from before there were forecasts shows none', () => {
  expect(finish(10).container).toBeEmptyDOMElement();
});

test('the note says when a level is new to the model', () => {
  render(<ForecastNote forecast={{ ...forecast, sameLevel: 0 }} level="expert" />);
  expect(screen.getByText(/^Forecast for you/)).toHaveTextContent(
    'It has not seen you on Expert yet.',
  );
});

test('minutes are written out', () => {
  expect([5, 59, 60, 125].map((m) => formatMinutes(m * MINUTE))).toEqual([
    '5 min',
    '59 min',
    '1 h',
    '2 h 5 min',
  ]);
});
