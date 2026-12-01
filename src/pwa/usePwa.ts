import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

const updateCheckEvery = 60 * 60 * 1000;

export function usePwa() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registered) => setRegistration(registered),
  });

  useEffect(() => {
    if (!registration) return;
    const id = setInterval(() => {
      registration.update().catch(() => {});
    }, updateCheckEvery);
    return () => clearInterval(id);
  }, [registration]);

  // workbox-window reloads only if a worker already controlled the page when it registered,
  // so an update found during the very first visit would otherwise take over without a reload.
  function reload() {
    navigator.serviceWorker?.addEventListener('controllerchange', () => window.location.reload(), {
      once: true,
    });
    return updateServiceWorker(true);
  }

  return { needRefresh, reload };
}
