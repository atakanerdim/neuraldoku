/** The server as it is, except that a test can set the clock and start the daily cleanup. */
import { cleanUp } from '../src/cleanup';
import type { Env } from '../src/env';
import { answer } from '../src/router';

export default {
  async fetch(request, env) {
    const context = { env, now: Number(request.headers.get('X-Now') ?? Date.now()) };
    if (new URL(request.url).pathname !== '/clean-up') return answer(request, context);
    await cleanUp(context);
    return new Response();
  },
} satisfies ExportedHandler<Env>;
