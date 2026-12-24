import type { ReactNode } from 'react';
import type { Technique } from '../../engine/techniques';
import type { GameRecord } from '../../game/events';
import { formatNumber } from '../format';
import { MODELS, trackPlayer } from '../../predict';
import { STARTING_PARAMETERS } from '../../predict/parameters';
import type { Previous } from '../../predict/markov';
import { formatPercent, TECHNIQUE_NAMES } from '../../ui/labels';
import { capital, usePerson } from '../../profile/text';
import type { Person } from '../../profile/text';
import { MINDS } from './minds';
import type { MindId } from './minds';

type View = {
  explanation: ReactNode;
  columns: string[];
  cells: (technique: Technique) => string[];
};

const LAST: Record<Previous, string> = { first: 'none', failure: 'miss', success: 'success' };

/** The selected model's current inner state, read from its own tracker. */
function viewOf(modelId: MindId, games: readonly GameRecord[], { they, their }: Person): View {
  const { baseline, markov, bkt, elo } = STARTING_PARAMETERS;
  switch (modelId) {
    case 'baseline':
      return {
        explanation: `Every technique has a fixed success chance. ${capital(their)} results do not change it.`,
        columns: ['Fixed chance'],
        cells: (t) => [formatPercent(baseline.techniques[t] ?? baseline.overall)],
      };
    case 'markov': {
      const tracker = trackPlayer(MODELS.markov, games);
      return {
        explanation: `The state of the chain is ${their} last result with this technique. The next chance depends only on that state; anything older is forgotten.`,
        columns: ['Last result', 'After a miss', 'After a success'],
        cells: (t) => {
          const rates = { ...markov.overall, ...markov.techniques[t] };
          return [
            LAST[tracker.last.get(t) ?? 'first'],
            formatPercent(rates.failure),
            formatPercent(rates.success),
          ];
        },
      };
    }
    case 'bkt': {
      const tracker = trackPlayer(MODELS.bkt, games);
      return {
        explanation: (
          <>
            Hidden state: {they} either know the technique or {they} do not. It is updated with
            Bayes’ rule after every result. P(success) = P(known) · (1 − slip) + P(not known) ·
            guess.
          </>
        ),
        columns: ['P(known)', 'Learn', 'Slip', 'Guess'],
        cells: (t) => {
          const { learn, slip, guess } = bkt.techniques[t] ?? bkt.overall;
          return [tracker.knownProbability(t), learn, slip, guess].map(formatPercent);
        },
      };
    }
    case 'elo': {
      const tracker = trackPlayer(MODELS.elo, games);
      return {
        explanation: (
          <>
            P(success) = sigmoid(overall skill + technique skill − difficulty). {capital(their)}{' '}
            overall skill is now {formatNumber(tracker.ability)}; a new player starts at 0. A
            surprising result moves the ratings a lot, an expected one only a little.{' '}
            <a href="#lab">Its map of you</a> shows these ratings, averaged over quick and over
            tricky moves.
          </>
        ),
        columns: ['Technique skill', 'Difficulty'],
        cells: (t) => [
          formatNumber(tracker.skill(t)),
          formatNumber(elo.difficulty[t] ?? elo.usualDifficulty),
        ],
      };
    }
  }
}

type Props = {
  modelId: MindId;
  games: readonly GameRecord[];
  rows: readonly { technique: Technique }[];
  /** Null while there are too few moves to judge it by. */
  loss: string | null;
};

export function ModelDetails({ modelId, games, rows, loss }: Props) {
  const person = usePerson();
  const { explanation, columns, cells } = viewOf(modelId, games, person);
  return (
    <details>
      <summary>The details of {MINDS[modelId].name}</summary>
      <p>{explanation}</p>
      <div className="table-wrap" role="group" aria-label="Model details table" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th scope="col">Technique</th>
              {columns.map((column) => (
                <th key={column} scope="col" className="number">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ technique }) => (
              <tr key={technique}>
                <th scope="row">{TECHNIQUE_NAMES[technique]}</th>
                {cells(technique).map((value, i) => (
                  <td key={columns[i]} className="number">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {loss && (
        <p>
          Its mean log loss is {loss}, and its score is e to the power of minus that. Lower loss is
          better.
        </p>
      )}
      {STARTING_PARAMETERS.source === 'assumed' && (
        <p>
          The models’ starting values were chosen by hand, not learned from player data. So some of
          the misses in {person.their} first games come from those values, not from {person.them}.
        </p>
      )}
      <p>
        A bar is the 95% range of the success count, built from the chance the model gave each move
        (Poisson binomial). With ten kinds of moves side by side, a tile can fall outside its bar by
        luck now and then even when the model is right.
      </p>
    </details>
  );
}
