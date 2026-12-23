import { useEffect, useRef, useState } from 'react';
import type { GameRecord } from '../game/events';
import type { GameStore } from '../game/storage';
import { CARD, drawCard } from './drawCard';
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
  const summary = summarize(record, games);
  const text = shareText(summary);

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
    // A canvas does not wait for fonts by itself.
    Promise.resolve(document.fonts?.load('700 40px "Familjen Grotesk Variable"')).then(draw, draw);
    return () => void (current = false);
  }, [record, games]);

  const share = async () => {
    const withImage = { text, files: image ? [image] : [] };
    try {
      await navigator.share(image && navigator.canShare?.(withImage) ? withImage : { text });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if ((error as Error).name !== 'AbortError') setCopy('by-hand');
    }
  };
  const copyText = () =>
    // Missing on pages without HTTPS, and may be refused inside another page.
    Promise.resolve(navigator.clipboard)
      .then((clipboard) => clipboard.writeText(text))
      .then(
        () => setCopy('copied'),
        () => setCopy('by-hand'),
      );
  const saveImage = () => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    const link = document.createElement('a');
    link.href = url;
    link.download = image.name;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="daily-card" aria-labelledby="card-title">
      <h3 id="card-title">Share your day</h3>
      <canvas ref={canvas} {...CARD} role="img" aria-label={text} />
      <div className="hint-actions">
        {'share' in navigator && (
          <button type="button" className="primary" onClick={() => void share()}>
            Share
          </button>
        )}
        <button type="button" onClick={() => void copyText()}>
          Copy as text
        </button>
        <button type="button" disabled={!image} onClick={saveImage}>
          Save image
        </button>
        <span role="status">{copy === 'copied' && 'Copied.'}</span>
      </div>
      {copy === 'by-hand' && (
        <label>
          This browser did not allow it. Copy the text from here:
          <textarea readOnly rows={7} value={text} onFocus={(event) => event.target.select()} />
        </label>
      )}
      <p>The card shows no digits, so it gives nothing away. Nothing is sent until you share it.</p>
    </section>
  );
}
