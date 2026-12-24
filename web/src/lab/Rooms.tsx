import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import styles from './Rooms.module.css';

type Room = {
  route: string;
  name: string;
  /** What is in there, and what it has to do with the player's own games. */
  about: string;
  picture: ReactNode;
};

/** Three by three tiles, some of them in another color. */
const tiles = (color: (index: number) => string) =>
  Array.from({ length: 9 }, (_, i) => (
    <rect
      key={i}
      x={18 + (i % 3) * 21}
      y={6 + Math.floor(i / 3) * 21}
      width="19"
      height="19"
      rx="5"
      fill={color(i)}
    />
  ));

/** A tile of the player on, or beside, a range of a model. */
const guess = (y: number, from: number, to: number, tile: number) => (
  <g key={y}>
    <rect x={from} y={y} width={to - from} height="9" rx="3" fill="var(--apricot)" />
    <rect
      x={tile}
      y={y - 2.5}
      width="14"
      height="14"
      rx="4"
      fill="var(--mint)"
      stroke="var(--dark)"
      strokeWidth="2.5"
    />
  </g>
);

const GROUPS: readonly { name: string; rooms: readonly Room[] }[] = [
  {
    name: 'How it studies you',
    rooms: [
      {
        route: '#lab',
        name: 'Its map of you',
        about: 'Every spot on it is a player. Your moves decide where Doku goes.',
        picture: (
          <>
            <ellipse cx="50" cy="37" rx="44" ry="32" fill="#94204f" />
            <ellipse cx="52" cy="39" rx="32" ry="22" fill="#e0525c" />
            <ellipse cx="54" cy="41" rx="20" ry="13" fill="#ffa26e" />
            <ellipse cx="56" cy="43" rx="8.5" ry="5.5" fill="#fff6d6" />
          </>
        ),
      },
      {
        route: '#models',
        name: 'Four opinions',
        about:
          'Four models watch the same moves of yours and disagree. See which one knows you best.',
        picture: (
          <>
            {guess(6, 8, 38, 60)}
            {guess(23, 24, 64, 56)}
            {guess(40, 34, 86, 48)}
            {guess(57, 44, 76, 54)}
          </>
        ),
      },
      {
        route: '#training',
        name: 'Train your own',
        about: 'A small network learns from your moves while you watch. You set how it learns.',
        picture: (
          <>
            {[
              [12, 56],
              [24, 60],
              [32, 46],
              [44, 48],
              [54, 30],
              [66, 34],
              [76, 16],
              [88, 20],
            ].map(([x, y]) => (
              <rect
                key={x}
                x={x! - 4}
                y={y! - 4}
                width="8"
                height="8"
                rx="2.5"
                fill="var(--mint)"
              />
            ))}
            <path
              d="M6 62C30 60 42 44 56 34S80 16 94 13"
              fill="none"
              stroke="var(--apricot)"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </>
        ),
      },
    ],
  },
  {
    name: 'How it plays',
    rooms: [
      {
        route: '#solver',
        name: 'Watch it solve',
        about:
          'A network that was never told the rules takes on the puzzle you just played. Watch it change its mind.',
        picture: tiles((i) =>
          i % 4 === 0 ? 'var(--butter)' : i % 3 === 1 ? '#ffd3b0' : '#ffb27a',
        ),
      },
      {
        route: '#break',
        name: 'Break it',
        about:
          'Take digits off the board until the network fails. Then play what it could not solve.',
        picture: tiles((i) => (i === 4 || i === 5 || i === 7 ? 'transparent' : '#ffb27a')),
      },
      {
        route: '#arena',
        name: 'Arena',
        about: 'A rulebook, that network and big language models on the same puzzles.',
        picture: (
          <>
            <rect x="8" y="40" width="26" height="30" rx="5" fill="var(--apricot)" />
            <rect x="37" y="14" width="26" height="56" rx="5" fill="var(--mint)" />
            <rect x="66" y="52" width="26" height="18" rx="5" fill="var(--butter)" />
          </>
        ),
      },
    ],
  },
];

/** The way around the lab: how it studies the player, and how it plays itself. */
export function Rooms({ current }: { current: string }) {
  const strip = useRef<HTMLElement>(null);
  // On a phone the strip is wider than the screen, so it opens with the current room in sight.
  useLayoutEffect(() => {
    const link = strip.current?.querySelector<HTMLElement>('[aria-current]');
    if (strip.current && link) {
      strip.current.scrollLeft =
        link.offsetLeft - (strip.current.clientWidth - link.offsetWidth) / 2;
    }
  }, [current]);

  return (
    <nav className={styles.strip} aria-label="Lab" ref={strip}>
      {GROUPS.map(({ name, rooms }) => (
        <div key={name} className={styles.group} role="group" aria-label={name}>
          <span aria-hidden="true">{name}</span>
          <ul>
            {rooms.map((room) => (
              <li key={room.route}>
                <a href={room.route} aria-current={room.route === current ? 'page' : undefined}>
                  {room.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** What else there is to see, for the end of a room. */
export function OtherRooms({ current }: { current: string }) {
  return (
    <section className={styles.others} aria-labelledby="others">
      <h2 id="others">More to see in the lab</h2>
      <ul>
        {GROUPS.flatMap(({ rooms }) => rooms)
          .filter(({ route }) => route !== current)
          .map(({ route, name, about, picture }) => (
            <li key={route}>
              <svg viewBox="0 0 100 74" aria-hidden="true">
                {picture}
              </svg>
              <p>
                <a href={route}>{name}</a>
                {about}
              </p>
            </li>
          ))}
      </ul>
    </section>
  );
}
