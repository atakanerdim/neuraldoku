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

/**
 * Of the number of a Google account. Unlike a plain hash, only this server can compute it, so
 * nobody can find out whether a certain account plays by trying its number.
 */
export async function fingerprint(env: Env, account: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.FINGERPRINT_KEY),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return base64url(await crypto.subtle.sign('HMAC', key, encoder.encode(account)));
}
