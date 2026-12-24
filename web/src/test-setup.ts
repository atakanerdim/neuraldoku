import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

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
