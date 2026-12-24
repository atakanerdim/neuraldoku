import { afterEach, expect, test, vi } from 'vitest';
import { saveFile } from './files';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';
const file = new File(['{}'], 'records.json', { type: 'application/json' });

/** What becomes of the file on this device. */
async function save(agent: string, touch: number, open: () => Promise<void>, canShare = true) {
  const share = vi.fn<Navigator['share']>(open);
  vi.stubGlobal('navigator', {
    userAgent: agent,
    maxTouchPoints: touch,
    canShare: () => canShare,
    share,
  });
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: () => 'blob:', revokeObjectURL: () => undefined }),
  );
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  await saveFile(file);
  return {
    shared: share.mock.calls.map(([data]) => data),
    downloaded: click.mock.calls.length,
  };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const works = () => Promise.resolve();
const fails = (name: string) => () => Promise.reject(new DOMException('', name));

test('on an iPhone or iPad a file goes to the share sheet, elsewhere it is downloaded', async () => {
  expect(await save(IPHONE, 5, works)).toEqual({ shared: [{ files: [file] }], downloaded: 0 });
  vi.restoreAllMocks();
  expect(await save(IPAD, 5, works)).toEqual({ shared: [{ files: [file] }], downloaded: 0 });
  vi.restoreAllMocks();
  expect(await save(IPAD, 0, works)).toEqual({ shared: [], downloaded: 1 });
});

test('the download steps in if the sheet does not open, but not if the player closes it', async () => {
  expect(await save(IPHONE, 5, fails('NotAllowedError'))).toEqual({
    shared: [{ files: [file] }],
    downloaded: 1,
  });
  vi.restoreAllMocks();
  expect(await save(IPHONE, 5, works, false)).toEqual({ shared: [], downloaded: 1 });
  vi.restoreAllMocks();
  expect(await save(IPHONE, 5, fails('AbortError'))).toEqual({
    shared: [{ files: [file] }],
    downloaded: 0,
  });
});
