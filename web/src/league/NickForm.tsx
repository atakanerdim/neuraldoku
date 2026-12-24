import { useState } from 'react';
import type { FormEvent } from 'react';
import styles from './League.module.css';
import { ask, codeOf } from './server';
import { sentenceFor } from './words';

type Props = { hidden: boolean; onDone: () => void };

export function NickForm({ hidden, onDone }: Props) {
  const [nick, setNick] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await ask('POST /me/nick', { nick });
      onDone();
    } catch (error) {
      setProblem(codeOf(error));
      setBusy(false);
    }
  };

  return (
    <form
      className={`paper ${styles.card} ${styles.nick}`}
      onSubmit={(event) => void choose(event)}
    >
      <h2>Pick your nickname</h2>
      {hidden && <p>Your last nickname was hidden. Pick another one to go on.</p>}
      <p id="nick-help">
        Everyone can see it, so do not use your real name. You keep it for the season: sign in with
        the same Google Account on any device and it is there again.
      </p>
      <div className="actions">
        <input
          type="text"
          aria-label="Nickname"
          aria-describedby="nick-help"
          aria-invalid={problem !== null}
          autoComplete="off"
          maxLength={16}
          required
          value={nick}
          onChange={(event) => setNick(event.target.value)}
        />
        <button type="submit" className="primary" disabled={busy}>
          Take this nickname
        </button>
      </div>
      {problem && <p role="alert">{sentenceFor(problem)}</p>}
    </form>
  );
}
