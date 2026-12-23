import { useId, type ReactNode } from 'react';
import { formatNumber } from './format';
import styles from './Lab.module.css';

interface FieldProps {
  label: string;
  hint?: ReactNode;
  disabled?: boolean;
}

interface SelectProps<T extends string | number> extends FieldProps {
  value: T;
  options: readonly (readonly [value: T, label: string])[];
  onChange: (value: T) => void;
}

export function Select<T extends string | number>({
  label,
  hint,
  disabled,
  value,
  options,
  onChange,
}: SelectProps<T>) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => {
          const option = options.find(([v]) => String(v) === event.target.value);
          if (option) onChange(option[0]);
        }}
      >
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

interface StepSliderProps extends FieldProps {
  value: number;
  /** The stops of the slider, smallest first. */
  steps: readonly number[];
  format?: (value: number) => string;
  onChange: (value: number) => void;
}

/** A slider for values that are not evenly spaced (such as the learning rate). */
export function StepSlider({
  label,
  hint,
  disabled,
  value,
  steps,
  format = formatNumber,
  onChange,
}: StepSliderProps) {
  const id = useId();
  return (
    <div className={styles.field}>
      <div className={styles.sliderHead}>
        <label htmlFor={id}>{label}</label>
        <span>{format(value)}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={steps.length - 1}
        value={steps.indexOf(value)}
        disabled={disabled}
        aria-valuetext={format(value)}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(steps[Number(event.target.value)]!)}
      />
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}

export const LEARNING_RATES = [
  0.001, 0.002, 0.005, 0.01, 0.02, 0.03, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 1.2, 2,
] as const;
export const MOMENTA = [0, 0.5, 0.8, 0.9, 0.95, 0.99] as const;

export const OPTIMIZER_LABELS = {
  sgd: 'SGD',
  momentum: 'Momentum',
  rmsprop: 'RMSProp',
  adam: 'Adam',
} as const;

export const LEARNING_RATE_HINT =
  'How far each step goes. Too small is slow, too large overshoots.';
export const MOMENTUM_HINT =
  'How much of the previous steps’ speed to keep. SGD and RMSProp do not use it.';
export const BATCH_HINT =
  'How many examples to look at before each step. Small batches are fast but jittery.';
