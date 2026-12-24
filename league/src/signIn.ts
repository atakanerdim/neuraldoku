/**
 * Signing in begins with a ticket that stays in the browser and ends with a code that comes from
 * Google's page. Only both together open a session, so a code that someone else saw, or that was
 * sent to someone as a link, is worth nothing by itself.
 */
import type { Consent } from './consent';
import { readConsent } from './consent';
import type { Context } from './env';
import { DAY, MINUTE, Refusal } from './env';
import { googleAccount, googlePage } from './google';
import { fingerprint, hash, randomToken, sealed, unsealed, verifierFor } from './secrets';
import { CONSENT_VERSION, SEASON_KEPT } from '../../web/src/league/rules';
import { isOut } from './players';
import type { Player } from './players';
import { endOf, isOpen, latestSeason, openSeason } from './season';

const SIGN_IN_LASTS = 10 * MINUTE;

/** Travels to Google and back, so that nothing is stored for people who never finish. */
type State = { ticket: string; nonce: string; consent: Consent | null; until: number };

/** Returns the ticket, and the address of Google's page to go to. */
export async function beginSignIn(
  { env, now }: Context,
  back: string,
  body: { consent?: unknown },
) {
  const ticket = randomToken();
  const state: State = {
    ticket: await hash(ticket),
    nonce: randomToken(),
    consent: readConsent(body.consent),
    until: now + SIGN_IN_LASTS,
  };
  const { nonce } = state;
  const verifier = await verifierFor(env, nonce);
  return { ticket, url: await googlePage(env, back, await sealed(env, state), nonce, verifier) };
}

/** Google sends the browser here. Returns the address in the game to go on to. */
export async function returnFromGoogle(
  { env, now }: Context,
  back: string,
  query: URLSearchParams,
) {
  const page = (rest: string) => `${env.SITE_URL}#league/${rest}`;
  try {
    const state = await unsealed<State>(env, query.get('state') ?? '');
    const answer = query.get('code');
    if (!state || !answer || state.until < now) return page('not-signed-in');
    const { ticket, nonce, consent, until } = state;
    const verifier = await verifierFor(env, nonce);
    const account = await googleAccount(env, back, answer, nonce, verifier, now);
    const code = randomToken();
    await env.DB.prepare('INSERT OR REPLACE INTO sign_in VALUES (?, ?, ?, ?, ?)')
      .bind(
        ticket,
        await hash(code),
        await fingerprint(env, account),
        consent && JSON.stringify(consent),
        until,
      )
      .run();
    return page(`signed-in/${code}`);
  } catch {
    // The browser is on this server's address now; it must get back to the game in any case.
    return page('not-signed-in');
  }
}

export async function finishSignIn(context: Context, body: { ticket?: unknown; code?: unknown }) {
  const begun = await context.env.DB.prepare(
    `DELETE FROM sign_in WHERE ticket_hash = ? AND code_hash = ? AND expires_at > ?
     RETURNING fingerprint, consent`,
  )
    .bind(await hash(String(body.ticket)), await hash(String(body.code)), context.now)
    .first<{ fingerprint: string; consent: string | null }>();
  if (!begun) throw new Refusal(403, 'sign_in_expired');
  const consent = begun.consent === null ? null : (JSON.parse(begun.consent) as Consent);
  const player = await admit(context, begun.fingerprint, consent);
  return { session: await openSession(context, player) };
}

/** The player with this account; a new one only with consent and while a season is open. */
async function admit(context: Context, account: string, consent: Consent | null): Promise<string> {
  const { env } = context;
  const known = await env.DB.prepare('SELECT * FROM player WHERE fingerprint = ?')
    .bind(account)
    .first<Player>();
  if (known) {
    // Those who were removed cannot join, but they still reach their data.
    if (consent && !isOut(known, (await openSeason(context)).id)) {
      await join(context, known, consent);
    }
    return known.id;
  }
  // Nothing about someone who has not agreed is kept.
  if (!consent) {
    const open = isOpen(await latestSeason(context), context.now);
    throw new Refusal(404, open ? 'not_joined' : 'nothing_kept');
  }
  const season = await openSeason(context);
  const left = await env.DB.prepare('SELECT 1 FROM departed WHERE fingerprint = ? AND season = ?')
    .bind(account, season.id)
    .first();
  if (left) throw new Refusal(403, 'left_this_season');
  const id = randomToken();
  const added = await env.DB.prepare(
    `INSERT INTO player (id, fingerprint, season, consent_version, consented_at)
     VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING id`,
  )
    .bind(id, account, season.id, consent.version, context.now)
    .first();
  // Signed in on two devices at the same moment: the other one was first.
  if (!added) return admit(context, account, consent);
  await agreeToModels(context, id, consent.models);
  return id;
}

/** For players who agree again: a new season has begun, or the notice has changed. */
export async function join(context: Context, player: Player, consent: Consent) {
  const { env, now } = context;
  const season = await openSeason(context);
  if (isOut(player, season.id)) throw new Refusal(403, 'removed');
  await env.DB.batch([
    env.DB.prepare(
      'UPDATE player SET season = ?, consent_version = ?, consented_at = ? WHERE id = ?',
    ).bind(season.id, consent.version, now, player.id),
    // The data is kept longer now, and the sign-ins with it.
    env.DB.prepare('UPDATE session SET expires_at = max(expires_at, ?) WHERE player = ?').bind(
      endOf(season) + SEASON_KEPT,
      player.id,
    ),
  ]);
  await agreeToModels(context, player.id, consent.models);
}

/**
 * The time and the version are those of the first consent; joining again adds its own to the
 * player. Withdrawing deletes the copies here. Those the owner has downloaded live COPY_KEPT
 * at most.
 */
export async function agreeToModels({ env, now }: Context, player: string, agrees: boolean) {
  if (agrees) {
    await env.DB.prepare(
      `UPDATE player SET model_number = ?, models_consented_at = ?, models_version = ?
       WHERE id = ? AND model_number IS NULL`,
    )
      .bind(randomToken(), now, CONSENT_VERSION, player)
      .run();
    return;
  }
  await env.DB.batch(
    [
      'DELETE FROM model_game WHERE model_number = (SELECT model_number FROM player WHERE id = ?)',
      `UPDATE player SET model_number = NULL, models_consented_at = NULL, models_version = NULL
       WHERE id = ?`,
    ].map((sql) => env.DB.prepare(sql).bind(player)),
  );
}

/** Lasts as long as the player's data, so that they can always see it and delete it. */
async function openSession(context: Context, player: string): Promise<string> {
  const { env, now } = context;
  const season = await latestSeason(context);
  const session = randomToken();
  await env.DB.prepare('INSERT INTO session (hash, player, expires_at) VALUES (?, ?, ?)')
    .bind(
      await hash(session),
      player,
      Math.max(season ? endOf(season) + SEASON_KEPT : 0, now + DAY),
    )
    .run();
  return session;
}
