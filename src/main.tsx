import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import './ai-theme.css';
import { App } from './App';
import { AIBackground } from './components/AIBackground';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AIBackground />
    <App />
  </StrictMode>
);
