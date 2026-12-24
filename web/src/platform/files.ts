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

/** Downloads the file. An Android app has no downloads of its own: the share sheet saves it there. */
export async function saveFile(file: File): Promise<void> {
  if (ANDROID) {
    const { openShareSheet } = await import('./android');
    return openShareSheet({ file });
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  URL.revokeObjectURL(url);
}
