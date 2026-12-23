const compact = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 3 });
const scientific = new Intl.NumberFormat('en-US', {
  notation: 'scientific',
  maximumSignificantDigits: 2,
});
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 0 });

export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '∞';
  const size = Math.abs(value);
  return size !== 0 && (size >= 1e5 || size < 1e-4)
    ? scientific.format(value)
    : compact.format(value);
}

export const formatPercent = (value: number) => percent.format(value);

/** For a model's belief: near-certainty is never shown as certainty. */
export function formatChance(value: number): string {
  if (value > 0 && value < 0.005) return '<1%';
  if (value < 1 && value >= 0.995) return '>99%';
  return formatPercent(value);
}
