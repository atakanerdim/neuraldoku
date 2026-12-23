import { useState } from 'react';
import {
  BATCH_HINT,
  LEARNING_RATE_HINT,
  LEARNING_RATES,
  MOMENTA,
  MOMENTUM_HINT,
  OPTIMIZER_LABELS,
  Select,
  StepSlider,
} from './controls';
import { formatNumber } from './format';
import styles from './Lab.module.css';
import type { OptimizerId } from './ml/optimizers';
import {
  advanceRace,
  createRace,
  MAX_STEPS,
  RACE_COUNT,
  raceFinished,
  RACERS,
  sgdLimit,
  surfaceLoss,
  type RaceConfig,
} from './ml/race';
import { RaceMap, RacerMark } from './RaceMap';
import { useTicker } from './useTicker';

const INITIAL: RaceConfig = {
  scaled: false,
  learningRate: 0.03,
  momentum: 0.9,
  batchSize: RACE_COUNT,
  seed: 1,
};

export function RaceSection() {
  const [race, setRace] = useState(() => createRace(INITIAL));
  const [playing, setPlaying] = useState(false);
  const [visible, setVisible] = useState<readonly OptimizerId[]>(RACERS);
  const { config, surface } = race;
  const finished = raceFinished(race);
  const active = playing && !finished;
  useTicker(active, () => setRace(advanceRace));

  const change = (patch: Partial<RaceConfig>) => setRace(createRace({ ...config, ...patch }));
  const start = () => {
    if (finished) setRace(createRace(config));
    setPlaying(true);
  };
  const limit = sgdLimit(surface);
  const [steep, flat] = surface.eigenvalues;

  return (
    <section className={styles.section} aria-labelledby="race-title">
      <h2 id="race-title">1. Who reaches the bottom of the valley first?</h2>
      <p>
        A model learns by searching for the settings that reduce its error. This one has two: how
        many minutes a hard step takes (weight) and how many minutes a puzzle takes at the least
        (bias). The closer to the center of the rings, the smaller the error. Four methods start
        from the same point.
      </p>
      <div className={styles.workspace}>
        <div className={styles.controls}>
          <StepSlider
            label="Learning rate"
            hint={LEARNING_RATE_HINT}
            value={config.learningRate}
            steps={LEARNING_RATES}
            onChange={(learningRate) => change({ learningRate })}
          />
          <StepSlider
            label="Momentum (β₁ in Adam)"
            hint={MOMENTUM_HINT}
            value={config.momentum}
            steps={MOMENTA}
            onChange={(momentum) => change({ momentum })}
          />
          <Select
            label="Batch"
            hint={BATCH_HINT}
            value={config.batchSize}
            options={[
              [1, '1 puzzle'],
              [4, '4 puzzles'],
              [16, '16 puzzles'],
              [RACE_COUNT, `All (${RACE_COUNT})`],
            ]}
            onChange={(batchSize) => change({ batchSize })}
          />
          <Select
            label="Input"
            hint="Scaling turns the long, narrow valley into a round bowl."
            value={config.scaled ? 'scaled' : 'raw'}
            options={[
              ['raw', 'Raw (narrow valley)'],
              ['scaled', 'Scaled (round bowl)'],
            ]}
            onChange={(value) => change({ scaled: value === 'scaled' })}
          />
          <div className={styles.buttons}>
            <button
              type="button"
              className="primary"
              onClick={active ? () => setPlaying(false) : start}
            >
              {active ? 'Pause' : 'Start the race'}
            </button>
            <button
              type="button"
              onClick={() => setRace(advanceRace)}
              disabled={active || finished}
            >
              1 step
            </button>
            <button type="button" onClick={() => change({})}>
              Restart
            </button>
          </div>
        </div>
        <figure className={styles.map}>
          <RaceMap race={race} visible={visible} />
        </figure>
        <div>
          <table className={styles.table}>
            <caption>
              Step {race.step} / {MAX_STEPS}
            </caption>
            <thead>
              <tr>
                <th scope="col">Method</th>
                <th scope="col">Error above the bottom</th>
              </tr>
            </thead>
            <tbody>
              {race.racers.map((racer) => (
                <tr key={racer.id}>
                  <th scope="row">
                    <label className={styles.legend}>
                      <input
                        type="checkbox"
                        checked={visible.includes(racer.id)}
                        onChange={(event) =>
                          setVisible(
                            RACERS.filter((id) =>
                              id === racer.id ? event.target.checked : visible.includes(id),
                            ),
                          )
                        }
                      />
                      <svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true">
                        <RacerMark id={racer.id} />
                      </svg>
                      {OPTIMIZER_LABELS[racer.id]}
                    </label>
                  </th>
                  <td>
                    {racer.diverged
                      ? 'Blew up'
                      : formatNumber(surfaceLoss(surface, racer.path.at(-1)!) - surface.minimum)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {config.learningRate > limit && (
            <p className={styles.warning}>
              ⚠ The learning rate is above the limit for plain SGD ({formatNumber(limit)}). Every
              step jumps higher up the opposite side of the valley.
            </p>
          )}
          <details>
            <summary>The math</summary>
            <p>
              The error is the mean squared error, a quadratic surface over the two parameters. The
              eigenvalues of its Hessian are {formatNumber(2 * steep)} and {formatNumber(2 * flat)};
              their ratio (the condition number) is {formatNumber(steep / flat)}. With the full
              batch, plain SGD converges only while the learning rate is below 2 / largest
              eigenvalue = {formatNumber(limit)}. The larger the condition number, the slower the
              flat direction; momentum and adaptive methods exist to narrow that gap.
            </p>
          </details>
        </div>
      </div>
    </section>
  );
}
