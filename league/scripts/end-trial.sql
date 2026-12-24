-- Ends season 1, in which the owner tried the league, before season 2 opens. Everything from it is
-- deleted. The owner has agreed to the same notice and stays, with the nickname.
-- Season 2 has to be loaded first.
UPDATE player SET season = 2 WHERE owner = 1;
DELETE FROM player WHERE season = 1;
DELETE FROM game WHERE season = 1;
DELETE FROM model_game WHERE season = 1;
DELETE FROM report WHERE season = 1;
DELETE FROM departed WHERE season = 1;
DELETE FROM ranking WHERE season = 1;
DELETE FROM puzzle WHERE season = 1;
DELETE FROM season WHERE id = 1;
