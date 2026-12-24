/** How to put the game on the Home Screen of a phone. `#install` leads here. */
import { useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { HOME } from '../platform/files';
import { hasOffer, install, onOffer } from '../platform/install';
import type { Place } from '../platform/install';
import styles from './Install.module.css';

/** The address as people type it. */
const ADDRESS = HOME?.replace(/^https?:\/\/|\/$/g, '');

type Props = { place: Place; className?: string };

export function Install({ place, className = '' }: Props) {
  if (place === 'installed') return null;
  return (
    <section
      id="install"
      className={`${styles.install} ${className}`}
      aria-labelledby="install-title"
    >
      <h2 id="install-title">Put it on your phone</h2>
      <p>
        Neuraldoku gets an icon on your Home Screen, fills the whole screen and works offline. You
        need no app store.
      </p>
      <div className={styles.cards}>
        {place === 'inside-app' && <LeaveApp />}
        {place === 'apple' && <Apple />}
        {place === 'android' && <Android />}
        {place === 'computer' && (
          <>
            <Apple first={<Visit browser="Safari" />} />
            <Android first={<Visit browser="Chrome" />} />
          </>
        )}
      </div>
    </section>
  );
}

const Visit = ({ browser }: { browser: string }) => (
  <li>
    On the phone, open <b className={styles.address}>{ADDRESS}</b> in {browser}.
  </li>
);

/** Apple's symbol for sharing. */
const ShareIcon = () => (
  <svg viewBox="0 0 24 24" className={styles.icon} aria-hidden="true">
    <path d="M8 9.5H5.5v11h13v-11H16M12 15V3.5M8.2 7 12 3.2 15.8 7" />
  </svg>
);

function Apple({ first }: { first?: ReactNode }) {
  return (
    <div className={`paper ${styles.card}`}>
      <h3>iPhone or iPad</h3>
      <ol>
        {first}
        <li>
          Tap <ShareIcon /> <b>Share</b>. If you do not see it, look in the menu next to the
          address.
        </li>
        <li>
          Scroll down and tap <b>Add to Home Screen</b>.
        </li>
        <li>
          Leave <b>Open as Web App</b> on, if it is there, and tap <b>Add</b>.
        </li>
      </ol>
      <p className="soft">
        The icon starts afresh: games you played in the browser stay in the browser.
      </p>
    </div>
  );
}

function Android({ first }: { first?: ReactNode }) {
  const offered = useSyncExternalStore(onOffer, hasOffer);
  const [agreed, setAgreed] = useState(false);
  if (agreed)
    return (
      <div className={`paper ${styles.card}`}>
        <h3>Android</h3>
        <p role="status">
          Your phone is adding it. In a moment you can open Neuraldoku from your Home screen or your
          list of apps.
        </p>
      </div>
    );
  return (
    <div className={`paper ${styles.card}`}>
      <h3>Android</h3>
      {offered ? (
        <button
          type="button"
          className="primary big"
          onClick={() => void install().then(setAgreed, () => {})}
        >
          Install
        </button>
      ) : (
        <ol>
          {first}
          <li>
            Tap the menu <b>⋮</b> next to the address.
          </li>
          <li>
            Tap <b>Install and create shortcut</b> or <b>Add to Home screen</b>. The name depends on
            the version.
          </li>
          <li>
            Tap <b>Install</b>.
          </li>
        </ol>
      )}
    </div>
  );
}

function LeaveApp() {
  const [copied, setCopied] = useState<boolean | null>(null);
  const copy = () =>
    Promise.resolve(navigator.clipboard)
      .then((clipboard) => clipboard.writeText(`${HOME}#install`))
      .then(
        () => setCopied(true),
        () => setCopied(false),
      );
  return (
    <div className={`paper ${styles.card}`}>
      <h3>First, open this page in your browser</h3>
      <p>
        You are inside another app, such as LinkedIn. It cannot put anything on your Home Screen.
      </p>
      <ol>
        <li>
          Tap the app’s menu, usually three dots, and choose to open the page in your browser, in
          Safari or in Chrome.
        </li>
        <li>There, this part of the page shows the next steps.</li>
      </ol>
      <p>No such menu? Copy the address and paste it into Safari or Chrome.</p>
      <button type="button" onClick={() => void copy()}>
        Copy the address
      </button>
      <p role="status">
        {copied === true && 'Copied.'}
        {copied === false && (
          <>
            Copying did not work. The address is <b className={styles.address}>{ADDRESS}</b>
          </>
        )}
      </p>
    </div>
  );
}
