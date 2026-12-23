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
import { DEFAULT_CONFIG, EXPERIMENTS, type Experiment } from './experiments';
import { formatNumber, formatPercent } from './format';
import styles from './Lab.module.css';
import { LossChart, type PinnedRun } from './LossChart';
import { createDataset, TRAIN_COUNT, type Dataset } from './ml/data';
import { gameDataset, shortage, type Move, type Shortage } from './ml/gameData';
import type { Task } from './ml/network';
import type { OptimizerId, OptimizerSettings } from './ml/optimizers';
import {
  advanceBatch,
  advanceEpoch,
  completedEpochs,
  createRun,
  guessMetric,
  MAX_EPOCHS,
  runToEnd,
  validationMetric,
  type TrainingConfig,
  type TrainingRun,
} from './ml/training';
import { PredictionPlot } from './PredictionPlot';
import { useTicker } from './useTicker';
import { WeightHistograms } from './WeightHistograms';

const OPTIMIZER_OPTIONS = Object.entries(OPTIMIZER_LABELS) as [OptimizerId, string][];

type Source = Dataset['source'];

const TASK_TEXT: Record<Source, Record<Task, string>> = {
  synthetic: {
    regression: 'Predict how many minutes a puzzle will take, from its difficulty.',
    classification: 'Predict whether a move will be a mistake, from its difficulty and pace.',
  },
  game: {
    regression: 'Predict how long your next digit will take, from how many cells are empty.',
    classification: 'Predict whether your next digit will be wrong, from its difficulty and pace.',
  },
};

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function missingText({ what, have, need }: Shortage): string {
  return `Your own moves can be used here once there are ${need} ${what}; so far there are ${have}.`;
}

function dataText(source: Source, moves: readonly Move[], missing: Shortage | null): string {
  if (source === 'game') {
    const games = new Set(moves.map((move) => move.game)).size;
    return `Your own games: your latest ${count(moves.length, 'move')}, from ${count(games, 'game')}. Only digits you placed without help count.`;
  }
  return `Generated examples, not your games. ${missing ? missingText(missing) : ''}`.trim();
}

/** Mean error is better when low, accuracy when high. */
const beatsGuess = (run: TrainingRun) => {
  const difference = validationMetric(run) - guessMetric(run.dataset);
  return run.config.task === 'regression' ? difference < 0 : difference > 0;
};

function describe(run: TrainingRun): string | null {
  if (run.status === 'diverged') {
    return '⚠ Training blew up: every step overshot the target and landed even farther away. Lower the learning rate.';
  }
  if (completedEpochs(run) === 0) return null;
  if (run.config.init === 'zero' && run.config.hiddenLayers > 0) {
    return '⚠ Neurons in the same layer stay copies of each other: they all started from the same value and always get the same update.';
  }
  if (run.status === 'finished' && run.dataset.source === 'game' && !beatsGuess(run)) {
    return '⚠ On moves it never saw, the model does no better than a guess that ignores the inputs. These inputs may say little about you, or there are too few moves yet.';
  }
  const { trainLoss, validationLoss } = run.history.at(-1)!;
  if (run.status === 'finished' && validationLoss > 1.5 * trainLoss) {
    return '⚠ Validation loss is clearly above training loss: the model may be memorizing the training examples.';
  }
  return null;
}

