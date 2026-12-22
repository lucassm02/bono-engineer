import { useEffect, useState } from 'react';

/** True while the media query matches (false where `matchMedia` does not exist). */
export function useMedia(query: string): boolean {
  const [match, setMatch] = useState(
    () => typeof matchMedia === 'function' && matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia(query);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, [query]);
  return match;
}
