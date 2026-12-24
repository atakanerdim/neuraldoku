/** What the page says when the server turns something down. */
const SENTENCES: Record<string, string> = {
  offline: 'The league’s server cannot be reached. Check your connection and try again.',
  server_error: 'Something went wrong on the league’s server. Try again in a while.',
  no_storage:
    'This browser does not allow the site to save anything, so it cannot keep you signed in. Allow it in the browser’s settings and try again.',
  too_many_requests: 'That was a lot at once. Wait a minute and try again.',
  no_season: 'No season is on right now.',
  signed_out: 'You are signed out. Sign in again to go on with your nickname.',
  sign_in_expired: 'The sign-in took too long or was already used. Try again.',
  'not-signed-in': 'You were not signed in. Nothing was stored. You can try again.',
  not_joined:
    'This Google Account has not joined yet. To join, read the terms and the privacy notice first.',
  nothing_kept: 'The league keeps nothing about this Google Account.',
  left_this_season:
    'This Google Account has left the league or was removed from it. It can join again when the next season starts.',
  old_consent:
    'The terms or the privacy notice have changed. Reload the page, read them and agree again.',
  consent_missing: 'To play this season, read the terms and the privacy notice and agree again.',
  bad_nick: 'Use 3 to 16 letters and digits. Spaces, dots and dashes may stand between them.',
  refused_nick:
    'This nickname cannot be used. Pick another, without a telephone number, a date of birth or a web address.',
  nick_taken: 'Someone has this nickname or one that looks the same. Pick another.',
  no_nick: 'Pick a nickname first.',
  already_played: 'You have already played this puzzle.',
  no_game: 'This game is no longer there.',
  too_late: 'The game came in more than three hours after it began, so it does not count.',
  removed: 'You were removed from the league for this season.',
  no_player: 'No player has this nickname. Write it exactly as it is in the ranking.',
  already_removed: 'This player is removed already.',
  no_time_to_object:
    'It is too late for this. The data is deleted 30 days after the season, and a player needs 14 days to object.',
  is_owner: 'The owner of the league cannot be removed.',
  bad_moves: 'The server could not follow the moves of this game, so it does not count.',
  not_solved: 'The server does not get the solution from these moves, so the game does not count.',
};

export const sentenceFor = (code: string) => SENTENCES[code] ?? SENTENCES.server_error!;

export const placeName = (place: number) => {
  const tens = place % 100;
  const ending = tens > 10 && tens < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th');
  return `${place}${ending}`;
};

export const hintCount = (hints: number) =>
  hints === 0 ? 'no hints' : hints === 1 ? '1 hint' : `${hints} hints`;
