import { useState } from 'react';
import styles from './League.module.css';
import { LanguageChoice, NoticeText, useLanguage } from './NoticeText';
import { NOTICE } from './notice';
import type { Box } from './notice';
import { CONSENT_VERSION, NEEDED } from './rules';
import { ask, codeOf, goToGoogle, isSignedIn } from './server';
import { sentenceFor } from './words';

const NOTHING: Record<Box, boolean> = {
  adult: false,
  notice: false,
  league: false,
  public: false,
  abroad: false,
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
  const text = NOTICE[language];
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
    <label key={id} className={styles.box}>
      <input
        type="checkbox"
        checked={boxes[id]}
        onChange={(event) => setBoxes({ ...boxes, [id]: event.target.checked })}
      />
      <span>{text.boxes[id]}</span>
    </label>
  );

  return (
    <main className={`page ${styles.text}`}>
      <h1>Join the league</h1>
      {failure && <p role="alert">{sentenceFor(failure)}</p>}
      <LanguageChoice language={language} onLanguage={setLanguage} />
      <h2 lang={language}>{text.title}</h2>
      <NoticeText language={language} heading="h3" />
      <div className={`paper ${styles.card} ${styles.boxes}`} lang={language}>
        {/* Not a fieldset: Safari does not break the lines of a legend here. */}
        <div role="group" aria-labelledby="needed">
          <strong id="needed">{text.needed}</strong>
          {NEEDED.map(box)}
        </div>
        <div role="group" aria-labelledby="optional">
          <strong id="optional">{text.optional}</strong>
          {box('models')}
        </div>
        {asked && missing && <p role="alert">{text.missing}</p>}
        <div className="actions">
          <button type="button" className="primary big" disabled={busy} onClick={() => void go()}>
            {known ? text.agree : text.signIn}
          </button>
        </div>
        {!known && (
          <p>
            <a href={`https://support.google.com/accounts/answer/27441?hl=${language}`}>
              {text.noGmail}
            </a>
          </p>
        )}
      </div>
    </main>
  );
}
