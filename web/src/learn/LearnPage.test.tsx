import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import LearnPage from './LearnPage';

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const doku = () => screen.getByRole('status');

test('four little tasks teach the rules, and a game can follow', () => {
  const onPlay = vi.fn();
  render(<LearnPage waiting={false} starting={false} onPlay={onPlay} />);

  // A wrong digit is explained, and the task stays open.
  press('7');
  expect(doku()).toHaveTextContent('No, this box has a 7 already.');
  press('5');
  expect(doku()).toHaveTextContent('Yes, the 5!');
  expect(screen.queryByRole('group', { name: 'Digits' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();

  press('Next');
  expect(screen.getByRole('heading', { name: 'So does every row.' })).toHaveFocus();
  // The digit keys work as in the game.
  fireEvent.keyDown(window, { code: 'Digit9' });
  press('Next');
  fireEvent.keyDown(window, { code: 'Numpad8' });
  press('Next');

  const board = within(screen.getByRole('group', { name: /^There is a 4 at row 2, column 3;/ }));
  expect(board.getAllByRole('button')).toHaveLength(6);
  press('Row 7, column 7');
  expect(doku()).toHaveTextContent('No, this row has a 4 already.');
  press('Row 9, column 9');
  expect(doku()).toHaveTextContent('No, this column has a 4 already.');
  press('Row 9, column 7');
  expect(doku()).toHaveTextContent('Found it!');

  press('Got it');
  press('Play an easy one');
  expect(onPlay).toHaveBeenCalledOnce();
});

test('with a game open, the last button leads back to it', () => {
  render(<LearnPage waiting starting={false} onPlay={() => undefined} />);
  for (const digit of ['5', '9', '8']) {
    press(digit);
    press('Next');
  }
  press('Row 9, column 7');
  press('Got it');
  expect(screen.getByRole('button', { name: 'Go on with your game' })).toBeEnabled();
});
