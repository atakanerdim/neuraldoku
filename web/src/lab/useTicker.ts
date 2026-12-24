import { useEffect, useEffectEvent } from 'react';

/** After a longer pause of the browser it goes on where it was instead of jumping ahead. */
const LONGEST_MS = 500;

/**
 * While `active`, calls `onTick` about `perSecond` times a second, whatever the screen's refresh
 * rate. A device that cannot draw that often is told how many ticks have passed since the last
 * call, so what it shows takes no longer there and only moves in bigger steps.
 */
export function useTicker(active: boolean, onTick: (ticks: number) => void, perSecond = 30) {
  const tick = useEffectEvent(onTick);
  useEffect(() => {
    if (!active) return;
    const gap = 1000 / perSecond;
    let last = -Infinity;
    let frame = requestAnimationFrame(function loop(now) {
      const passed = Math.min(LONGEST_MS, now - last);
      // The small margin keeps rounding from skipping every second frame on a 60 Hz screen.
      if (passed >= gap - 2) {
        tick(last === -Infinity ? 1 : Math.max(1, Math.round(passed / gap)));
        last = now;
      }
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [active, perSecond]);
}
