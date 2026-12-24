import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { PATIENCE, swap } from './swap';
import { entryId } from './usePlace';

type Page = { download: () => Promise<unknown> };

/** The address of the page on the screen, and the way to another one. `pages` come as they are opened. */
export function useRoute(pages: Partial<Record<string, Page>>) {
  const [route, setRoute] = useState(() => window.location.hash);
  /** The page that will be on the screen next. */
  const goal = useRef(route);

  useEffect(() => {
    const follow = async () => {
      const { hash } = window.location;
      if (hash === goal.current) return;
      goal.current = hash;
      // Back or forward: at once, like in any browser.
      if (entryId()) {
        flushSync(() => setRoute(hash));
        return;
      }
      const slow = new Promise<void>((resolve) => setTimeout(resolve, PATIENCE));
      await Promise.race([pages[hash.split('/')[0]!]?.download(), slow]);
      // Until the picture of the old page is taken, the visitor may have pressed Back.
      if (goal.current === hash) swap(() => setRoute(goal.current));
    };
    const listener = () => void follow();
    window.addEventListener('hashchange', listener);
    // Drawing the first page takes a while, and the address may have changed in the meantime.
    listener();
    return () => window.removeEventListener('hashchange', listener);
  }, [pages]);

  /** Opens a page; `change` is what else changes with it. */
  const go = (hash: string, change?: () => void) => {
    goal.current = hash;
    window.location.hash = hash;
    swap(() => {
      setRoute(goal.current);
      change?.();
    });
  };
  return [route, go] as const;
}
