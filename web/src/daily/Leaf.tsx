import { monthOf } from './daily';
import styles from './Leaf.module.css';

/** A leaf from a calendar. `day`: YYYY-MM-DD. */
export function Leaf({ day }: { day: string }) {
  return (
    <span className={styles.leaf} aria-hidden="true">
      <small>{monthOf(day)}</small>
      <b>{Number(day.slice(8))}</b>
    </span>
  );
}
