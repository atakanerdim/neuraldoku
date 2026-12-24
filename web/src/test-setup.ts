import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);
// A page that calculates takes longer than the usual second on a busy machine.
configure({ asyncUtilTimeout: 4000 });

// jsdom has no layout and does not implement scrolling.
Element.prototype.scrollIntoView = () => undefined;
window.scrollTo = () => undefined;
// jsdom knows the dialog element, but not how to open and close it.
HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
// Less motion, so that no test waits for an animation.
window.matchMedia = (query) =>
  Object.assign(new EventTarget(), {
    matches: query.includes('prefers-reduced-motion'),
  }) as MediaQueryList;
