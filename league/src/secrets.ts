import type { Env } from './env';

const encoder = new TextEncoder();

export function base64url(bytes: ArrayBuffer | Uint8Array): string {
  const text = String.fromCharCode(...new Uint8Array(bytes));
  return btoa(text).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export const fromBase64url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** Too long to guess: 192 random bits. */
export const randomToken = () => base64url(crypto.getRandomValues(new Uint8Array(24)));

export const hash = async (text: string) =>
  base64url(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

/** A hash that only this server can compute. `purpose` keeps its uses apart. */
async function keyed(env: Env, purpose: 'account' | 'state' | 'verifier', text: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.FINGERPRINT_KEY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return base64url(await crypto.subtle.sign('HMAC', key, encoder.encode(`${purpose}:${text}`)));
}

/**
 * Of the number of a Google account. Nobody else can find out whether a certain account plays by
 * trying its number, as they could with a plain hash.
 */
export const fingerprint = (env: Env, account: string) => keyed(env, 'account', account);

/** The secret of one sign-in that Google asks for at its end (PKCE). */
export const verifierFor = (env: Env, nonce: string) => keyed(env, 'verifier', nonce);

/** Text that comes back from outside, with proof that it was written here. */
export async function sealed(env: Env, value: object): Promise<string> {
  const text = base64url(encoder.encode(JSON.stringify(value)));
  return `${text}.${await keyed(env, 'state', text)}`;
}

/** Null unless `text` was made by `sealed`. */
export async function unsealed<Value>(env: Env, text: string): Promise<Value | null> {
  const [body = '', proof] = text.split('.');
  // Compared as hashes, so that the time this takes says nothing about the right proof.
  if ((await hash(proof ?? '')) !== (await hash(await keyed(env, 'state', body)))) return null;
  return JSON.parse(new TextDecoder().decode(fromBase64url(body))) as Value;
}
