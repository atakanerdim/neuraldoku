import { useEffect, useLayoutEffect } from 'react';
import { arrived } from './swap';

const KEY = 'neuraldoku-places';

/** How far down each screen of this tab was left, by the entry of the history it belongs to. */
const places = load();

function load(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? '{}') as Record<string, number>;
  } catch {
    return {};
  }
}

function save() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(places));
  } catch {
    // With storage blocked, the places are gone after a reload.
  }
}

/** The id of the entry the browser is at; null for one whose page has not been on the screen. */
export const entryId = () => (window.history.state as { id?: string } | null)?.id ?? null;

function markEntry(): string {
  const id = crypto.randomUUID();
  window.history.replaceState({ id }, '');
  return id;
}

/**
 * Opens a new screen at its top, and one that was left before (by Back, forward or a reload) where
 * it was left. Browsers do the latter by themselves, but too early: they scroll the page that is
 * still on the screen, and if that one is shorter, the place is lost.
 */
export function usePlace(screen: string) {
  useEffect(() => {
    window.history.scrollRestoration = 'manual';
    window.addEventListener('pagehide', save);
    document.addEventListener('visibilitychange', save);
    return () => {
      window.removeEventListener('pagehide', save);
      document.removeEventListener('visibilitychange', save);
    };
  }, []);

  useLayoutEffect(() => {
    const id = entryId() ?? markEntry();
    const key = id + screen;
    const place = places[key] ?? 0;

    // The page may still have to read the games. Until it has, keep the room it will need.
    const { style } = document.body;
    let frame = 0;
    const settle = () => {
      if (arrived()) style.minHeight = '';
      else frame = requestAnimationFrame(settle);
    };
    if (place > 0) style.minHeight = `${place + window.innerHeight}px`;
    window.scrollTo(0, place);
    settle();

    // After a click on a link, the browser is at the new entry while the old page is still here.
    const note = () => {
      if (entryId() === id) places[key] = window.scrollY;
    };
    window.addEventListener('scroll', note, { passive: true });
    return () => {
      window.removeEventListener('scroll', note);
      cancelAnimationFrame(frame);
      style.minHeight = '';
    };
  }, [screen]);
}
