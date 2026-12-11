// Ensure window.fetch has both getter and setter for compatibility with testing extensions and sandboxed environments
(function() {
  try {
    const originalFetch = typeof window !== 'undefined' && window.fetch ? window.fetch : null;
    let activeFetch = originalFetch ? function(...args: any[]) {
      return (originalFetch as any).apply(window, args);
    } : undefined;

    const descriptor: PropertyDescriptor = {
      get() {
        return activeFetch;
      },
      set(fn: any) {
        activeFetch = fn;
      },
      configurable: true,
      enumerable: true,
    };

    if (typeof window !== 'undefined') {
      try { Object.defineProperty(window, 'fetch', descriptor); } catch (_) {}
    }
    if (typeof Window !== 'undefined' && Window.prototype) {
      try { Object.defineProperty(Window.prototype, 'fetch', descriptor); } catch (_) {}
    }
    if (typeof globalThis !== 'undefined' && globalThis !== window) {
      try { Object.defineProperty(globalThis, 'fetch', descriptor); } catch (_) {}
    }
  } catch (_) {}
})();

import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// Register PWA service worker in production; clean up any stale dev service worker in dev preview
if (import.meta.env.PROD) {
  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      updateSW(true);
    },
    onRegisteredSW(_swUrl, registration) {
      if (registration) {
        registration.update().catch(() => {});
      }
    },
  });
} else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    regs.forEach((reg) => {
      reg.unregister().catch(() => {});
    });
  }).catch(() => {});
}

createRoot(document.getElementById('root')!).render(<App />);
