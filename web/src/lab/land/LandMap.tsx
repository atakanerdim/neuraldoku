import { useEffect, useImperativeHandle, useRef } from 'react';
import type { MouseEvent, ReactNode, Ref } from 'react';
import { isStill, useSize } from '../../ui/motion';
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
  /** The whole picture in words. */
  label: string;
  onPick?: (place: Place) => void;
  /** Something to lay on top. */
  children?: ReactNode;
};

/** How long one land takes to turn into another (ms). */
const FADE = 450;

/** The land of possible players, with a flag at its lowest spot. */
export function LandMap({ ref, ground, paint, flag, label, onPick, children }: Props) {
  const [box, { width }] = useSize<HTMLDivElement>();
  const size = Math.round(width * Math.min(2, window.devicePixelRatio));
  const before = useRef<HTMLCanvasElement>(null);
  const sheets = useRef<HTMLCanvasElement>(null);
  const figures = useRef<HTMLCanvasElement>(null);
  const latest = useRef(paint);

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
  useEffect(() => {
    latest.current = paint;
    repaint();
  });

  // The new land fades in over the old one, which stays below it.
  useEffect(() => {
    const [old, now] = [before.current, sheets.current];
    if (!size || !old || !now) return;
    old.getContext('2d')?.drawImage(now, 0, 0, size, size);
    const context = now.getContext('2d');
    if (!context) return;
    paintPaper(context, ground, size);
    if (!isStill()) now.animate([{ opacity: 0 }, { opacity: 1 }], FADE);
  }, [ground, size]);

  const pick = (event: MouseEvent<HTMLCanvasElement>) => {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    const within = (share: number) => Math.max(-0.92, Math.min(0.92, share * 2 - 1));
    onPick?.({
      u: within((event.clientX - left) / width),
      v: -within((event.clientY - top) / height),
    });
  };
  const goal = placeOf(ground, ground.land.best);

  return (
    <div className={styles.window} ref={box}>
      <canvas ref={before} width={size} height={size} aria-hidden="true" />
      <canvas ref={sheets} width={size} height={size} aria-hidden="true" />
      <span
        className={styles.flag}
        style={{ left: `${(goal.u / 2 + 0.5) * 100}%`, top: `${(0.5 - goal.v / 2) * 100}%` }}
        aria-hidden="true"
      >
        <b>{flag}</b>
      </span>
      <canvas
        ref={figures}
        width={size}
        height={size}
        role="img"
        aria-label={label}
        className={onPick && styles.pickable}
        onClick={onPick && pick}
      />
      {children}
    </div>
  );
}
