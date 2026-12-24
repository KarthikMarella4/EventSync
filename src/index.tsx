import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { ensureServiceWorker } from './lib/notifications';

// Register service worker immediately for installable PWA & offline shell
if (import.meta.env.PROD || 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    ensureServiceWorker();
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
