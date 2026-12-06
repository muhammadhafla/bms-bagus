import { useCallback, useRef, useState } from 'react';

/**
 * Synchronous submit lock combining an immediate ref guard with React state
 * so rapid double-clicks or key-repeats cannot trigger duplicate async mutations.
 */
export function useSubmitLock() {
  const [submitting, setSubmitting] = useState(false);
  const lockRef = useRef(false);

  const runWithLock = useCallback(async <T>(fn: () => Promise<T>): Promise<T | undefined> => {
    if (lockRef.current) return undefined;
    lockRef.current = true;
    setSubmitting(true);
    try {
      return await fn();
    } finally {
      lockRef.current = false;
      setSubmitting(false);
    }
  }, []);

  return { submitting, isLockedRef: lockRef, runWithLock };
}
