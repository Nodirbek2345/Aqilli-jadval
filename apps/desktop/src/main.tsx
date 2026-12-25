import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { flushStateNow, reportClientError } from './lib/persistenceBridge';
import './styles/globals.css';

// Catch unhandled errors & promise rejections so they are logged cleanly without silent exits.
window.addEventListener('error', (event) => {
  void reportClientError('window.error', event.error || event.message);
  void flushStateNow(false);
});
window.addEventListener('unhandledrejection', (event) => {
  void reportClientError('unhandledrejection', event.reason);
  void flushStateNow(false);
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
