import { useState } from 'react';
import styles from './League.module.css';
import type { Language, Text } from './texts';

const NAMES: Record<Language, string> = { en: 'English', tr: 'Türkçe' };

export const useLanguage = () =>
  useState<Language>(() => (navigator.language.startsWith('tr') ? 'tr' : 'en'));

type Props = { language: Language; onLanguage: (language: Language) => void };

export function LanguageChoice({ language, onLanguage }: Props) {
  return (
    <div className="actions" role="group" aria-label="Language of the texts">
      {(['en', 'tr'] as const).map((id) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-pressed={id === language}
          onClick={() => onLanguage(id)}
        >
          {NAMES[id]}
        </button>
      ))}
    </div>
  );
}

type TextProps = {
  language: Language;
  text: Record<Language, Text>;
  /** One below the page's title. */ heading: 'h2' | 'h3';
};

/** The terms or the privacy notice, part by part, without the title. */
export function LeagueText({ language, text, heading: Heading }: TextProps) {
  return (
    <div className={styles.notice} lang={language}>
      {text[language].parts.map(({ title, text, items, after }) => (
        <section key={title}>
          <Heading>{title}</Heading>
          {text && <p>{text}</p>}
          {items && (
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {after && <p>{after}</p>}
        </section>
      ))}
    </div>
  );
}
