'use client';

import { useEffect } from 'react';
import { ErrorFallback } from '@/components/ui/ErrorFallback';

export default function MainErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[MainErrorBoundary] Page Error:', error);
  }, [error]);

  return <ErrorFallback error={error} onReset={reset} fullScreen={false} />;
}
