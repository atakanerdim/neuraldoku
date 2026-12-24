import { useImperativeHandle, useLayoutEffect, useRef } from 'react';
import type { CSSProperties, MouseEvent, ReactNode, Ref } from 'react';
import { isStill, useSize } from '../../ui/motion';
import { flagAt } from './flag';
import { placeOf } from './ground';
import type { Ground, Place } from './ground';
import styles from './Land.module.css';
import { paintPaper } from './paper';

/** How to paint on the map: where a place is in pixels, and a hundredth of its side as unit. */
export type View = { x: (place: Place) => number; y: (place: Place) => number; unit: number };

export type MapHandle = {
  /** Paints the figures again, because one of them has moved. */
  repaint: () => void;
};

type Props = {
  ref?: Ref<MapHandle>;
  ground: Ground;
  /** Paints what stands on the paper. */
  paint: (context: CanvasRenderingContext2D, view: View) => void;
  /** What the flag at the lowest spot says. */
  flag: string;
  /** Where Doku stands, if it does. The flag flies where Doku does not cover it. */
  doku?: Place;
  /** The whole picture in words. */
  label: string;
  /** Lets a visitor choose a place. A key that is pressed on the map points at none. */
  pick?: { name: string; onPick: (place: Place | null) => void };
  /** Something to lay on top. */
  children?: ReactNode;
};

/** How long one land takes to turn into another (ms). */
const FADE = 450;

/** So far down reach the words of the film (px). */
const CAPTION = 66;

/** The land of possible players, with a flag at its lowest spot. */
export function LandMap({ ref, ground, paint, flag, doku, label, pick, children }: Props) {
  const [box, { width }] = useSize<HTMLDivElement>();
  const size = Math.round(width * Math.min(2, window.devicePixelRatio));
  const before = useRef<HTMLCanvasElement>(null);
  const sheets = useRef<HTMLCanvasElement>(null);
  const figures = useRef<HTMLCanvasElement>(null);
  const latest = useRef(paint);
  /** The land on the paper. */
  const painted = useRef<Ground>(null);

  const repaint = () => {
    const context = size > 0 && figures.current?.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, size, size);
    latest.current(context, {
      x: ({ u }) => (u / 2 + 0.5) * size,
      y: ({ v }) => (0.5 - v / 2) * size,
      unit: size / 100,
    });
  };
  useImperativeHandle(ref, () => ({ repaint }));
  // Painted before the page is seen: drawing a map takes a moment on a slow phone, and it would hold
  // up the motion from the page before.
  useLayoutEffect(() => {
    latest.current = paint;
    repaint();
  });

  // Another land fades in over the old one, which stays below it.
  useLayoutEffect(() => {
    const [old, now] = [before.current, sheets.current];
    if (!size || !old || !now) return;
    old.getContext('2d')?.drawImage(now, 0, 0, size, size);
    const context = now.getContext('2d');
    if (!context) return;
    paintPaper(context, ground, size);
    if (painted.current && painted.current !== ground && !isStill())
      now.animate([{ opacity: 0 }, { opacity: 1 }], FADE);
    painted.current = ground;
  }, [ground, size]);

  const placeAt = ({ currentTarget, clientX, clientY }: MouseEvent): Place => {
    const { left, top, width, height } = currentTarget.getBoundingClientRect();
    const within = (share: number) => Math.max(-0.92, Math.min(0.92, share * 2 - 1));
    return { u: within((clientX - left) / width), v: -within((clientY - top) / height) };
  };
  const goal = placeOf(ground, ground.land.best);
  const { side, up, top } = flagAt(goal, doku, width);

  return (
    <div className={`${styles.window} ${top < CAPTION ? styles.under : ''}`} ref={box}>
      <canvas ref={before} width={size} height={size} aria-hidden="true" />
      <canvas ref={sheets} width={size} height={size} aria-hidden="true" />
      {/* Not before the map has a size, or its words would rise to their place. */}
      {width > 0 && (
        <span
          className={`${styles.flag} ${side === 'left' ? styles.left : ''}`}
          style={
            {
              left: `${(goal.u / 2 + 0.5) * 100}%`,
              top: `${(0.5 - goal.v / 2) * 100}%`,
              '--up': `${up}px`,
            } as CSSProperties
          }
          aria-hidden="true"
        >
          <b>{flag}</b>
        </span>
      )}
      <canvas ref={figures} width={size} height={size} role="img" aria-label={label} />
      {pick && (
        <button
          type="button"
          className={styles.pick}
          aria-label={pick.name}
          onClick={(event) => pick.onPick(event.detail > 0 ? placeAt(event) : null)}
        />
      )}
      {children}
    </div>
  );
}
