import type { MouseEvent, ReactNode } from 'react';
import { Doku } from '../doku/Doku';
import { leagueInMenu } from '../league/server';
import { isStill } from '../ui/motion';
import styles from './Shell.module.css';

type Section = {
  name: string;
  /** The first route is the section's own page; the others are reached from there. */
  routes: readonly string[];
  icon: ReactNode;
};

const SECTIONS: readonly Section[] = [
  {
    name: 'Play',
    routes: ['', '#game', '#daily', '#learn', '#install'],
    icon: [0, 1, 2].flatMap((y) =>
      [0, 1, 2].map((x) => (
        <rect
          key={`${x}${y}`}
          x={2.5 + x * 6.6}
          y={2.5 + y * 6.6}
          width="5.6"
          height="5.6"
          rx="1.5"
        />
      )),
    ),
  },
  {
    name: 'You',
    routes: ['#profile', '#example', '#records'],
    icon: (
      <>
        <rect
          x="3.5"
          y="5"
          width="11"
          height="15"
          rx="2.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          transform="rotate(-9 9 12)"
        />
        <rect x="9" y="4" width="11.5" height="15.5" rx="2.5" transform="rotate(8 15 12)" />
      </>
    ),
  },
  {
    name: 'Lab',
    routes: ['#lab', '#pick', '#models', '#training', '#solver', '#break', '#arena'],
    icon: (
      <>
        <g fill="none" stroke="currentColor" strokeWidth="2">
          <ellipse cx="12" cy="12" rx="10" ry="8.5" />
          <ellipse cx="13" cy="13" rx="6" ry="4.8" />
        </g>
        <circle cx="14" cy="13.5" r="1.9" />
      </>
    ),
  },
];

const LEAGUE: Section = {
  name: 'League',
  routes: ['#league'],
  icon: (
    <>
      <rect x="2.5" y="12" width="5.8" height="8.5" rx="1.5" />
      <rect x="9.1" y="4" width="5.8" height="16.5" rx="1.5" />
      <rect x="15.7" y="15" width="5.8" height="5.5" rx="1.5" />
    </>
  ),
};

/** The frame around every page except a game in progress: the name and the main menu. */
export function Shell({ route, children }: { route: string; children: ReactNode }) {
  const sections = leagueInMenu() ? [...SECTIONS, LEAGUE] : SECTIONS;
  // What follows a slash is a page inside a page.
  const [page = ''] = route.split('/');
  /** A link that leads to the top of its page when that is the one on the screen. */
  const link = (to: string) => ({
    href: to || '#',
    onClick: (event: MouseEvent) => {
      if (to !== route || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: isStill() ? 'auto' : 'smooth' });
    },
  });
  return (
    <div className={styles.shell}>
      <header className={styles.top}>
        <a {...link('')} className={styles.logo}>
          <Doku look={{ x: 0, y: 0.1 }} />
          Neuraldoku
        </a>
        <nav aria-label="Main navigation" className={styles.tabs}>
          {sections.map(({ name, routes, icon }) => (
            <a
              key={name}
              {...link(routes[0]!)}
              aria-current={
                route === routes[0] ? 'page' : routes.includes(page) ? 'true' : undefined
              }
            >
              <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                {icon}
              </svg>
              {name}
            </a>
          ))}
        </nav>
      </header>
      {children}
    </div>
  );
}
