/** Whether and how the site can be put on the Home Screen of the device it is open on. */
import { isApple } from './files';

/** Chrome's offer to install the site. Other browsers do not make one. */
type Offer = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export type Place =
  /** Nothing to do: the Android app, or already opened from the Home Screen. */
  | 'installed'
  /** The browser inside another app, such as LinkedIn. It cannot add anything to the Home Screen. */
  | 'inside-app'
  | 'apple'
  | 'android'
  | 'computer';

const isAndroid = () => navigator.userAgent.includes('Android');

/** Apps that name themselves, and Android's mark for a page inside any app ("wv"). */
const INSIDE_APP =
  /LinkedInApp|FBAN|FBAV|FB_IAB|Instagram|musical_ly|Bytedance|Snapchat|Android.*; wv\)/;

export function placeOf(): Place {
  if (import.meta.env.MODE === 'android' || window.matchMedia('(display-mode: standalone)').matches)
    return 'installed';
  if (INSIDE_APP.test(navigator.userAgent)) return 'inside-app';
  if (isApple()) return 'apple';
  return isAndroid() ? 'android' : 'computer';
}

let offer: Offer | null = null;
const listeners = new Set<() => void>();
function setOffer(next: Offer | null) {
  offer = next;
  for (const listener of listeners) listener();
}

// The offer can come before the page is drawn. On a computer it stays with the browser, which shows
// it next to the address.
window.addEventListener('beforeinstallprompt', (event) => {
  if (!isAndroid()) return;
  event.preventDefault();
  setOffer(event as Offer);
});

export const hasOffer = () => offer !== null;
export function onOffer(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Asks the player; true if they agreed. An offer can be used only once. */
export async function install(): Promise<boolean> {
  const current = offer;
  if (!current) return false;
  setOffer(null);
  await current.prompt();
  return (await current.userChoice).outcome === 'accepted';
}
