/** What the tests of the game and of the league measure on a page. */

/** A page of Playwright's. The league has a Playwright of its own, so this file imports neither. */
type Page = { evaluate<Result>(measure: () => Result): Promise<Result> };

/** From a phone with large letters over phones, tablets and small laptops to a large screen. */
export const WIDTHS = [240, 280, 320, 360, 390, 430, 600, 762, 930, 1024, 1180, 1366, 1920];

/** By how many pixels the page is wider than its place, which is the screen without the scroll bar. */
export const overflow = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, offsetWidth } = document.documentElement;
    return scrollWidth - offsetWidth;
  });

/** Texts that run into each other or a button, or out of the paper or the button they stand on. */
export const collisions = (page: Page) =>
  page.evaluate(() => {
    /** What only a screen reader finds, and the bar of a phone, which lies over the page on purpose. */
    const apart = (part: Element | null): boolean => {
      if (!part) return false;
      const { position, clipPath } = getComputedStyle(part);
      return position === 'fixed' || clipPath === 'inset(50%)' || apart(part.parentElement);
    };
    const texts: { text: string; part: Element; lines: DOMRect[] }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const part = node.parentElement!;
      const text = node.textContent!.trim();
      if (!text || !part.checkVisibility({ visibilityProperty: true })) continue;
      if (part.closest('.table-wrap') || apart(part)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      // Only as high as the letters: the lines of a title overlap, its letters do not.
      const high = 0.8 * parseFloat(getComputedStyle(part).fontSize);
      const lines = [...range.getClientRects()].map(
        ({ x, y, width, height }) => new DOMRect(x, y + (height - high) / 2, width, high),
      );
      texts.push({ text: text.slice(0, 30), part, lines });
    }
    // One without a text of its own lies over what it is about, on purpose.
    const buttons = [...document.querySelectorAll('button, .button')]
      .filter((button) => button.checkVisibility({ visibilityProperty: true }) && !apart(button))
      .filter((button) => button.textContent.trim())
      .map((button) => ({ button, box: button.getBoundingClientRect() }));
    const meet = (a: DOMRect, b: DOMRect) => {
      const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const high = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      return wide > 1 && high > 0.4 * Math.min(a.height, b.height);
    };
    const found = texts.flatMap(({ text, part, lines }, i) => {
      const box = part.closest('.paper, button')?.getBoundingClientRect();
      const out = box && lines.some((a) => a.left < box.left - 1 || a.right > box.right + 1);
      const over = texts
        .slice(i + 1)
        .filter((other) => lines.some((a) => other.lines.some((b) => meet(a, b))));
      const under = buttons.filter(
        ({ button, box }) => !button.contains(part) && lines.some((a) => meet(a, box)),
      );
      return [
        ...(out ? [`"${text}" sticks out`] : []),
        ...over.map((o) => `"${text}" on "${o.text}"`),
        ...under.map(({ button }) => `"${text}" under the button "${button.textContent}"`),
      ];
    });
    return [...new Set(found)];
  });

/** Drawings on the page that take up next to no room, by the text that they stand in. */
export const squashed = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('svg')]
      .filter((drawing) => {
        const { width, height } = drawing.getBoundingClientRect();
        return drawing.checkVisibility() && (width < 12 || height < 6);
      })
      .map((drawing) => drawing.closest('li, p, a, button, section, main')?.textContent),
  );

/**
 * Names that more than one part of the page has for the move to the next page. The browser then
 * leaves the whole motion out.
 */
export const namedTwice = (page: Page) =>
  page.evaluate(() => {
    const names = [...document.querySelectorAll('*')]
      .filter((part) => part.checkVisibility())
      .map((part) => getComputedStyle(part).getPropertyValue('view-transition-name'))
      .filter((name) => name && name !== 'none');
    return names.filter((name, i) => names.indexOf(name) !== i);
  });
