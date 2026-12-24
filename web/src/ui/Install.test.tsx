import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { placeOf } from '../platform/install';
import { Install } from './Install';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const ANDROID = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';
const CHROME = `${ANDROID} Chrome/143.0.0.0 Mobile Safari/537.36`;

const visit = (userAgent: string, more = {}) =>
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 5, ...more });
const show = () => render(<Install place={placeOf()} />);
const card = (name: string) => screen.queryByRole('heading', { name });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each([
  ['Safari on an iPhone', `${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`, 'apple'],
  ['Chrome on Android', CHROME, 'android'],
  ['LinkedIn on an iPhone', `${IPHONE} Mobile/15E148 [LinkedInApp]/9.31`, 'inside-app'],
  ['LinkedIn on Android', `${CHROME} [LinkedInApp]/4.1`, 'inside-app'],
  [
    'an app that does not say its name',
    'Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Chrome/143.0.0.0',
    'inside-app',
  ],
  ['a computer', 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/143.0.0.0', 'computer'],
])('knows %s', (_, agent, place) => {
  visit(agent);
  expect(placeOf()).toBe(place);
});

test('says nothing in the Android app and once the site is on the Home Screen', () => {
  visit(CHROME);
  vi.stubEnv('MODE', 'android');
  expect(show().container).toBeEmptyDOMElement();
  vi.unstubAllEnvs();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(display-mode: standalone)',
  }));
  expect(show().container).toBeEmptyDOMElement();
});

test('a phone gets its own steps, a computer those for both phones', () => {
  visit(IPHONE);
  const { unmount } = show();
  expect(card('iPhone or iPad')).toBeInTheDocument();
  expect(card('Android')).toBeNull();
  unmount();
  visit('Mozilla/5.0 (X11; Linux x86_64)', { maxTouchPoints: 0 });
  show();
  expect(card('iPhone or iPad')).toBeInTheDocument();
  expect(card('Android')).toBeInTheDocument();
});

test('inside another app the way out comes first, with the address to copy', async () => {
  const writeText = vi.fn(() => Promise.resolve());
  visit(`${IPHONE} [LinkedInApp]/9.31`, { clipboard: { writeText } });
  show();
  expect(card('First, open this page in your browser')).toBeInTheDocument();
  expect(card('iPhone or iPad')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Copy the address' }));
  expect(await screen.findByText('Copied.')).toBeInTheDocument();
  expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/#install`);
});

test('when Chrome offers to install, one button does it; after a no the steps are there', async () => {
  visit(CHROME);
  show();
  const offer = (outcome: string) => {
    const prompt = vi.fn(() => Promise.resolve());
    const event = new Event('beforeinstallprompt', { cancelable: true });
    act(
      () =>
        void window.dispatchEvent(
          Object.assign(event, { prompt, userChoice: Promise.resolve({ outcome }) }),
        ),
    );
    return prompt;
  };
  const press = () => fireEvent.click(screen.getByRole('button', { name: 'Install' }));

  const refused = offer('dismissed');
  press();
  expect(refused).toHaveBeenCalledOnce();
  expect(screen.getAllByRole('listitem')).toHaveLength(3);

  offer('accepted');
  press();
  expect(await screen.findByRole('status')).toHaveTextContent('Your phone is adding it.');
});
