/** The Android app is a build of its own, so its code never reaches the site and the other way round. */
const ANDROID = import.meta.env.MODE === 'android';

/** Where a friend can open the game too. The Android app has no address. */
export const HOME = ANDROID ? undefined : window.location.origin + window.location.pathname;

export const canShare = () => ANDROID || 'share' in navigator;

/** Resolves too when the player closes the share sheet. */
export async function share(text: string, image: File | null): Promise<void> {
  if (ANDROID) {
    const { openShareSheet } = await import('./android');
    return openShareSheet({ text, file: image ?? undefined });
  }
  const withImage = { text, files: image ? [image] : [] };
  try {
    await navigator.share(image && navigator.canShare?.(withImage) ? withImage : { text });
  } catch (error) {
    if ((error as Error).name !== 'AbortError') throw error;
  }
}

/** An iPad says that it is a Mac, but no Mac has a touch screen. */
export const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

/**
 * Downloads the file. An Android app has no downloads of its own: the share sheet saves it there.
 * So it does on an iPhone, where nothing may lead back from a download to an app on the Home Screen
 * (https://bugs.webkit.org/show_bug.cgi?id=290847).
 */
export async function saveFile(file: File): Promise<void> {
  if (ANDROID) {
    const { openShareSheet } = await import('./android');
    return openShareSheet({ file });
  }
  if (isApple() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (error) {
      // Closing the sheet is not a failure.
      if ((error as Error).name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}
