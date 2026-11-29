import { useEffect, useState } from 'react';
import { environment } from '../config/environment';
import { checkConnectivity } from '../services/connectivity';
import type { Connectivity } from '../types/connectivity';

const initial: Connectivity = {
  api: { state: 'checking', reason: 'checking' },
  database: { state: 'checking', reason: 'checking' },
  checkedAt: null,
};

export function useConnectivity(refreshRevision = 0): Connectivity {
  const [connection, setConnection] = useState(initial);
  useEffect(() => {
    const controller = new AbortController();
    let busy = false;
    const refresh = async () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      try {
        const next = await checkConnectivity(controller.signal);
        if (!controller.signal.aborted) setConnection(next);
      } catch {
        // Cancellation on unmount is intentionally silent.
      } finally { busy = false; }
    };
    void refresh();
    const interval = setInterval(() => { void refresh(); }, environment.healthPollIntervalMs);
    const onVisibility = () => { if (document.visibilityState === 'visible') void refresh(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      controller.abort();
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshRevision]);
  return connection;
}
