import { useSize } from '../../ui/motion';
import { layerSlices } from '../ml/network';
import type { Network } from '../ml/network';
import styles from './Training.module.css';

const HEIGHT = 216;
/** Before the first layout, and where there is none. */
const USUAL_WIDTH = 480;
/** Room for the words at both ends. */
const [LEFT, RIGHT] = [92, 84];

type Props = {
  network: Network;
  /** What goes in and what comes out. */
  inputs: readonly string[];
  output: string;
};

/** The network itself: every line is one weight, and training changes all of them. */
export function NetworkPicture({ network, inputs, output }: Props) {
  const [box, size] = useSize<HTMLDivElement>();
  const width = size.width || USUAL_WIDTH;
  const { sizes, params } = network;
  const x = (layer: number) => LEFT + (layer / (sizes.length - 1)) * (width - LEFT - RIGHT);
  const gap = (count: number) => Math.min(44, (HEIGHT - 8) / count);
  const y = (count: number, i: number) => HEIGHT / 2 + (i - (count - 1) / 2) * gap(count);
  const tile = (count: number) => Math.min(22, gap(count) * 0.8);

  return (
    <figure ref={box} className={styles.network}>
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`A network with ${sizes.length - 2} hidden layers and ${params.length} weights`}
      >
        {layerSlices(sizes).flatMap(({ inputs, outputs, weights }, layer) =>
          Array.from({ length: inputs * outputs }, (_, i) => {
            const [to, from] = [Math.floor(i / inputs), i % inputs];
            const weight = params[weights + i]!;
            if (!Number.isFinite(weight)) return null;
            return (
              <line
                key={`${layer}-${i}`}
                x1={x(layer)}
                y1={y(inputs, from)}
                x2={x(layer + 1)}
                y2={y(outputs, to)}
                strokeWidth={Math.min(8, 0.4 + Math.abs(weight) * 2.6).toFixed(2)}
                className={weight < 0 ? styles.minus : styles.plus}
              />
            );
          }),
        )}
        {sizes.map((count, layer) =>
          Array.from({ length: count }, (_, i) => {
            const side = tile(count);
            return (
              <rect
                key={`${layer}-${i}`}
                x={x(layer) - side / 2}
                y={y(count, i) - side / 2}
                width={side}
                height={side}
                rx={side * 0.28}
                className={styles.neuron}
              />
            );
          }),
        )}
        {inputs.map((name, i) => (
          <text key={name} x={LEFT - 20} y={y(inputs.length, i) + 5} textAnchor="end">
            {name}
          </text>
        ))}
        <text x={width - RIGHT + 20} y={HEIGHT / 2 + 5}>
          {output}
        </text>
      </svg>
      <figcaption className="key">
        <span>
          <i className={styles.plusKey} />
          pushes the guess up
        </span>
        <span>
          <i className={styles.minusKey} />
          pushes it down
        </span>
        <span>The thicker, the stronger.</span>
      </figcaption>
    </figure>
  );
}
