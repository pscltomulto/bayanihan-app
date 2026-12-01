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

  return { needRefresh, reload: () => updateServiceWorker(true) };
}
