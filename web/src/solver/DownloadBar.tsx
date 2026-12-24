import styles from './DownloadBar.module.css';

/** `percent`: null hides the bar; nothing is being downloaded then. */
export function DownloadBar({ percent }: { percent: number | null }) {
  if (percent === null) return null;
  return (
    <span className={styles.download}>
      <progress aria-label="Download" max={100} value={percent} />
      {/* Screen readers have the bar; the number would be read out at every change. */}
      <span aria-hidden="true">{percent}%</span>
    </span>
  );
}
