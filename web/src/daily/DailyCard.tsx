import { useEffect, useRef, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { canShare, HOME, saveFile, share } from '../platform/files';
import styles from './DailyCard.module.css';
import { CARD, drawCard, FONTS } from './drawCard';
import { shareText, summarize } from './summary';
import type { DailyGame } from './summary';

type Props = { record: DailyGame; store: GameStore };

/** The card of a finished daily game, with the ways to share it. Everything happens here. */
export function DailyCard({ record, store }: Props) {
  const [games, setGames] = useState<GameRecord[] | null>(null);
  useEffect(() => {
    // Without the earlier games the card still works; the model then judges a new player.
    store.all().then(setGames, () => setGames([]));
  }, [store]);
  return games && <Card record={record} games={games} />;
}

function Card({ record, games }: { record: DailyGame; games: readonly GameRecord[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, setImage] = useState<File | null>(null);
  const [copy, setCopy] = useState<'copied' | 'by-hand' | null>(null);
  // The link leads to the same puzzle, as long as the day lasts.
  const text = shareText(summarize(record, games), HOME && `${HOME}#daily`);

  useEffect(() => {
    let current = true;
    const draw = () => {
      const context = canvas.current?.getContext('2d');
      if (!current || !context) return;
      drawCard(context, summarize(record, games));
      canvas.current!.toBlob((blob) => {
        if (current && blob)
          setImage(new File([blob], `neuraldoku-${record.daily}.png`, { type: 'image/png' }));
      });
    };
    void Promise.all(FONTS.map((font) => document.fonts?.load(font))).then(draw, draw);
    return () => void (current = false);
  }, [record, games]);

  const byHand = () => setCopy('by-hand');
  const copyText = () =>
    // Missing on pages without HTTPS, and may be refused inside another page.
    Promise.resolve(navigator.clipboard)
      .then((clipboard) => clipboard.writeText(text))
      .then(() => setCopy('copied'), byHand);

  return (
    <section className={styles.card} aria-labelledby="card-title">
      <canvas ref={canvas} {...CARD} role="img" aria-label={text} />
      <div className={styles.side}>
        <h2 id="card-title">Show your friends</h2>
        <p>
          The puzzle of the day is the same for everyone, so you can compare. The card shows no
          digits, so it gives nothing away.
        </p>
        <div className="actions">
          {canShare() && (
            <button
              type="button"
              className="primary"
              onClick={() => void share(text, image).catch(byHand)}
            >
              Share
            </button>
          )}
          <button type="button" onClick={() => void copyText()}>
            Copy as text
          </button>
          <button
            type="button"
            disabled={!image}
            onClick={() => image && void saveFile(image).catch(console.warn)}
          >
            Save image
          </button>
        </div>
        <p role="status">{copy === 'copied' && 'Copied. Now paste it into a chat.'}</p>
        {copy === 'by-hand' && (
          <label>
            This browser did not allow it. Copy the text from here:
            <textarea readOnly rows={7} value={text} onFocus={(event) => event.target.select()} />
          </label>
        )}
        <p className="soft">Nothing is sent until you share it.</p>
      </div>
    </section>
  );
}
