import { useEffect, useEffectEvent } from 'react';

const TICKS_PER_SECOND = 30;

/** While `active`, calls `onTick` at most 30 times a second, whatever the screen's refresh rate. */
export function useTicker(active: boolean, onTick: () => void) {
  const tick = useEffectEvent(onTick);
  useEffect(() => {
    if (!active) return;
    let last = -Infinity;
    let frame = requestAnimationFrame(function loop(now) {
      // The small margin keeps rounding from skipping every second frame on a 60 Hz screen.
      if (now - last >= 1000 / TICKS_PER_SECOND - 2) {
        last = now;
        tick();
      }
      frame = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(frame);
  }, [active]);
}
