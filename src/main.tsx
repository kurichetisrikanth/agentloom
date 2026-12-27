import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DesignDirections } from './features/design/DesignDirections';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');
createRoot(root).render(
  <StrictMode>
    <DesignDirections />
  </StrictMode>,
);
