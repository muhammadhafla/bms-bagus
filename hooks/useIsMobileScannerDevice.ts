import { useMediaQuery } from '@/hooks/useMediaQuery';

export const MOBILE_SCANNER_MEDIA_QUERY = '(max-width: 767px), (pointer: coarse)';

/**
 * Returns true on mobile viewports or coarse-pointer touch devices where
 * users typically rely on the built-in camera instead of a physical scanner.
 */
export function useIsMobileScannerDevice(): boolean {
  return useMediaQuery(MOBILE_SCANNER_MEDIA_QUERY);
}
