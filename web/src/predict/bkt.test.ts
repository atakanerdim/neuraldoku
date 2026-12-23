import { expect, test } from 'vitest';
import { bktModel } from './bkt';

test('the chances stay between 0 and 1 after a long run of successes', () => {
  // Close to certainty, rounding errors must not grow with every failure that follows.
  const skill = { known: 0.4, learn: 0.1, slip: 0.1, guess: 0.3 };
  const tracker = bktModel({ overall: skill, techniques: {} }).startPlayer();
  for (let attempt = 0; attempt < 80; attempt++) {
    tracker.observe({ technique: 'x-wing', success: attempt < 40 });
    expect(tracker.knownProbability('x-wing')).toBeLessThanOrEqual(1);
    expect(tracker.predict({ technique: 'x-wing' })).toBeGreaterThan(0);
    expect(tracker.predict({ technique: 'x-wing' })).toBeLessThan(1);
  }
});
