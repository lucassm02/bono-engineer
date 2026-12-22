/** Scrolls to the section an old link points at, while the blocks above it are still loading. */

import { useEffect } from 'react';

const SETTLE_MS = 2500;
const USER_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;

export function useArrival(anchor: string | null, ready: boolean): void {
  useEffect(() => {
    if (!anchor || !ready) return;
    const go = () => document.getElementById(anchor)?.scrollIntoView({ block: 'start' });
    const observer = new ResizeObserver(go);
    observer.observe(document.body);
    const main = document.querySelector('.trk-body');
    if (main) observer.observe(main);
    const stop = () => {
      observer.disconnect();
      for (const name of USER_EVENTS) window.removeEventListener(name, stop);
    };
    for (const name of USER_EVENTS) window.addEventListener(name, stop, { passive: true });
    const timer = setTimeout(stop, SETTLE_MS);
    go();
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [anchor, ready]);
}
