export type Env = {
  DB: D1Database;
  /** Requests per address and minute; the address is not stored. */
  LIMITER?: RateLimit;
  /** Where the game is, with a slash at the end. */
  SITE_URL: string;

  // Secrets.
  /** Without it, fingerprints cannot be compared with anything. Losing it locks everyone out. */
  FINGERPRINT_KEY: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
};

/** What a request works with. The time is passed in so that tests can set it. */
export type Context = { env: Env; now: number };

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** A request that is turned down; `code` is what the page shows a sentence for. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** Something the page always sends as text. */
export function textOf(input: unknown): string {
  if (typeof input !== 'string') throw new Refusal(400, 'bad_request');
  return input;
}
