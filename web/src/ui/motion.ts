import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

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

/**
 * Whether an element has been in view: half of it, or enough to fill a third of the screen. What
 * moves waits for someone to see it.
 */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(() => !('IntersectionObserver' in window));
  useEffect(() => {
    if (seen || !ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        const { intersectionRatio, intersectionRect } = entry!;
        if (intersectionRatio >= 0.5 || intersectionRect.height > window.innerHeight / 3)
          setSeen(true);
      },
      // On a phone the menu covers the bottom of the screen.
      { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5], rootMargin: '0px 0px -10% 0px' },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

/** For things that move one after another: each start waits until the one before it is on its way. */
export function useQueue(gap: number) {
  const waiting = useRef<(() => void)[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      timer.current = undefined;
      waiting.current = [];
    },
    [],
  );
  return useCallback(
    (start: () => void) => {
      const next = () => {
        const begin = waiting.current.shift();
        timer.current = begin && setTimeout(next, gap);
        begin?.();
      };
      waiting.current.push(start);
      timer.current ??= setTimeout(next, gap);
    },
    [gap],
  );
}

/** Whether an element has come close to the screen. Work for what lies far below can wait. */
export function useNear(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(() => !('IntersectionObserver' in window));
  useEffect(() => {
    if (near || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), {
      rootMargin: '200px 0px',
    });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near, ref]);
  return near;
}

/** A number on its way from one value to another. It sets out when `go` is true. */
export function useGlide(from: number, to: number, go: boolean, seconds = 0.9): number {
  const [share, setShare] = useState(() => (isStill() ? 1 : 0));
  useFrames(go && share < 1, (passed) => setShare((now) => Math.min(1, now + passed / seconds)));
  return go ? from + (to - from) * (1 - (1 - share) ** 3) : from;
}

/** The size of an element, kept up to date, and known before the element is seen. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const keep = ({ width, height }: DOMRectReadOnly) =>
      setSize((old) => (old.width === width && old.height === height ? old : { width, height }));
    keep(element.getBoundingClientRect());
    if (!('ResizeObserver' in window)) return;
    const observer = new ResizeObserver(([entry]) => keep(entry!.contentRect));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
