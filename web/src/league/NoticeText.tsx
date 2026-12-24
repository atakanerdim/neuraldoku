import { useState } from 'react';
import { NOTICE } from './notice';
import type { Language } from './notice';
import styles from './League.module.css';

const NAMES: Record<Language, string> = { en: 'English', tr: 'Türkçe' };

export const useLanguage = () =>
  useState<Language>(() => (navigator.language.startsWith('tr') ? 'tr' : 'en'));

type Props = { language: Language; onLanguage: (language: Language) => void };

export function LanguageChoice({ language, onLanguage }: Props) {
  return (
    <div className="actions" role="group" aria-label="Language of the notice">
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

type TextProps = { language: Language; /** One below the page's title. */ heading: 'h2' | 'h3' };

export function NoticeText({ language, heading: Heading }: TextProps) {
  return (
    <div className={`paper ${styles.notice}`} lang={language}>
      {NOTICE[language].parts.map(({ title, text, items, after }) => (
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
