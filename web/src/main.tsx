import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { openStore } from './game/storage';
import { startPlatform } from './platform/start';
import '@fontsource-variable/familjen-grotesk/index.css';
import './index.css';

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
