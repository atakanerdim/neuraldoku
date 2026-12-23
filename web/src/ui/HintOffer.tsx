type Props = { onAccept: () => void; onDecline: () => void };

/** Shown when the player looks stuck. Neither stops the game nor takes focus; a digit ends it. */
export function HintOffer({ onAccept, onDecline }: Props) {
  return (
    <section className="hint offer" aria-label="Hint offer">
      <p>You look stuck.</p>
      <div className="hint-actions">
        <button type="button" className="primary" onClick={onAccept}>
          Show a hint
        </button>
        <button type="button" onClick={onDecline}>
          No, thanks
        </button>
      </div>
    </section>
  );
}
