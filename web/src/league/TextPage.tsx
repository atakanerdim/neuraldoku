import styles from './League.module.css';
import { LanguageChoice, LeagueText, useLanguage } from './LeagueText';
import type { Language, Text } from './texts';

/**
 * A text with a page of its own (terms.html, privacy.html): Google and visitors must find it
 * without opening the game.
 */
export function TextPage({ text }: { text: Record<Language, Text> }) {
  const [language, setLanguage] = useLanguage();
  return (
    <main className={`page ${styles.text}`}>
      <LanguageChoice language={language} onLanguage={setLanguage} />
      <h1 lang={language}>{text[language].title}</h1>
      <div className={`paper ${styles.card}`}>
        <LeagueText language={language} text={text} heading="h2" />
      </div>
      <p className={styles.links}>
        <a href="./">Neuraldoku</a>
        <a href="./terms.html">Terms</a>
        <a href="./privacy.html">Privacy notice</a>
      </p>
    </main>
  );
}
