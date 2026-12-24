import styles from './League.module.css';
import { LanguageChoice, NoticeText, useLanguage } from './NoticeText';
import { NOTICE } from './notice';

/** A page of its own (privacy.html): Google and visitors must find it without opening the game. */
export function PrivacyPage() {
  const [language, setLanguage] = useLanguage();
  return (
    <main className={`page ${styles.text}`}>
      <LanguageChoice language={language} onLanguage={setLanguage} />
      <h1 lang={language}>{NOTICE[language].title}</h1>
      <NoticeText language={language} heading="h2" />
      <p>
        <a href="./">Neuraldoku</a>
      </p>
    </main>
  );
}
