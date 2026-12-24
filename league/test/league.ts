/**
 * The league on this machine: the real server in Cloudflare's own runtime with a real D1 database.
 * Google is played by this file.
 */
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, URLSearchParams } from 'node:url';
import { build } from 'esbuild';
import { Miniflare, Response } from 'miniflare';
import type { Request } from 'miniflare';
import { generate } from '../../web/src/engine/generator';
import { formatGrid, parseGrid } from '../../web/src/engine/grid';
import { CONSENT_VERSION, LEVELS } from '../../web/src/league/rules';
import type { Move } from '../../web/src/league/rules';
import { base64url } from '../src/secrets';
import { measuresOf, standardPath } from '../scripts/measures';

const SITE = 'https://game.example/neuraldoku/';
const SERVER = 'https://league.example';
const CLIENT = 'client-1';
const SETTINGS = {
  FINGERPRINT_KEY: 'test key',
  GOOGLE_CLIENT_ID: CLIENT,
  GOOGLE_CLIENT_SECRET: 'secret',
};
export const START = Date.UTC(2027, 0, 4);
export const MINUTE = 60_000;
export const DAY = 24 * 60 * MINUTE;
export const WEEK = 7 * DAY;
export const PUZZLES = LEVELS.map((level, i) => generate(level, 11 + i));
const MEASURES = PUZZLES.map(({ givens }) => JSON.stringify(measuresOf(givens)));

export const CONSENT = {
  version: CONSENT_VERSION,
  terms: true,
  notice: true,
  models: false,
};

const bytesOf = (text: string) => new TextEncoder().encode(text);
const part = (value: object) => base64url(bytesOf(JSON.stringify(value)));

/** Google's part: one key pair, and a token for whoever signs in. */
class Google {
  private readonly keys = generateKeyPairSync('rsa', { modulusLength: 2048 });
  /** What the next token says; tests change it to forge one. */
  forged: Record<string, unknown> = {};
  /** Code → what it was given out for. */
  private readonly codes = new Map<string, { sub: string; nonce: string; challenge: string }>();

  /** The person picks an account on Google's page. Returns the address Google sends them to. */
  choose(page: string, sub: string): string {
    const query = new URL(page).searchParams;
    const code = `code-${this.codes.size}`;
    this.codes.set(code, {
      sub,
      nonce: query.get('nonce')!,
      challenge: query.get('code_challenge')!,
    });
    const state = query.get('state')!;
    return `${query.get('redirect_uri')}?${new URLSearchParams({ code, state }).toString()}`;
  }

