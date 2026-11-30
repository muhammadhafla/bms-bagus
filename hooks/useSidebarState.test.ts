import React from 'react';
import { render, renderHook, act, screen } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useSidebarState } from './useSidebarState';
import { SidebarProvider } from '@/components/layout/SidebarProvider';
import { Sidebar } from '@/components/layout/Sidebar';

let mockPathname = '/purchasing';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => mockPathname,
}));

vi.mock('next/image', () => ({
  __esModule: true,
  default: (props: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; priority?: boolean }) => {
    const { fill: _fill, priority: _priority, ...imgProps } = props;
    return React.createElement('img', { ...imgProps, alt: props.alt || '' });
  },
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: [] }),
}));

vi.mock('@/lib/auth', () => {
  const store = {
    user: { id: 'user-id', email: 'admin@example.com' },
    profile: { nama: 'Admin', role: 'admin', roles: ['admin'] },
    initialized: true,
    signOut: vi.fn(),
    hasRole: (role: string) => role === 'admin',
    hasAnyRole: (roles: string[]) => roles.includes('admin'),
  };
  const useAuthStore = (selector?: (s: typeof store) => unknown) =>
    selector ? selector(store) : store;
  return {
    useAuthStore,
    useIsAdmin: () => true,
  };
});

vi.mock('@/components/DarkModeProvider', () => ({
  useDarkMode: () => ({
    theme: 'light',
    toggleTheme: vi.fn(),
  }),
}));

describe('useSidebarState & Sidebar auto-expand stability', () => {
  beforeEach(() => {
    localStorage.clear();
    mockPathname = '/purchasing';
  });

  it('keeps setter function references stable across state updates and skips redundant writes', () => {
    const { result } = renderHook(() => useSidebarState());

    const initialSetOperasional = result.current.setOperasionalExpanded;
    const initialSetInventory = result.current.setInventoryExpanded;
    const initialSetFinance = result.current.setFinanceExpanded;
    const initialSetSettings = result.current.setSettingsExpanded;

    act(() => {
      result.current.setOperasionalExpanded(true);
    });

    expect(result.current.operasionalExpanded).toBe(true);
    expect(result.current.setOperasionalExpanded).toBe(initialSetOperasional);
    expect(result.current.setInventoryExpanded).toBe(initialSetInventory);
    expect(result.current.setFinanceExpanded).toBe(initialSetFinance);
    expect(result.current.setSettingsExpanded).toBe(initialSetSettings);

    // Calling again with the same value should be a no-op without throwing or changing setter refs
    act(() => {
      result.current.setOperasionalExpanded(true);
    });
    expect(result.current.operasionalExpanded).toBe(true);
    expect(result.current.setOperasionalExpanded).toBe(initialSetOperasional);
  });

  it('auto-expands Operasional on /purchasing without triggering React maximum update depth (#185)', () => {
    mockPathname = '/purchasing';

    render(
      React.createElement(
        SidebarProvider,
        null,
        React.createElement(Sidebar),
      ),
    );

    const purchasingLink = screen.getByRole('link', { name: 'Pembelian Stok' });
    expect(purchasingLink).toBeInTheDocument();
    expect(purchasingLink).toHaveAttribute('aria-current', 'page');
  });
});
