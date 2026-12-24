-- Times are milliseconds since 1970, UTC. Hashes and fingerprints cannot be turned back.

CREATE TABLE season (
  id INTEGER PRIMARY KEY,
  starts_at INTEGER NOT NULL,
  weeks INTEGER NOT NULL
);

CREATE TABLE puzzle (
  season INTEGER NOT NULL REFERENCES season (id),
  week INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  level TEXT NOT NULL,
  givens TEXT NOT NULL,
  solution TEXT NOT NULL,
  -- JSON of the type Measures (src/board.ts). Used to notice copied games.
  measures TEXT NOT NULL,
  PRIMARY KEY (season, week, slot)
) WITHOUT ROWID;

CREATE TABLE player (
  id TEXT PRIMARY KEY,
  -- Of the number of the Google account.
  fingerprint TEXT NOT NULL UNIQUE,
  -- The last season the player agreed to join.
  season INTEGER NOT NULL REFERENCES season (id),
  consent_version TEXT NOT NULL,
  consented_at INTEGER NOT NULL,
  -- Only with the separate consent to measure the models: the number that replaces the player.
  model_number TEXT UNIQUE,
  models_consented_at INTEGER,
  models_version TEXT,
  nick TEXT,
  -- The nickname without case, accents and look-alikes, so that two cannot be confused.
  nick_key TEXT UNIQUE,
  nick_hidden INTEGER NOT NULL DEFAULT 0,
  owner INTEGER NOT NULL DEFAULT 0,
  -- The season the owner has taken the player out of, with those before it. The data stays until
  -- its time is up, so that this can be taken back.
  removed INTEGER REFERENCES season (id)
) WITHOUT ROWID;

-- Accounts whose data was deleted during a season. They cannot play the same puzzles again.
CREATE TABLE departed (
  fingerprint TEXT NOT NULL,
  season INTEGER NOT NULL,
  PRIMARY KEY (fingerprint, season)
) WITHOUT ROWID;

CREATE TABLE session (
  hash TEXT PRIMARY KEY,
  player TEXT NOT NULL REFERENCES player (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
CREATE INDEX session_player ON session (player);

-- A sign-in that Google has confirmed and the browser has yet to finish.
CREATE TABLE sign_in (
  -- The ticket stays in the browser that began; the code came to it through Google's page.
  ticket_hash TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  consent TEXT,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;

CREATE TABLE game (
  id TEXT PRIMARY KEY,
  player TEXT NOT NULL REFERENCES player (id) ON DELETE CASCADE,
  season INTEGER NOT NULL,
  week INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  -- Decides the player's own version of the puzzle.
  seed INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('playing', 'solved', 'left', 'expired')),
  ms INTEGER,
  hints INTEGER,
  moves TEXT,
  -- Null: counts. 'waiting': looks copied, the owner decides. Then 'accepted' or 'rejected'.
  review TEXT CHECK (review IN ('waiting', 'accepted', 'rejected')),
  UNIQUE (player, season, week, slot)
) WITHOUT ROWID;
-- Holds all that the ranking reads, so that it does not read the games as well.
CREATE INDEX game_result ON game (season, week, state, player, review, hints, ms);

-- Copies for measuring the models, without the player and without dates.
CREATE TABLE model_game (
  model_number TEXT NOT NULL,
  season INTEGER NOT NULL,
  -- The order in which the player played.
  number INTEGER NOT NULL,
  level TEXT NOT NULL,
  -- The original puzzle, and what turns it into the version that was played.
  givens TEXT NOT NULL,
  seed INTEGER NOT NULL,
  solved INTEGER NOT NULL,
  moves TEXT NOT NULL,
  PRIMARY KEY (model_number, number)
) WITHOUT ROWID;

CREATE TABLE report (
  player TEXT NOT NULL REFERENCES player (id) ON DELETE CASCADE,
  reporter TEXT NOT NULL REFERENCES player (id) ON DELETE CASCADE,
  -- The reporter's last season when it was made.
  season INTEGER NOT NULL,
  PRIMARY KEY (player, reporter)
) WITHOUT ROWID;

-- The ranking is worked out every few minutes, not on every visit. Week 0 is the whole season.
CREATE TABLE ranking (
  season INTEGER NOT NULL,
  week INTEGER NOT NULL,
  made_at INTEGER NOT NULL,
  body TEXT NOT NULL,
  PRIMARY KEY (season, week)
) WITHOUT ROWID;
