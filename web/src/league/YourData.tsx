import { useState } from 'react';
import type { GameStore } from '../game/storage';
import { saveFile } from '../platform/files';
import { ComeBack } from './ComeBack';
import styles from './League.module.css';
import { JOINING } from './joining';
import { LanguageChoice, useLanguage } from './LeagueText';
import { CONSENT_VERSION } from './rules';
import { ask, codeOf, leaveLeague, signOut } from './server';
import { useLeague } from './useLeague';
import { sentenceFor } from './words';

const toLeague = () => void (window.location.hash = '#league');

export function YourData({ store }: { store: GameStore }) {
  const { me, failure, reload } = useLeague(store);
  const [language, setLanguage] = useLanguage();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      setProblem(codeOf(error));
    }
    setBusy(false);
  };
  const download = async () => {
    const text = JSON.stringify(await ask('GET /me/data'), null, 2);
    await saveFile(new File([text], 'neuraldoku-league.json', { type: 'application/json' }));
  };
  const trouble = problem ?? failure ?? (me === null ? 'signed_out' : null);

  return (
    <main className={`page ${styles.text}`} aria-busy={me === undefined && !failure}>
      <h1>Your league data</h1>
      {trouble && <p role="alert">{sentenceFor(trouble)}</p>}
      {me === null && (
        <div className="actions">
          <ComeBack />
        </div>
      )}
      {me && (
        <>
          <p>
            {me.nick ? (
              <>
                Your nickname is <strong>{me.nick}</strong>.
              </>
            ) : (
              'You have not picked a nickname yet.'
            )}{' '}
            What is kept and for how long is in the <a href="./privacy.html">privacy notice</a>, the
            rules are in the <a href="./terms.html">terms</a>.
          </p>
          <LanguageChoice language={language} onLanguage={setLanguage} />
          <label className={`paper ${styles.card} ${styles.box}`} lang={language}>
            <input
              type="checkbox"
              checked={me.models}
              disabled={busy}
              onChange={(event) => {
                const agree = event.target.checked;
                void run(async () => {
                  await ask('POST /me/models', { agree, version: CONSENT_VERSION });
                  await reload();
                });
              }}
            />
            <span>{JOINING[language].boxes.models}</span>
          </label>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => void run(download)}>
              Download my data
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => signOut(false).then(toLeague))}
            >
              Sign out
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => signOut(true).then(toLeague))}
            >
              Sign out on all devices
            </button>
          </div>
          <h2>Leave the league</h2>
          <p>
            Your nickname, results and moves are deleted from the server at once. You cannot join
            this season again with the same Google Account. The games stay in the{' '}
            <a href="#records">records on this device</a>.
          </p>
          <div className="actions">
            {confirming && (
              <button
                type="button"
                className="danger"
                disabled={busy}
                onClick={() => void run(() => leaveLeague().then(toLeague))}
              >
                Delete everything and leave
              </button>
            )}
            {/* One button for both, so that keyboard focus stays on it. */}
            <button type="button" onClick={() => setConfirming(!confirming)}>
              {confirming ? 'Cancel' : 'Leave the league'}
            </button>
          </div>
        </>
      )}
      <p>
        <a href="#league">Back to the league</a>
      </p>
    </main>
  );
}
