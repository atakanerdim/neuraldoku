import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { PATIENCE, swap } from './swap';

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
      // Back or forward. The browser returns to the old place on the page, so it must be there now.
      if (window.history.state) {
        flushSync(() => setRoute(hash));
        return;
      }
      const slow = new Promise<void>((resolve) => setTimeout(resolve, PATIENCE));
      await Promise.race([pages[hash]?.download(), slow]);
      if (goal.current === hash) swap(() => setRoute(hash));
    };
    const listener = () => void follow();
    window.addEventListener('hashchange', listener);
    return () => window.removeEventListener('hashchange', listener);
  }, [pages]);

  /** Opens a page; `change` is what else changes with it. */
  const go = (hash: string, change?: () => void) => {
    goal.current = hash;
    window.location.hash = hash;
    swap(() => {
      setRoute(hash);
      change?.();
    });
  };
  return [route, go] as const;
}
