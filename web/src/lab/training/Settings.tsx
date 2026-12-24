import {
  BATCH_HINT,
  LEARNING_RATE_HINT,
  LEARNING_RATES,
  MOMENTA,
  MOMENTUM_HINT,
  OPTIMIZER_LABELS,
  Select,
  StepSlider,
} from '../controls';
import { capital, usePerson } from '../../profile/text';
import { TRAIN_COUNT } from '../ml/data';
import type { OptimizerId, OptimizerSettings } from '../ml/optimizers';
import type { TrainingConfig } from '../ml/training';
import styles from './Training.module.css';
import type { Source } from './TrainingRoom';

const OPTIMIZER_OPTIONS = Object.entries(OPTIMIZER_LABELS) as [OptimizerId, string][];

type Props = {
  config: TrainingConfig;
  source: Source;
  /** The player has not made enough moves to learn from. */
  missing: boolean;
  /** How many examples it studies. */
  count: number;
  onChange: (patch: Partial<TrainingConfig>) => void;
  onSource: (source: Source) => void;
};

/** Every setting of the network and its training, under their proper names. */
export function Settings({ config, source, missing, count, onChange, onSource }: Props) {
  const { their } = usePerson();
  const { optimizer } = config;
  const changeOptimizer = (patch: Partial<OptimizerSettings>) =>
    onChange({ optimizer: { ...optimizer, ...patch } });
  const usesMomentum = optimizer.id === 'momentum' || optimizer.id === 'adam';
  const batches = [1, 4, 16, 64].filter((size) => size < count);
  return (
    <div className={styles.settings}>
      <fieldset>
        <legend>The network</legend>
        <Select
          label="Hidden layers"
          hint="Without one it can only draw straight lines."
          value={config.hiddenLayers}
          options={[
            [0, 'None (linear)'],
            [1, '1 layer'],
            [2, '2 layers'],
          ]}
          onChange={(hiddenLayers) => onChange({ hiddenLayers })}
        />
        <Select
          label="Neurons per layer"
          disabled={config.hiddenLayers === 0}
          value={config.width}
          options={[2, 4, 8, 16].map((width) => [width, String(width)] as const)}
          onChange={(width) => onChange({ width })}
        />
        <Select
          label="Activation"
          hint="How a neuron answers: smoothly, with a kink, or between 0 and 1."
          disabled={config.hiddenLayers === 0}
          value={config.activation}
          options={[
            ['tanh', 'tanh'],
            ['relu', 'ReLU'],
            ['sigmoid', 'sigmoid'],
          ]}
          onChange={(activation) => onChange({ activation })}
        />
        <Select
          label="First weights"
          hint="If they start too small or too large, the signal fades or overflows."
          value={config.init}
          options={[
            ['zero', 'All zero'],
            ['small', 'Very small (σ = 0.01)'],
            ['xavier', 'Xavier'],
            ['he', 'He'],
            ['large', 'Very large (σ = 3)'],
          ]}
          onChange={(init) => onChange({ init })}
        />
      </fieldset>
      <fieldset>
        <legend>How it learns</legend>
        <Select
          label="It studies"
          hint="Made-up ones follow a rule, so there is always something to learn."
          disabled={missing}
          value={source}
          options={[
            ['game', `${capital(their)} moves`],
            ['synthetic', 'Made-up ones'],
          ]}
          onChange={onSource}
        />
        <StepSlider
          label="Learning rate"
          hint={LEARNING_RATE_HINT}
          value={optimizer.learningRate}
          steps={LEARNING_RATES}
          onChange={(learningRate) => changeOptimizer({ learningRate })}
        />
        <Select
          label="Batch"
          hint={BATCH_HINT}
          value={batches.includes(config.batchSize) ? config.batchSize : TRAIN_COUNT}
          options={[
            ...batches.map(
              (size) => [size, size === 1 ? '1 example' : `${size} examples`] as const,
            ),
            [TRAIN_COUNT, `All ${count}`],
          ]}
          onChange={(batchSize) => onChange({ batchSize })}
        />
        <Select
          label="Optimizer"
          hint="How it turns the slope into a step. The map of you has them race."
          value={optimizer.id}
          options={OPTIMIZER_OPTIONS}
          onChange={(id) => changeOptimizer({ id })}
        />
        <StepSlider
          label={optimizer.id === 'adam' ? 'Momentum (β₁)' : 'Momentum'}
          hint={MOMENTUM_HINT}
          disabled={!usesMomentum}
          value={optimizer.momentum}
          steps={MOMENTA}
          onChange={(momentum) => changeOptimizer({ momentum })}
        />
        {source === 'synthetic' && (
          <StepSlider
            label="Noise in the made-up data"
            hint="Chance that follows no rule. Nobody can learn it."
            value={config.noise}
            steps={[0, 0.1, 0.3, 0.6, 1]}
            onChange={(noise) => onChange({ noise })}
          />
        )}
      </fieldset>
    </div>
  );
}
