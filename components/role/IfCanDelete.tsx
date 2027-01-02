'use client';

import { useShallow } from 'zustand/react/shallow';
import { useAuthStore } from '@/lib/auth';

interface IfCanDeleteProps {
  children: React.ReactNode;
  createdBy?: string;
  status?: string;
  fallback?: React.ReactNode;
}

export const IfCanDelete: React.FC<IfCanDeleteProps> = ({
  children,
  createdBy,
  status,
  fallback = null,
}) => {
  const { initialized, profile, profileLoading, isAdmin, user } = useAuthStore(
    useShallow((state) => ({
      initialized: state.initialized,
      profile: state.profile,
      profileLoading: state.profileLoading,
      isAdmin: state.isAdmin(),
      user: state.user,
    })),
  );

  if (!initialized || (!profile && profileLoading) || !profile) {
    return <>{fallback}</>;
  }

  if (isAdmin) {
    return <>{children}</>;
  }

  // Special case for stock opname draft
  if (status === 'draft' && createdBy === user?.id) {
    return <>{children}</>;
  }

  return <>{fallback}</>;
};
