import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { registerGlobalErrorListeners } from './utils/errorReporter';
import './styles/tokens.css';
import './styles/global.css';

if (import.meta.env.MODE !== 'test') {
  registerGlobalErrorListeners();
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
