/** Sign in with Google: the player signs in on Google's own page, which sends us a signed answer. */
import type { Env } from './env';
import { Refusal } from './env';
import { fromBase64url, hash } from './secrets';

const PAGE = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKENS = 'https://oauth2.googleapis.com/token';
const KEYS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

type Secrets = { state: string; nonce: string; verifier: string };

export async function googlePage(env: Env, back: string, { state, nonce, verifier }: Secrets) {
  const url = new URL(PAGE);
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: back,
    response_type: 'code',
    // Google asks for `email` or `profile` next to `openid`; the address is not kept.
    scope: 'openid email',
    prompt: 'select_account',
    state,
    nonce,
    code_challenge: await hash(verifier),
    code_challenge_method: 'S256',
  }).toString();
  return url.toString();
}

/** The number of the Google account that signed in. It never changes, unlike the address. */
export async function googleAccount(
  env: Env,
  back: string,
  code: string,
  { nonce, verifier }: Omit<Secrets, 'state'>,
  now: number,
): Promise<string> {
  const response = await fetch(TOKENS, {
    method: 'POST',
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: back,
      grant_type: 'authorization_code',
      code_verifier: verifier,
    }),
  });
  if (!response.ok) throw new Refusal(403, 'google_failed');
  const { id_token } = await response.json<{ id_token?: string }>();
  return accountIn(id_token ?? '', { audience: env.GOOGLE_CLIENT_ID, nonce, now });
}

type Claims = { iss?: string; aud?: string; sub?: string; exp?: number; nonce?: string };

const parsePart = <T>(part: string) =>
  JSON.parse(new TextDecoder().decode(fromBase64url(part))) as T;

async function accountIn(
  token: string,
  { audience, nonce, now }: { audience: string; nonce: string; now: number },
): Promise<string> {
  const refusal = new Refusal(403, 'google_failed');
  const [head, body, signature] = token.split('.');
  if (!head || !body || !signature) throw refusal;
  const { alg, kid } = parsePart<{ alg?: string; kid?: string }>(head);
  if (alg !== 'RS256') throw refusal;

  const response = await fetch(KEYS, { cf: { cacheTtl: 3600, cacheEverything: true } });
  const { keys } = await response.json<{ keys: (JsonWebKey & { kid: string })[] }>();
  const jwk = keys.find((key) => key.kid === kid);
  if (!jwk) throw refusal;
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', jwk, algorithm, false, ['verify']);
  const signed = new TextEncoder().encode(`${head}.${body}`);
  if (!(await crypto.subtle.verify(algorithm, key, fromBase64url(signature), signed))) {
    throw refusal;
  }

  const claims = parsePart<Claims>(body);
  const fits =
    ISSUERS.includes(claims.iss ?? '') &&
    claims.aud === audience &&
    claims.nonce === nonce &&
    (claims.exp ?? 0) * 1000 > now;
  if (!fits || !claims.sub) throw refusal;
  return claims.sub;
}
