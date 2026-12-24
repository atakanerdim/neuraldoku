import { CONSENT_VERSION, NEEDED } from '../../web/src/league/rules';
import { Refusal } from './env';

/** One box each. Only `models` may stay empty. */
export type Consent = { version: string; models: boolean };

/** Null if the request holds no consent: the person says they have joined before. */
export function readConsent(input: unknown): Consent | null {
  if (input === undefined || input === null) return null;
  const boxes = input as Record<string, unknown>;
  if (boxes.version !== CONSENT_VERSION) throw new Refusal(400, 'old_consent');
  if (NEEDED.some((box) => boxes[box] !== true)) throw new Refusal(400, 'consent_missing');
  return { version: CONSENT_VERSION, models: boxes.models === true };
}
