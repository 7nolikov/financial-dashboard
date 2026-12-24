import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// When the on-screen keyboard shrinks the page, keep the field being edited in view.
window.addEventListener('resize', () => {
  const field = document.activeElement;
  if (field?.matches('input, select')) field.scrollIntoView({ block: 'center' });
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .catch((err) => console.warn('Offline use is not available:', err));
  });
}
