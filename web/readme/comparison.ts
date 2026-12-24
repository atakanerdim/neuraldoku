/** The chart of ml/reports/simulation.json, on a sheet of the app's paper. */
type Interval = { value: number; low: number; high: number };
type Row = { model: string; log_loss_vs_baseline: Interval };
export type Report = {
  tables: Record<string, Row[]>;
  stamp: { settings: { players: number; games: number } };
};

/** The rule each simulated world follows, and the model built on the same rule. */
const WORLDS = [
  { id: 'markov', title: 'Players follow a Markov chain', own: 'Markov chain' },
  { id: 'bkt', title: 'Players follow a hidden Markov model', own: 'Hidden Markov (BKT)' },
  { id: 'elo', title: 'Players follow Elo', own: 'Elo' },
];
const MODELS = ['Markov chain', 'Hidden Markov (BKT)', 'Elo', 'DKT (GRU)'];
const LIMIT = 'True probability (unreachable limit)';

const WIDTH = 1200;
const LEFT = 190;
const GAP = 48;
const PANEL = (WIDTH - LEFT - 24 - 2 * GAP) / 3;
const TOP = 132;
const ROW = 40;
const BOTTOM = TOP + ROW * MODELS.length;
const STEPS = [0.005, 0.01, 0.02, 0.05];
const OWN = 'var(--accent)';
const OTHERS = '#a97b91';

export function comparisonChart({ tables, stamp }: Report): string {
  const { players, games } = stamp.settings;
  const panels = WORLDS.map(({ id, title, own }, i) => {
    const left = LEFT + i * (PANEL + GAP);
    const gapOf = (model: string) =>
      tables[id]!.find((row) => row.model === model)!.log_loss_vs_baseline;
    // The gaps differ too much between the panels for one scale.
    const max = Math.max(...[...MODELS, LIMIT].map((model) => -gapOf(model).low));
    const step = STEPS.find((s) => max / s < 5)!;
    const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
    // The report gives model minus baseline; drawn the other way round, so that right is better.
    const x = (gap: number) => left + (Math.max(0, -gap) / max) * PANEL;
    const best = MODELS.reduce((a, b) => (gapOf(b).value < gapOf(a).value ? b : a));
    const limit = x(gapOf(LIMIT).value);

    const rows = MODELS.map((model, r) => {
      const { value, low, high } = gapOf(model);
      const y = TOP + ROW * (r + 0.5);
      const color = model === own ? OWN : OTHERS;
      return `
        <path d="M${x(high)} ${y}H${x(low)}" stroke="${color}" stroke-width="2"/>
        <circle cx="${x(value)}" cy="${y}" r="7" fill="${color}" stroke="var(--paper)" stroke-width="2"/>
        ${model === best ? `<text x="${x(high) - 12}" y="${y + 5}" text-anchor="end" font-weight="700">${(-value).toFixed(3)}</text>` : ''}`;
    });
    return `
      <text x="${left}" y="${TOP - 34}" font-weight="700" font-size="16">${title}</text>
      ${ticks
        .map(
          (tick) => `
        <path d="M${x(-tick)} ${TOP}V${BOTTOM}" stroke="var(--tile-line)"/>
        <text x="${x(-tick)}" y="${BOTTOM + 22}" text-anchor="middle" class="soft">${Number(tick.toFixed(3))}</text>`,
        )
        .join('')}
      <path d="M${limit} ${TOP}V${BOTTOM}" stroke="var(--ink-soft)" stroke-width="1.5" stroke-dasharray="6 4"/>
      <text x="${limit}" y="${TOP - 8}" text-anchor="middle" class="soft">best possible</text>
      ${rows.join('')}`;
  });

  return `
    <svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${BOTTOM + 64}" fill="var(--ink)" font-size="15" style="display:block;background:var(--paper);font-family:var(--font-text)">
      <style>.soft { fill: var(--ink-soft); font-size: 14px; }</style>
      <text x="24" y="38" font-size="22" font-weight="700">Each model beats the other two on its own kind of players; DKT, told no rule, keeps up</text>
      <circle cx="31" cy="62" r="7" fill="${OWN}"/>
      <text x="46" y="67">built on the rule the players follow</text>
      <circle cx="301" cy="62" r="7" fill="${OTHERS}"/>
      <text x="316" y="67">other models</text>
      ${MODELS.map((model, r) => `<text x="24" y="${TOP + ROW * (r + 0.5) + 5}" font-weight="600">${model}</text>`).join('')}
      ${panels.join('')}
      <text x="24" y="${BOTTOM + 48}" class="soft">Log loss saved per move against always answering the technique average; right is better, lines are 95% intervals, scales differ. ${players} simulated players, ${games} games each.</text>
    </svg>`;
}
