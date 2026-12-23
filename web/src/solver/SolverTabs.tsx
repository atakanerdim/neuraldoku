import styles from './Solver.module.css';

/** The pages built on the solver network. The main menu has one link, "Solver", for all of them. */
export const SOLVER_PAGES = [
  { route: '#solver', name: 'Watch it think' },
  { route: '#break', name: 'Break it' },
  { route: '#arena', name: 'Arena' },
] as const;

type Props = { current: (typeof SOLVER_PAGES)[number]['route'] };

export function SolverTabs({ current }: Props) {
  return (
    <nav aria-label="Solver pages" className={styles.tabs}>
      {SOLVER_PAGES.map(({ route, name }) => (
        <a key={route} href={route} aria-current={route === current ? 'page' : undefined}>
          {name}
        </a>
      ))}
    </nav>
  );
}
