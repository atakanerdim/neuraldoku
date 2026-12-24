/** The picture that chats and social networks show under a link to the site. */

/** In pixels. index.html says it, too. */
export const LINK_SIZE = { width: 1200, height: 630 };

/** The top of a sudoku. */
const ROWS = '8319...6.' + '2.4.8.73.' + '7693...14';

const STYLE = `
  body {
    height: ${LINK_SIZE.height}px;
    overflow: hidden;
    white-space: nowrap;
  }
  .words {
    position: absolute;
    inset: 0 auto 0 64px;
    display: grid;
    gap: 30px;
    align-content: center;
  }
  .words h1 {
    font-size: 84px;
    line-height: 1.06;
  }
  .words p {
    font: 600 38px/1.3 var(--font-text);
  }
  .rival {
    position: absolute;
    top: 52px;
    left: 692px;
    width: 444px;
  }
  .rival > svg {
    display: block;
    width: 400px;
    margin: 0 auto -240px;
  }
  .slip {
    position: relative;
    height: 460px;
    padding: 78px 40px;
    border-radius: 30px;
    background: #ffffff;
    box-shadow: 0 10px 30px rgb(43 7 24 / 0.3);
    color: var(--dark);
    font: 600 38px/1.25 var(--font-text);
  }
  .slip i {
    position: absolute;
    top: -30px;
    left: 62px;
    width: 88px;
    height: 60px;
    border-radius: 22px;
    background: var(--apricot);
    box-shadow:
      0 9px 0 var(--rust),
      0 14px 16px rgb(43 7 24 / 0.22);
  }
  .slip i + i {
    right: 62px;
    left: auto;
  }
  .slip b {
    display: block;
    margin-bottom: 16px;
    color: var(--accent);
    font: 400 100px/1 var(--font-title);
    letter-spacing: -0.02em;
  }
  .board {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 7px;
    margin-top: 34px;
  }
  .board div {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
  }
  .board span {
    display: grid;
    place-items: center;
    height: 37px;
    border-radius: 8px;
    background: var(--tile);
    font-size: 25px;
    font-weight: 700;
  }
`;

const box = (left: number) =>
  [0, 9, 18]
    .flatMap((row) => [...ROWS.slice(row + left, row + left + 3)])
    .map((digit) => `<span>${digit === '.' ? '' : digit}</span>`)
    .join('');

/** Doku with a slip in its hands. `face` is its drawing, taken from a page of the app. */
export const linkPicture = (face: string) => `
  <style>${STYLE}</style>
  <div class="words">
    <h1>A sudoku<br />rival that<br />studies you</h1>
    <p>It guesses your time.<br />Can you beat it?</p>
  </div>
  <div class="rival">
    ${face}
    <div class="slip">
      <i></i><i></i>
      <b>14 min</b>
      is my guess for you.
      <div class="board">${[0, 3, 6].map((left) => `<div>${box(left)}</div>`).join('')}</div>
    </div>
  </div>
`;
