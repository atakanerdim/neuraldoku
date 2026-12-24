/** A time as it would be said: "5 s", "1 min", "2 min 10 s". */
export function spell(seconds: number): string {
  if (!Number.isFinite(seconds)) return 'forever';
  if (seconds < 9.5) return `${Number(seconds.toPrecision(seconds < 1 ? 1 : 2)).toString()} s`;
  if (seconds < 57.5) return `${Math.round(seconds)} s`;
  // Beyond a minute, single seconds say nothing.
  const total = Math.round(seconds / 10) * 10;
  if (total >= 3600) return `${Math.round(total / 3600)} h`;
  const [minutes, rest] = [Math.floor(total / 60), total % 60];
  return rest === 0 || minutes >= 10 ? `${minutes} min` : `${minutes} min ${rest} s`;
}
