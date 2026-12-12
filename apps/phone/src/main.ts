import './style.css';
import { App } from './app';

new App().init();

// Offline shell: production builds only, so dev reloads are never served stale.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
