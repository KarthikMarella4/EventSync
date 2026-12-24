import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import { ensureServiceWorker } from './lib/notifications';

if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    // Production: register SW for installable PWA & offline fallback
    window.addEventListener('load', () => {
      ensureServiceWorker();
    });
  } else {
    // Dev server: unregister any old SW & clear caches so localhost NEVER shows stale files
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((reg) => reg.unregister());
    });
    if ('caches' in window) {
      caches.keys().then((keys) => keys.forEach((k) => caches.delete(k)));
    }
  }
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
