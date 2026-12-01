import { useEffect, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { reloadPage } from './reloadPage';

const updateCheckEvery = 60 * 60 * 1000;

export function usePwa() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [takenOver, setTakenOver] = useState(false);
  const reloadRequested = useRef(false);
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW: (_url, registered) => setRegistration(registered),
    // Only the tab whose person tapped Reload reloads; other open tabs keep what they are doing.
    onNeedReload: () => {},
  });

  useEffect(() => {
    const container = navigator.serviceWorker;
    if (!container) return;
    let controlled = Boolean(container.controller);
    const onControllerChange = () => {
      if (!container.controller) return;
      if (controlled && !reloadRequested.current) setTakenOver(true);
      controlled = true;
    };
    container.addEventListener('controllerchange', onControllerChange);
    return () => container.removeEventListener('controllerchange', onControllerChange);
  }, []);

  useEffect(() => {
    if (!registration) return;
    let lastCheck = Date.now();
    const check = () => {
      lastCheck = Date.now();
      registration.update().catch(() => {});
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck >= updateCheckEvery) {
        check();
      }
    };
    const id = setInterval(check, updateCheckEvery);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [registration]);

  function reload() {
    if (takenOver && !registration?.waiting) {
      reloadPage();
      return Promise.resolve();
    }
    reloadRequested.current = true;
    navigator.serviceWorker?.addEventListener('controllerchange', () => reloadPage(), {
      once: true,
    });
    return updateServiceWorker(true);
  }

  return { needRefresh: needRefresh || takenOver, reload };
}
