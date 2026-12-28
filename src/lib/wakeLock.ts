import { useEffect, useState } from 'react';

/** Keeps the screen on while the component is mounted. Returns false when it cannot. */
export function useWakeLock(): boolean {
  const [held, setHeld] = useState(true);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let released = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (released) return void next.release();
        lock = next;
        setHeld(true);
      } catch {
        if (!released) setHeld(false);
      }
    };
    void acquire();
    // The system drops the lock when the app is hidden; ask again on return
    document.addEventListener('visibilitychange', acquire);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, []);
  return held;
}
