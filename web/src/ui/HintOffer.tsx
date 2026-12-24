import styles from './HintPanel.module.css';

type Props = { onAccept: () => void; onDecline: () => void };

/** Shown when the player looks stuck. Neither stops the game nor takes focus; a digit ends it. */
export function HintOffer({ onAccept, onDecline }: Props) {
  return (
    <section className={`paper ${styles.hint} ${styles.offer}`} aria-label="Hint offer">
      <p>Quiet for a while. Want a hint?</p>
      <div className={styles.buttons}>
        <button type="button" className="primary" onClick={onAccept}>
          Show a hint
        </button>
        <button type="button" className="text" onClick={onDecline}>
          No, thanks
        </button>
      </div>
    </section>
  );
}
