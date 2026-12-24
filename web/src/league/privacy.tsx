import '../styles';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { NOTICE } from './notice';
import { TextPage } from './TextPage';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TextPage text={NOTICE} />
  </StrictMode>,
);
