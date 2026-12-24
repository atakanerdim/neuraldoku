import type { Env } from './env';
import { cleanUp } from './cleanup';
import { answer } from './router';

export default {
  fetch: (request, env) => answer(request, { env, now: Date.now() }),
  scheduled: (_, env) => cleanUp({ env, now: Date.now() }),
} satisfies ExportedHandler<Env>;
