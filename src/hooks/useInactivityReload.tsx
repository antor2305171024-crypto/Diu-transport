import { useEffect, useRef } from 'react';

const INACTIVITY_TIMEOUT = 5 * 60 * 1000; // 5 minutes

export function useInactivityReload() {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const hostname = window.location.hostname;
    const isLovablePreview = hostname.includes('lovable.app') || hostname.includes('lovableproject.com');

    if (isLovablePreview) {
      return;
    }

    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        window.location.reload();
      }, INACTIVITY_TIMEOUT);
    };

    const events = ['mousedown', 'mousemove', 'keydown', 'scroll', 'touchstart', 'click'];
    events.forEach(e => window.addEventListener(e, resetTimer));

    // Also reload when tab becomes visible after inactivity
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const lastActive = localStorage.getItem('lastActiveTime');
        if (lastActive && Date.now() - parseInt(lastActive) > INACTIVITY_TIMEOUT) {
          window.location.reload();
        }
      } else {
        localStorage.setItem('lastActiveTime', Date.now().toString());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    // Update last active on every interaction
    const updateLastActive = () => localStorage.setItem('lastActiveTime', Date.now().toString());
    events.forEach(e => window.addEventListener(e, updateLastActive));

    resetTimer();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      events.forEach(e => {
        window.removeEventListener(e, resetTimer);
        window.removeEventListener(e, updateLastActive);
      });
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);
}