/** `moves`: the player's latest moves. The lab prefers them and falls back to generated data. */
export function TrainingSection({ moves }: { moves: readonly Move[] }) {
  const newRun = (config: TrainingConfig, wanted: Source) =>
    createRun(
      config,
      wanted === 'game' && !shortage(moves, config.task)
        ? gameDataset(moves, config.task, config.seed)
        : createDataset(config.task, config.noise, config.seed),
    );
  /** What the visitor asked for; `run.dataset.source` is what they got. */
  const [wanted, setWanted] = useState<Source>('game');
  const [run, setRun] = useState(() => newRun(DEFAULT_CONFIG, 'game'));
  const [playing, setPlaying] = useState(false);
  const [pinned, setPinned] = useState<PinnedRun | null>(null);
  const [experiment, setExperiment] = useState<Experiment | null>(null);
  const { config, dataset } = run;
  const { source } = dataset;
  const missing = shortage(moves, config.task);
  const active = playing && run.status === 'running';
  useTicker(active, () => setRun(advanceEpoch));

  const change = (patch: Partial<TrainingConfig>) => {
    setRun(newRun({ ...config, ...patch }, wanted));
    setExperiment(null);
    // Once the task or the data changes, the losses are no longer comparable.
    if ('task' in patch || 'noise' in patch || 'seed' in patch) setPinned(null);
  };
  const changeSource = (next: Source) => {
    setWanted(next);
    setRun(newRun(config, next));
    setExperiment(null);
    setPinned(null);
  };
  const changeOptimizer = (patch: Partial<OptimizerSettings>) =>
    change({ optimizer: { ...config.optimizer, ...patch } });
  const start = () => {
    if (run.status !== 'running') setRun(createRun(config, dataset));
    setPlaying(true);
  };
  const startExperiment = (next: Experiment) => {
    setPinned({
      label: next.baselineLabel,
      history: runToEnd(createRun(next.baseline)).history,
    });
    setExperiment(next);
    // Their claims are tested on generated data; the player's moves may follow no such rule.
    setWanted('synthetic');
    setRun(createRun(next.config));
    setPlaying(true);
  };

  const usesMomentum = config.optimizer.id === 'momentum' || config.optimizer.id === 'adam';
  const showMetric = (value: number) =>
    config.task === 'classification'
      ? formatPercent(value)
      : `${formatNumber(value)} ${source === 'game' ? 's' : 'min'}`;
  const batches = [1, 4, 16, 64].filter((size) => size < dataset.train.length);
  const note = describe(run);

  return (
    <section className={styles.section} aria-labelledby="training-title">
      <h2 id="training-title">2. Train your own model</h2>
      <p>
        Change a setting, train again and see what happens. With the same data or split number,
        every run starts from the same examples, so any difference you see comes from the setting
        you changed.
      </p>

      <h3>Ready-made experiments</h3>
      <div className={styles.buttons}>
        {EXPERIMENTS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={experiment?.id === item.id}
            onClick={() => startExperiment(item)}
          >
            {item.title}
          </button>
        ))}
      </div>
      {experiment && (
        <p>
          {experiment.question} It runs on generated data. The dashed line is the comparison run (
          {experiment.baselineLabel}).
        </p>
      )}

      <p className={styles.notice}>{dataText(source, moves, missing)}</p>

      <div className={styles.workspace}>
        <div className={styles.controls}>
          <Select
            label="Data"
            disabled={missing !== null}
            value={source}
            options={[
              ['game', 'Your own moves'],
              ['synthetic', 'Generated'],
            ]}
            onChange={changeSource}
          />
          <Select
            label="Task"
            hint={TASK_TEXT[source][config.task]}
            value={config.task}
            options={[
              ['regression', 'Regression: time'],
              ['classification', 'Classification: mistakes'],
            ]}
            onChange={(task) => change({ task })}
          />
          <Select
            label="Optimizer"
            value={config.optimizer.id}
            options={OPTIMIZER_OPTIONS}
            onChange={(id) => changeOptimizer({ id })}
          />
          <StepSlider
            label="Learning rate"
            hint={LEARNING_RATE_HINT}
            value={config.optimizer.learningRate}
            steps={LEARNING_RATES}
            onChange={(learningRate) => changeOptimizer({ learningRate })}
          />
          <StepSlider
            label={config.optimizer.id === 'adam' ? 'Momentum (β₁)' : 'Momentum'}
            hint={MOMENTUM_HINT}
            disabled={!usesMomentum}
            value={config.optimizer.momentum}
            steps={MOMENTA}
            onChange={(momentum) => changeOptimizer({ momentum })}
          />
          <Select
            label="Batch"
            hint={BATCH_HINT}
            value={batches.includes(config.batchSize) ? config.batchSize : TRAIN_COUNT}
            options={[
              ...batches.map((size) => [size, count(size, 'example')] as const),
              [TRAIN_COUNT, `All (${dataset.train.length})`],
            ]}
            onChange={(batchSize) => change({ batchSize })}
          />
          <Select
            label="Hidden layers"
            hint="Without one, the model can draw only a straight line."
            value={config.hiddenLayers}
            options={[
              [0, 'None (linear)'],
              [1, '1 layer'],
              [2, '2 layers'],
            ]}
            onChange={(hiddenLayers) => change({ hiddenLayers })}
          />
          <Select
            label="Neurons per layer"
            disabled={config.hiddenLayers === 0}
            value={config.width}
            options={[2, 4, 8, 16].map((width) => [width, String(width)] as const)}
            onChange={(width) => change({ width })}
          />
          <Select
            label="Activation"
            disabled={config.hiddenLayers === 0}
            value={config.activation}
            options={[
              ['tanh', 'tanh'],
              ['relu', 'ReLU'],
              ['sigmoid', 'sigmoid'],
            ]}
            onChange={(activation) => change({ activation })}
          />
          <Select
            label="Initial weights"
            hint="How wide the spread is decides whether the first signal fades or overflows."
            value={config.init}
            options={[
              ['zero', 'All zero'],
              ['small', 'Very small (σ = 0.01)'],
              ['xavier', 'Xavier'],
              ['he', 'He'],
              ['large', 'Very large (σ = 3)'],
            ]}
            onChange={(init) => change({ init })}
          />
          <StepSlider
            label="Noise in the data"
            hint={
              source === 'game'
                ? 'Only for generated data. Your moves bring their own.'
                : 'Randomness that follows no rule. No model can predict it.'
            }
            disabled={source === 'game'}
            value={config.noise}
            steps={[0, 0.1, 0.3, 0.6, 1]}
            onChange={(noise) => change({ noise })}
          />
        </div>

        <div className={styles.results}>
          <div className={styles.buttons}>
            <button
              type="button"
              className="primary"
              onClick={active ? () => setPlaying(false) : start}
            >
              {active ? 'Pause' : 'Train'}
            </button>
            <button
              type="button"
              onClick={() => setRun(advanceBatch)}
              disabled={active || run.status !== 'running'}
            >
              1 batch
            </button>
            <button
              type="button"
              onClick={() => setRun(advanceEpoch)}
              disabled={active || run.status !== 'running'}
            >
              1 epoch
            </button>
            <button type="button" onClick={() => setRun(createRun(config, dataset))}>
              Restart
            </button>
            <button type="button" onClick={() => change({ seed: config.seed + 1 })}>
              {source === 'game' ? 'New split' : 'New data'} (no. {config.seed})
            </button>
            {pinned ? (
              <button type="button" onClick={() => setPinned(null)}>
                Unpin
              </button>
            ) : (
              <button
                type="button"
                disabled={completedEpochs(run) === 0}
                onClick={() =>
                  setPinned({
                    label: `${OPTIMIZER_LABELS[config.optimizer.id]}, ${formatNumber(config.optimizer.learningRate)}`,
                    history: run.history,
                  })
                }
              >
                Pin for comparison
              </button>
            )}
          </div>
          <dl className={styles.stats}>
            <div>
              <dt>Epoch</dt>
              <dd>
                {completedEpochs(run)} / {MAX_EPOCHS}
              </dd>
            </div>
            <div>
              <dt>Weight updates</dt>
              <dd>{formatNumber(run.optimizerState.step)}</dd>
            </div>
            <div>
              <dt>
                {config.task === 'regression'
                  ? 'Average error on unseen data'
                  : 'Accuracy on unseen data'}
              </dt>
              <dd>{showMetric(validationMetric(run))}</dd>
            </div>
            <div>
              <dt>Same, for a guess without a model</dt>
              <dd>{showMetric(guessMetric(dataset))}</dd>
            </div>
          </dl>
          <p className={styles.warning} role="status">
            {note}
          </p>
          <div className={styles.charts}>
            <PredictionPlot run={run} />
            <LossChart history={run.history} pinned={pinned} />
            <WeightHistograms run={run} />
          </div>
        </div>
      </div>
    </section>
  );
}
