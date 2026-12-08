import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Global styles first so component CSS modules (loaded with App) can override them.
import './styles/global.css';
import { App } from './App';
import { AdminPanel, isAdminEnabled } from './cosmetics/AdminPanel';
import { DiamondToasts } from './cosmetics/Diamond';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
    <DiamondToasts />
    {isAdminEnabled() && <AdminPanel />}
  </StrictMode>,
);
