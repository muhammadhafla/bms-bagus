'use client';

import { useEffect, useState } from 'react';

/**
 * Debounce nilai apa pun (mis. input pencarian) agar tidak memicu query remote tiap keystroke.
 */
export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
