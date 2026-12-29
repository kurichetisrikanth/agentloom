import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { applyTheme } from './features/shell/theme';
import { startAutosave } from './state/autosave';
import { useUi } from './state/ui';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
// Before the first paint, so the page never flashes the wrong theme.
const { theme, palette, design } = useUi.getState();
applyTheme(theme, palette, design);
startAutosave();
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
