-- Seasons are loaded years ahead. Every visit looks for the one that is on, and would read them all.
CREATE UNIQUE INDEX season_start ON season (starts_at);
