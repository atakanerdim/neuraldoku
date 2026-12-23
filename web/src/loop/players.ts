/**
 * Simulated players for measuring the game's loop. This is NOT real player data: every number is
 * an assumption. The average player is the one the game starts from (predict/parameters.ts).
 */
import type { Chances } from '../engine/choose';
import { normal } from '../engine/random';
import type { Random } from '../engine/random';
import { TECHNIQUES } from '../engine/techniques';
import type { Technique } from '../engine/techniques';
import { sigmoid } from '../predict/elo';
import { STARTING_PARAMETERS } from '../predict/parameters';

export type SimulatedPlayer = {
  /** Overall ability in log-odds, 0 for the average player; null if the kind has none. */
  ability: number | null;
  /** The true chance of success with each technique, which no model gets to see. */
  chances(): Chances;
  /** Called after every attempt. */
  practice(technique: Technique): void;
};

export const perTechnique = <T>(value: (technique: Technique) => T) =>
  Object.fromEntries(TECHNIQUES.map(({ id }) => [id, value(id)])) as Record<Technique, T>;

/** Elo's difficulty of a technique: the log-odds against the average player. */
export const difficultyOf = (technique: Technique) =>
  STARTING_PARAMETERS.elo.difficulty[technique] ?? STARTING_PARAMETERS.elo.usualDifficulty;

/** Standard deviations in log-odds: between players, and between the techniques of one player. */
export const SPREAD = { ability: 1, skill: 0.5 };

/** What a learning player gains in a technique with every attempt, in log-odds. */
const LEARNING = 0.02;

/** Built the way Elo sees players: an overall ability plus a skill in every technique. */
function eloPlayer(random: Random, learning: number): SimulatedPlayer {
  const ability = SPREAD.ability * normal(random);
  const logOdds = perTechnique(
    (technique) => ability + SPREAD.skill * normal(random) - difficultyOf(technique),
  );
  return {
    ability,
    chances: () => perTechnique((technique) => sigmoid(logOdds[technique])),
    practice: (technique) => void (logOdds[technique] += learning),
  };
}

/** Built the way BKT sees players: a technique is either known or not, and practice teaches it. */
function bktPlayer(random: Random): SimulatedPlayer {
  const { techniques, overall } = STARTING_PARAMETERS.bkt;
  const skill = perTechnique((technique) => techniques[technique] ?? overall);
  const known = perTechnique((technique) => random() < skill[technique].known);
  return {
    ability: null,
    chances: () => perTechnique((t) => (known[t] ? 1 - skill[t].slip : skill[t].guess)),
    practice: (technique) => {
      if (!known[technique]) known[technique] = random() < skill[technique].learn;
    },
  };
}

export const PLAYER_KINDS = {
  /** Never gets better, so getting to know them has a fixed answer. */
  steady: (random: Random) => eloPlayer(random, 0),
  learning: (random: Random) => eloPlayer(random, LEARNING),
  'all-or-nothing': bktPlayer,
};
export type PlayerKind = keyof typeof PLAYER_KINDS;
