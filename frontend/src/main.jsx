import '@fontsource-variable/dm-sans';
import '@fontsource-variable/manrope';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './tokens.css';
import './shared.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// iOS can resize just the visual viewport when the software keyboard opens.
const viewport = window.visualViewport;
if (viewport) {
  function syncViewport() {
    if (viewport.scale !== 1) return;
    document.documentElement.style.setProperty('--visible-height', `${viewport.height}px`);
    const field = document.activeElement;
    if (!field?.matches('textarea, input, select')) return;
    const box = field.getBoundingClientRect();
    if (box.bottom > viewport.offsetTop + viewport.height || box.top < viewport.offsetTop) {
      field.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }
  syncViewport();
  viewport.addEventListener('resize', syncViewport);
  if (import.meta.hot) import.meta.hot.dispose(() => viewport.removeEventListener('resize', syncViewport));
}
