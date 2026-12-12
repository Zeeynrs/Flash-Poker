import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource-variable/outfit';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Global styles first so component CSS modules (loaded with App) can override them.
import './styles/global.css';
import { App } from './App';
import { AdminGate } from './cosmetics/AdminPanel';
import { DiamondToasts } from './cosmetics/Diamond';
import { WinCelebration } from './components/WinCelebration';
import { installUiScale } from './uiScale';

// Scale the whole UI to the window before the first render (large screens only).
installUiScale();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element #root not found.');
}

createRoot(rootElement).render(
  <StrictMode>
    <AdminGate><App /></AdminGate>
    <WinCelebration />
    <DiamondToasts />
  </StrictMode>,
);
