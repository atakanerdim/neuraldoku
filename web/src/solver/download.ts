/** Called with whole percents, 0 to 100, each at most once per download. */
export type OnPercent = (percent: number) => void;

/** Downloads the files together. `bytes` is the size of a file before any compression. */
export async function download(
  files: readonly { url: string; bytes: number }[],
  onPercent?: OnPercent,
): Promise<Uint8Array<ArrayBuffer>[]> {
  const total = files.reduce((sum, { bytes }) => sum + bytes, 0);
  let done = 0;
  let shown = -1;
  const count = (bytes: number) => {
    done += bytes;
    const percent = Math.min(100, Math.floor((100 * done) / total));
    if (percent > shown) onPercent?.((shown = percent));
  };

  return Promise.all(
    files.map(async ({ url }) => {
      const response = await fetch(url);
      if (!response.ok || !response.body)
        throw new Error(`Could not download ${url} (${response.status})`);
      const counted = response.body.pipeThrough(
        new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
          transform(chunk, controller) {
            count(chunk.length);
            controller.enqueue(chunk);
          },
        }),
      );
      return new Uint8Array(await new Response(counted).arrayBuffer());
    }),
  );
}