  answer(path: string, body: URLSearchParams, now: number): Response {
    if (path === '/oauth2/v3/certs') {
      return Response.json({
        keys: [{ ...this.keys.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256' }],
      });
    }
    const given = this.codes.get(body.get('code')!);
    this.codes.delete(body.get('code')!);
    const challenge = createHash('sha256').update(body.get('code_verifier')!).digest('base64url');
    if (!given || given.challenge !== challenge) return new Response('', { status: 400 });
    const { sub, nonce } = given;
    const claims = {
      iss: 'https://accounts.google.com',
      aud: CLIENT,
      sub,
      nonce,
      email: `${sub}@mail.example`,
      exp: now / 1000 + 3600,
    };
    const head = part({ alg: 'RS256', kid: 'k1' });
    const signed = `${head}.${part(claims)}`;
    const signature = sign('sha256', bytesOf(signed), this.keys.privateKey);
    // A forged claim after signing breaks the signature; `resigned` signs it again.
    const { resigned, ...changes } = this.forged;
    const said = `${head}.${part({ ...claims, ...changes })}`;
    const proof = resigned ? sign('sha256', bytesOf(said), this.keys.privateKey) : signature;
    return Response.json({ id_token: `${said}.${base64url(proof)}` });
  }
}

export class League {
  now = START + 1000;
  readonly google = new Google();
  private readonly server: Miniflare;

  private constructor(code: string, site: string, port?: number) {
    this.server = new Miniflare({
      port,
      workers: [
        {
          config: {
            name: 'league',
            compatibilityDate: '2026-12-01',
            manifest: {
              mainModule: 'worker.js',
              modules: { 'worker.js': { type: 'esm', contents: code } },
            },
            env: {
              DB: { type: 'd1', id: 'league' },
              ...Object.fromEntries(
                Object.entries({ ...SETTINGS, SITE_URL: site }).map(([name, value]) => [
                  name,
                  { type: 'text', value },
                ]),
              ),
            },
          },
          dev: {
            outboundService: { type: 'fetcher', handler: (request) => this.outside(request) },
          },
        },
      ],
    });
  }

  /**
   * Starting the runtime takes a while, so the tests of a file share it and reset it. `port`: where
   * a browser reaches the server.
   */
  static async open(site = SITE, port?: number): Promise<League> {
    const entry = fileURLToPath(new URL('worker.ts', import.meta.url));
    const built = await build({ entryPoints: [entry], bundle: true, format: 'esm', write: false });
    const league = new League(built.outputFiles[0]!.text, site, port);
    const folder = new URL('../migrations/', import.meta.url);
    const schema = readdirSync(folder)
      .sort()
      .map((name) => readFileSync(new URL(name, folder), 'utf8'))
      .join('');
    const db = await league.db();
    const statements = schema.replace(/--.*$/gm, '').split(';');
    await db.batch(statements.filter((sql) => sql.trim()).map((sql) => db.prepare(sql)));
    return league;
  }

  /** An empty league at the start of its first season. */
  async reset() {
    this.now = START + 1000;
    this.google.forged = {};
    const db = await this.db();
    const tables = await this.tables();
    await db.batch([
      db.prepare('PRAGMA defer_foreign_keys = ON'),
      ...tables.map((name) => db.prepare(`DELETE FROM ${name}`)),
    ]);
    await this.addSeason(1, START);
  }

  db = () => this.server.getD1Database('DB');
  close = () => this.server.dispose();

  async addSeason(id: number, startsAt: number, weeks = 4) {
    const db = await this.db();
    await db.batch([
      db.prepare('INSERT INTO season VALUES (?, ?, ?)').bind(id, startsAt, weeks),
      ...[1, 2, 3, 4].flatMap((week) =>
        PUZZLES.map(({ givens, solution, rating }, slot) => {
          return db
            .prepare('INSERT INTO puzzle VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(
              id,
              week,
              slot,
              rating.level,
              formatGrid(givens),
              formatGrid(solution),
              MEASURES[slot]!,
            );
        }),
      ),
    ]);
  }

  private async outside(request: Request): Promise<Response> {
    const { hostname, pathname } = new URL(request.url);
    if (!hostname.endsWith('.googleapis.com')) return new Response('', { status: 404 });
    return this.google.answer(pathname, new URLSearchParams(await request.text()), this.now);
  }

  async ask<Answer = Record<string, unknown>>(
    route: string,
    { session, body }: { session?: string; body?: object } = {},
  ): Promise<{ status: number } & Answer> {
    const [method, path] = route.split(' ');
    const response = await this.server.dispatchFetch(`${SERVER}${path}`, {
      method,
      redirect: 'manual',
      headers: {
        'X-Now': String(this.now),
        ...(session && { Authorization: `Bearer ${session}` }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    const location = response.headers.get('Location');
    const answer = location ? { location } : ((await response.json()) as object);
    return { status: response.status, ...answer } as { status: number } & Answer;
  }

  cleanUp = () =>
    this.server.dispatchFetch(`${SERVER}/clean-up`, { headers: { 'X-Now': String(this.now) } });

  /** The whole way through Google's page and back. */
  async signIn(sub: string, consent: object | null = CONSENT) {
    const begun = await this.ask<{ ticket: string; url: string }>('POST /sign-in', {
      body: { consent },
    });
    const back = new URL(this.google.choose(begun.url, sub));
    const { location } = await this.ask<{ location: string }>(`GET ${back.pathname}${back.search}`);
    const code = location.split('/').at(-1);
    return this.ask<{ session: string; error?: string }>('POST /sign-in/finish', {
      body: { ticket: begun.ticket, code },
    });
  }

  /** A player with a nickname, ready to play. */
  async player(nick: string, consent: object = CONSENT): Promise<string> {
    const { session } = await this.signIn(`google-${nick}`, consent);
    await this.ask('POST /me/nick', { session, body: { nick } });
    return session;
  }

  /** Gives out a puzzle; `moves` solves it at this share of a practiced player's time. */
  async begin(session: string, slot: number, pace = 1) {
    const game = await this.ask<Game>('POST /games', { session, body: { slot } });
    return { ...game, moves: movesFor(game.givens, pace) };
  }

  hand(session: string, id: string, moves: readonly unknown[], left = false) {
    return this.ask<Result>(`POST /games/${id}`, { session, body: { moves, left } });
  }

  /** Plays a puzzle from beginning to end, with hints for the first digits. */
  async play(session: string, slot: number, { pace = 1, hints = 0 } = {}) {
    const { id, moves } = await this.begin(session, slot, pace);
    const helped = moves.flatMap(([t, , cell, digit], i): Move[] =>
      i < hints
        ? [
            [t, 'h', cell, digit],
            [t, 'p', cell, digit],
          ]
        : [[t, 'p', cell, digit]],
    );
    this.now += moves.at(-1)![0] * 1000;
    return this.hand(session, id, helped);
  }

  /** The nicknames in the public ranking, from the top. */
  async nicks(week = 1) {
    // By then the ranking is worked out again.
    this.now += 31 * MINUTE;
    const { rows } = await this.ask<Ranking>(`GET /ranking?week=${week}`);
    return rows.map((row) => row.nick);
  }

  async makeOwner(nick: string) {
    const db = await this.db();
    await db.prepare('UPDATE player SET owner = 1 WHERE nick = ?').bind(nick).run();
  }

  async all<Row = Record<string, unknown>>(sql: string): Promise<Row[]> {
    return (await (await this.db()).prepare(sql).all<Row>()).results;
  }

  private async tables(): Promise<string[]> {
    const rows = await this.all<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'`,
    );
    return rows.map((row) => row.name);
  }

  /** Everything in the database, as text. */
  async everything(): Promise<string> {
    const tables = await this.tables();
    return JSON.stringify(
      await Promise.all(tables.map((name) => this.all(`SELECT * FROM ${name}`))),
    );
  }
}

export type Ranking = {
  rows: { nick: string | null; solved: number; hints: number; ms: number }[];
};
export type Game = { id: string; level: string; givens: string; ms: number; error?: string };
export type Result = {
  state: string;
  ms: number;
  hints: number;
  waiting: boolean;
  error?: string;
};

export function movesFor(givens: string, pace: number) {
  let t = 0;
  return standardPath(parseGrid(givens)).map(
    ({ cell, digit, seconds }) =>
      [Math.round((t += seconds * pace)), 'p', cell, digit] as [number, 'p', number, number],
  );
}
