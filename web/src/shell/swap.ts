import { flushSync } from 'react-dom';
import { isStill } from '../ui/motion';

/** So long (ms) the old page waits for the new one, which may have to read the games first. */
export const PATIENCE = 400;

/** Whether the page on the screen has all it needs, such as the games. */
export const arrived = () => !!document.querySelector('main:not([aria-busy="true"])');

async function arrival() {
  const start = performance.now();
  while (!arrived() && performance.now() - start < PATIENCE)
    await new Promise((resolve) => setTimeout(resolve, 10));
}

/**
 * Puts another page on the screen, in one smooth step where the browser can do that. What both
 * pages have moves from its old place to its new one: the styles name it with
 * `view-transition-name`, and a name may stand only once on a page.
 */
export function swap(update: () => void) {
  if (isStill() || !('startViewTransition' in document)) {
    flushSync(update);
    return;
  }
  const { ready } = document.startViewTransition(async () => {
    flushSync(update);
    await arrival();
  });
  // The page has changed all the same if there is no motion, such as in a hidden tab.
  ready.catch(() => undefined);
}
