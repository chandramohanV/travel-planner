// Sends waiting ticks and asks the server again when a connection may be back.
import { useEffect } from 'react';

export function useReconnect(send: () => Promise<void>, load: () => Promise<void>, shouldLoad: boolean) {
  useEffect(() => {
    const reconnect = async () => {
      if (document.visibilityState !== 'visible') return;
      await send();
      if (shouldLoad) await load();
    };
    const listener = () => void reconnect();
    window.addEventListener('online', listener);
    document.addEventListener('visibilitychange', listener);
    return () => {
      window.removeEventListener('online', listener);
      document.removeEventListener('visibilitychange', listener);
    };
  }, [send, load, shouldLoad]);
}
