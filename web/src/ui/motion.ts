import { useEffect, useRef, useState } from 'react';

/** The visitor asked their device for less motion. What would move is then simply there. */
export const isStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Scrolls to the top of what is about to happen, unless it is well in view already. */
export function bringUp(element: HTMLElement | null) {
  if (!element) return;
  const { top } = element.getBoundingClientRect();
  if (top >= 0 && top < window.innerHeight / 4) return;
  element.scrollIntoView({ block: 'start', behavior: isStill() ? 'auto' : 'smooth' });
}

/** Calls `frame` with the seconds since the last one while `active`; it returns false to stop. */
export function useFrames(active: boolean, frame: (seconds: number) => boolean | void) {
  const latest = useRef(frame);
  useEffect(() => void (latest.current = frame));
  useEffect(() => {
    if (!active) return;
    let id = 0;
    let last = performance.now();
    const tick = (now: number) => {
      // After a pause of the browser the motion goes on where it was instead of jumping ahead. The
      // first frame can carry a time from before it was asked for.
      const seconds = Math.max(0, Math.min(0.05, (now - last) / 1000));
      last = now;
      if (latest.current(seconds) !== false) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

/** The size of an element, kept up to date. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!ref.current || !('ResizeObserver' in window)) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry!.contentRect;
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
