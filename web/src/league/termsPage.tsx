import '../styles';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TERMS } from './terms';
import { TextPage } from './TextPage';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TextPage text={TERMS} />
  </StrictMode>,
);
