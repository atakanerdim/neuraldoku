import styles from './Pips.module.css';

/**
 * A chance as ten squares, filled up to it. With `from`, a former chance, what came on top has
 * another color, and what was lost stays visible.
 */
export function Pips({ from, to }: { from?: number; to: number }) {
  const before = from ?? to;
  const [kept, most] = [Math.min(before, to), Math.max(before, to)];
  const change = to > before ? 'var(--gained)' : 'var(--lost)';
  return (
    <span className={styles.pips} aria-hidden="true">
      {Array.from({ length: 10 }, (_, i) => {
        const share = (chance: number) => `${Math.max(0, Math.min(1, chance * 10 - i)) * 100}%`;
        const stops = [
          `var(--kept) ${share(kept)}`,
          `${change} ${share(kept)} ${share(most)}`,
          `var(--empty) ${share(most)}`,
        ];
        return <i key={i} style={{ background: `linear-gradient(90deg, ${stops.join(', ')})` }} />;
      })}
    </span>
  );
}
