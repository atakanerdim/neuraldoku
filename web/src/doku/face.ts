/** The shapes of Doku's face, for the drawing on the page (Doku.tsx) and the one on a canvas. */

export type Mood = 'calm' | 'smug' | 'glad' | 'wow' | 'hmm' | 'sleep' | 'sore';

export type Face = {
  /** How far the lids are down, from 0 to 1, and how much they slant towards the nose. */
  lid: number;
  slant?: number;
  /** Sizes of the eyes and the pupils; 1 is normal. */
  eye?: number;
  pupil?: number;
  /** A path across the three tiles at the bottom: a line, or a shape if the mouth is open. */
  mouth: string;
  open?: boolean;
};

export const FACES: Record<Mood, Face> = {
  calm: { lid: 0.1, mouth: 'M66 240Q150 286 234 240' },
  smug: { lid: 0.44, mouth: 'M84 258Q176 282 236 222' },
  glad: {
    lid: 0,
    eye: 1.04,
    pupil: 1.16,
    mouth: 'M58 224H242Q236 286 150 286T58 224Z',
    open: true,
  },
  wow: { lid: 0, eye: 1.16, pupil: 0.62, mouth: 'M150 218a27 31 0 1 1-.1 0Z', open: true },
  hmm: { lid: 0.26, mouth: 'M96 252Q122 236 150 252T206 250' },
  sleep: { lid: 1, mouth: 'M136 252Q150 262 164 252' },
  sore: { lid: 0.3, slant: 15, pupil: 0.94, mouth: 'M74 268Q150 220 226 268' },
};

export const TILE = 94;
export const at = (i: number) => 3 + i * 100;
/** Center of a tile, along either axis. */
export const mid = (i: number) => at(i) + TILE / 2;

/** The colors of Doku.module.css. */
const COLORS = {
  top: '#ffb27a',
  edge: '#e8874b',
  cover: '#f7a36a',
  dark: '#2b0718',
  cheek: '#ff8f6b',
  tongue: '#ff6b6b',
};

type Place = { x: number; y: number; width: number; look?: { x: number; y: number } };

/** Draws the face on a canvas, `width` wide with its top left corner at `x`, `y`. */
export function paintDoku(
  context: CanvasRenderingContext2D,
  mood: Mood,
  { x, y, width, look = { x: 0, y: 0.2 } }: Place,
) {
  const { lid, slant = 0, eye = 1, pupil = 1, mouth, open } = FACES[mood];
  const circle = (cx: number, cy: number, r: number, color: string) => {
    context.beginPath();
    context.arc(cx, cy, r, 0, 2 * Math.PI);
    context.fillStyle = color;
    context.fill();
  };
  const tile = (column: number, row: number, down = 0) => {
    context.beginPath();
    context.roundRect(at(column), at(row) + down, TILE, TILE, 20);
  };
  /** Draws inside the shape that has just been outlined. */
  const inside = (draw: () => void) => {
    context.save();
    context.clip();
    draw();
    context.restore();
  };

  context.save();
  context.translate(x, y);
  context.scale(width / 300, width / 300);
  for (const row of [0, 1, 2])
    for (const column of [0, 1, 2]) {
      tile(column, row, 9);
      context.fillStyle = COLORS.edge;
      context.fill();
      tile(column, row);
      context.fillStyle = COLORS.top;
      context.fill();
    }

  for (const column of [0, 2]) {
    const [cx, cy] = [mid(column), mid(0) + 2];
    context.beginPath();
    context.arc(cx, cy, 35 * eye, 0, 2 * Math.PI);
    inside(() => {
      circle(cx, cy, 35 * eye, '#ffffff');
      const [px, py] = [cx + look.x * 14, cy + look.y * 13];
      circle(px, py, 18.5 * pupil, COLORS.dark);
      circle(px - 7 * pupil, py - 7 * pupil, 5.5 * pupil, '#ffffff');
      context.translate(cx, at(0) + 86 + (lid - 1) * 74);
      context.rotate(((column === 0 ? slant : -slant) * Math.PI) / 180);
      context.fillStyle = COLORS.cover;
      context.fillRect(-67, -146, 134, 146);
    });
    if (mood === 'glad' || mood === 'wow') circle(cx, mid(1) + 3, 19, COLORS.cheek);
  }

  const lips = new Path2D(mouth);
  for (const column of [0, 1, 2]) {
    tile(column, 2);
    inside(() => {
      if (open) {
        context.fillStyle = COLORS.dark;
        context.fill(lips);
      } else {
        context.strokeStyle = COLORS.dark;
        context.lineWidth = 15;
        context.lineCap = 'round';
        context.stroke(lips);
      }
      if (mood === 'glad') {
        context.beginPath();
        context.ellipse(150, 284, 46, 20, 0, 0, 2 * Math.PI);
        context.fillStyle = COLORS.tongue;
        context.fill();
      }
    });
  }
  context.restore();
}
