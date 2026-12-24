import { useState } from 'react';
import styles from './League.module.css';
import { JOINING } from './joining';
import type { Box } from './joining';
import { LanguageChoice, LeagueText, useLanguage } from './LeagueText';
import { NOTICE } from './notice';
import { CONSENT_VERSION, NEEDED } from './rules';
import { TERMS } from './terms';
import { ask, codeOf, goToGoogle, isSignedIn } from './server';
import { sentenceFor } from './words';

const NOTHING: Record<Box, boolean> = {
  terms: false,
  notice: false,
  models: false,
};

/** `problem`: why the last try did not work. */
export function JoinPage({ problem }: { problem?: string }) {
  const [language, setLanguage] = useLanguage();
  const [boxes, setBoxes] = useState(NOTHING);
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState(problem);
  // Someone from an earlier season is signed in already and only agrees again.
  const known = isSignedIn();
  const text = JOINING[language];
  const missing = NEEDED.some((box) => !boxes[box]);

  const go = async () => {
    setAsked(true);
    if (missing) return;
    setBusy(true);
    try {
      const consent = { version: CONSENT_VERSION, ...boxes };
      if (known) {
        await ask('POST /me/consent', consent);
        window.location.hash = '#league';
      } else {
        await goToGoogle(consent);
      }
    } catch (error) {
      setFailure(codeOf(error));
      setBusy(false);
    }
  };

  const box = (id: Box) => (
    <div key={id} role="group" aria-labelledby={`about-${id}`}>
      <strong id={`about-${id}`}>{id === 'models' ? text.optional : text.needed}</strong>
      <label className={styles.box}>
        <input
          type="checkbox"
          checked={boxes[id]}
          onChange={(event) => setBoxes({ ...boxes, [id]: event.target.checked })}
        />
        <span>{text.boxes[id]}</span>
      </label>
    </div>
  );
  // Each text with its own title and box: accepting terms, reading a notice and giving explicit
  // consent are three different things and must not be mixed.
  const toRead = (id: 'terms' | 'notice', full: typeof TERMS) => (
    <section className={`paper ${styles.card} ${styles.boxes}`} lang={language}>
      <h2>{full[language].title}</h2>
      <p>{text[id].about}</p>
      <details>
        <summary>{text[id].read}</summary>
        <LeagueText language={language} text={full} heading="h3" />
      </details>
      {box(id)}
    </section>
  );

  return (
    <main className={`page ${styles.text}`}>
      <h1>Join the league</h1>
      {failure && <p role="alert">{sentenceFor(failure)}</p>}
      <LanguageChoice language={language} onLanguage={setLanguage} />
      {toRead('terms', TERMS)}
      {toRead('notice', NOTICE)}
      <section className={`paper ${styles.card} ${styles.boxes}`} lang={language}>
        <h2>{text.consent.title}</h2>
        <p>{text.consent.about}</p>
        {box('models')}
      </section>
      <div className={styles.signIn} lang={language}>
        {asked && missing && <p role="alert">{text.missing}</p>}
        <div className="actions">
          <button type="button" className="primary big" disabled={busy} onClick={() => void go()}>
            {known ? text.agree : text.signIn}
          </button>
        </div>
        {!known && (
          <>
            <p>{text.staysSignedIn}</p>
            <p>
              <a href={`https://support.google.com/accounts/answer/27441?hl=${language}`}>
                {text.noGmail}
              </a>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
