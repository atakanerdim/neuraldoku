// First the general styles, so that those of a component win over them.
import '@fontsource-variable/instrument-sans/index.css';
// Only the Latin letters: the package's own index would bring every Japanese one along.
import '@fontsource/dela-gothic-one/latin-400.css';
import './styles/base.css';
import './styles/board.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { openStore } from './game/storage';
import { startPlatform } from './platform/start';

const root = document.getElementById('root');
if (!root) throw new Error('#root not found');

const store = await openStore();
const games = await store.all();

createRoot(root).render(
  <StrictMode>
    <App store={store} games={games} />
  </StrictMode>,
);

// The game works without it; a page inside another page may not register a service worker.
startPlatform().catch(console.warn);
