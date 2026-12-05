import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { App } from './app/App';
import { registerGlobalErrorListeners } from './utils/errorReporter';
import './styles/tokens.css';
import './styles/global.css';
import './styles/ui.css';
import './styles/shell.css';
import './styles/pages.css';
import './styles/board.css';

if (import.meta.env.MODE !== 'test') {
  registerGlobalErrorListeners();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
