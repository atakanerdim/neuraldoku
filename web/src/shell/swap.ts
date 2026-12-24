import { flushSync } from 'react-dom';
import { isStill } from '../ui/motion';

/** So long (ms) the old page waits for the new one, which may have to read the games first. */
export const PATIENCE = 400;

/** So long (ms) the browser may take to get the motion ready, which starts with the old page. */
export const HASTE = 200;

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
 * `view-transition-name`, and a name may stand only once on a page. A device that is too busy for
 * this gets the new page without the motion.
 */
export function swap(update: () => void) {
  if (isStill() || !('startViewTransition' in document)) {
    flushSync(update);
    return;
  }
  const motion = document.startViewTransition(async () => {
    clearTimeout(late);
    flushSync(update);
    await arrival();
  });
  const late = setTimeout(() => motion.skipTransition(), HASTE);
  // The page has changed all the same if there is no motion, such as in a hidden tab.
  motion.ready.catch(() => undefined);
}
