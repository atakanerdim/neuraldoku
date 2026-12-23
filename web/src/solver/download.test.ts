import { afterEach, expect, test, vi } from 'vitest';
import { download } from './download';

afterEach(() => vi.unstubAllGlobals());

/** Answers with a body of the given parts, one after another. */
const serve = (files: Record<string, number[][]>) =>
  vi.stubGlobal('fetch', (url: string) => {
    const parts = files[url]?.values();
    if (!parts) return Promise.resolve(new Response(null, { status: 404 }));
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const { value, done } = parts.next();
        if (done) controller.close();
        else controller.enqueue(Uint8Array.from(value));
      },
    });
    return Promise.resolve(new Response(body));
  });

test('returns the files in order and counts the percents of all of them together', async () => {
  serve({ a: [[1, 2], [3]], b: [[4], [5], [6, 7, 8]] });
  const percents: number[] = [];
  const files = await download(
    [
      { url: 'a', bytes: 3 },
      { url: 'b', bytes: 5 },
    ],
    (percent) => percents.push(percent),
  );
  expect(files.map((file) => [...file])).toEqual([
    [1, 2, 3],
    [4, 5, 6, 7, 8],
  ]);
  expect(percents).toEqual([...new Set(percents)].sort((a, b) => a - b));
  expect(percents.length).toBeGreaterThan(2);
  expect(percents.at(-1)).toBe(100);
});

test('a missing file is an error', async () => {
  serve({ a: [[1]] });
  await expect(download([{ url: 'b', bytes: 1 }])).rejects.toThrow('404');
});
