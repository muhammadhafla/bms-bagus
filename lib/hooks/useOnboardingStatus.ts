'use client';

import { useQuery } from '@tanstack/react-query';
import { useShallow } from 'zustand/react/shallow';
import { useAuthStore, useIsAdmin } from '@/lib/auth';
import { fetchApi } from '@/lib/fetchApi';
import { queryKeys } from '@/lib/queryKeys';
import {
  setOnboardingReadyCache,
  type OnboardingStatusResponse,
} from '@/lib/onboarding/types';

export interface UseOnboardingStatusOptions {
  enabled?: boolean;
  refetchOnWindowFocus?: boolean;
}

export function useOnboardingStatus(options?: UseOnboardingStatusOptions) {
  const { user, initialized } = useAuthStore(
    useShallow((state) => ({
      user: state.user,
      initialized: state.initialized,
    })),
  );
  const isAdminUser = useIsAdmin();
  const isEnabled = Boolean(
    initialized && user && isAdminUser && (options?.enabled ?? true),
  );

  return useQuery<OnboardingStatusResponse>({
    queryKey: queryKeys.admin.onboardingStatus,
    queryFn: async () => {
      const res = await fetchApi('/api/admin/onboarding-status', { method: 'GET' });
      const json = (await res.json().catch(() => ({}))) as {
        data?: OnboardingStatusResponse;
        error?: string;
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error || `Gagal memuat status setup awal (HTTP ${res.status}).`);
      }
      setOnboardingReadyCache(json.data.summary.isReadyForOperations);
      return json.data;
    },
    enabled: isEnabled,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: options?.refetchOnWindowFocus ?? false,
  });
}
