/* ============================================================
 * NodeFM Station — Entry Point
 * ============================================================ */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { installWindowStartupDiagnostics } from './services/perf/startupDiagnostics';
import './index.css';
import { initializeCollaboration } from './features/collaboration/collaborationService';
import { applyTheme, readThemePreference } from './features/theme';

// Before the first paint, so a light-theme listener never sees a dark flash.
applyTheme(readThemePreference());
installWindowStartupDiagnostics();
initializeCollaboration();

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Root element not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
