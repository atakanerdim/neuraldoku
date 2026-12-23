import { App } from '@capacitor/app';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/** At the first page the back button leaves the app, as elsewhere in Android; the game stays open. */
export async function handleBackButton(): Promise<void> {
  await App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) window.history.back();
    else void App.minimizeApp();
  });
}

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]!);
    reader.onerror = () => reject(reader.error!);
    reader.readAsDataURL(file);
  });

/** Opens Android's share sheet, where a file can also be saved. */
export async function openShareSheet({ text, file }: { text?: string; file?: File }) {
  let files: string[] | undefined;
  if (file) {
    const data = await toBase64(file);
    const { uri } = await Filesystem.writeFile({
      path: file.name,
      data,
      directory: Directory.Cache,
    });
    files = [uri];
  }
  try {
    await Share.share({ text, files });
  } catch (error) {
    // Closing the sheet is not a failure.
    if ((error as Error).message !== 'Share canceled') throw error;
  }
}
