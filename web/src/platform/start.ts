/** Prepares the page for where it runs: the Android app, or a site that also works offline. */
export async function startPlatform(): Promise<void> {
  if (import.meta.env.MODE === 'android') {
    const { handleBackButton } = await import('./android');
    return handleBackButton();
  }
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('./sw.js');
  if (!window.matchMedia('(display-mode: standalone)').matches) return;

  // Installed: the browser should not clear the records, and the solver should work offline too.
  // Not waited for: Firefox asks the player first, and the answer may never come.
  navigator.storage?.persist?.().catch(() => {});
  const { active } = await navigator.serviceWorker.ready;
  active?.postMessage('keep-solver');
}
