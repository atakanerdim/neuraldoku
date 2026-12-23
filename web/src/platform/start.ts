/** Makes the site work offline, and more so once it is installed. */
export async function startPlatform(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  await navigator.serviceWorker.register('./sw.js');
  if (!window.matchMedia('(display-mode: standalone)').matches) return;

  // Installed: the browser should not clear the records, and the solver should work offline too.
  await navigator.storage?.persist?.();
  const { active } = await navigator.serviceWorker.ready;
  active?.postMessage('keep-solver');
}
