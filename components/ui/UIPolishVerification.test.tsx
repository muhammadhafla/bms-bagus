import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import Tooltip from './Tooltip';
import { ConfirmDialog } from './ConfirmDialog';
import { Toaster, toast } from 'sonner';
import { SidebarProvider } from '@/components/layout/SidebarProvider';
import { Sidebar } from '@/components/layout/Sidebar';
import { useSidebarState } from '@/hooks/useSidebarState';

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  usePathname: () => '/dashboard',
}));

vi.mock('next/image', () => ({
  __esModule: true,
  default: (props: React.ImgHTMLAttributes<HTMLImageElement> & { fill?: boolean; priority?: boolean; unoptimized?: boolean }) => {
    const { fill: _fill, priority: _priority, unoptimized: _unoptimized, ...imgProps } = props;
    // eslint-disable-next-line @next/next/no-img-element
    return <img {...imgProps} alt={props.alt || ''} />;
  },
}));

vi.mock('@tanstack/react-query', () => ({
  useQuery: () => ({ data: [] }),
}));

vi.mock('@/lib/auth', () => {
  const store = {
    user: { id: 'user-id', email: 'test@example.com' },
    profile: { nama: 'Test User', role: 'admin', roles: ['admin'] },
    initialized: true,
    initialize: vi.fn(),
    cleanup: vi.fn(),
    checkAndRefreshSession: vi.fn(),
    signOut: vi.fn(),
    isAdmin: vi.fn(() => true),
    isKepalaGudang: vi.fn(() => false),
    isKepalaCabang: vi.fn(() => false),
    hasRole: vi.fn((role: string) => role === 'admin'),
    hasAnyRole: vi.fn((roles: string[]) => roles.includes('admin')),
  };
  const useAuthStore = vi.fn((selector?: (s: typeof store) => unknown) =>
    selector ? selector(store) : store,
  ) as unknown as {
    (selector?: (s: typeof store) => unknown): unknown;
    getState: () => typeof store;
  };
  useAuthStore.getState = () => store;
  return {
    useAuthStore,
    useIsAdmin: vi.fn(() => true),
  };
});

vi.mock('@/components/DarkModeProvider', () => ({
  useDarkMode: vi.fn(() => ({
    theme: 'light',
    toggleTheme: vi.fn(),
  })),
}));

const mockSidebarCollapsed = vi.fn();
const mockAutoHideEnabled = vi.fn();

vi.mock('@/hooks/useSidebarState', () => ({
  useSidebarState: vi.fn(() => ({
    operasionalExpanded: true,
    inventoryExpanded: true,
    financeExpanded: true,
    settingsExpanded: true,
    autoHideEnabled: false,
    sidebarCollapsed: false,
    setSidebarCollapsed: mockSidebarCollapsed,
    setOperasionalExpanded: vi.fn(),
    setInventoryExpanded: vi.fn(),
    setFinanceExpanded: vi.fn(),
    setSettingsExpanded: vi.fn(),
    setAutoHideEnabled: mockAutoHideEnabled,
  })),
}));

describe('UI Polish Verification Tests', () => {
  describe('1. Tooltip Behavior', () => {
    const positions = ['top', 'right', 'bottom', 'left'] as const;

    positions.forEach((position) => {
      it(`shows tooltip on hover/focus and hides on leave/blur for position="${position}"`, async () => {
        render(
          <Tooltip content={`Tooltip content ${position}`} position={position}>
            <button type="button">Hover me</button>
          </Tooltip>,
        );

        const trigger = screen.getByRole('button', { name: 'Hover me' });
        expect(screen.queryByText(`Tooltip content ${position}`)).not.toBeInTheDocument();

        fireEvent.mouseEnter(trigger);
        expect(screen.getByText(`Tooltip content ${position}`)).toBeInTheDocument();

        fireEvent.mouseLeave(trigger);
        await waitFor(() => {
          expect(screen.queryByText(`Tooltip content ${position}`)).not.toBeInTheDocument();
        });

        fireEvent.focus(trigger);
        expect(screen.getByText(`Tooltip content ${position}`)).toBeInTheDocument();

        fireEvent.blur(trigger);
        expect(screen.queryByText(`Tooltip content ${position}`)).not.toBeInTheDocument();
      });
    });

    it('renders tooltip inside portal when usePortal is enabled', () => {
      const { container } = render(
        <Tooltip content="Portal tooltip" position="right" usePortal>
          <button type="button">Trigger</button>
        </Tooltip>,
      );

      fireEvent.mouseEnter(screen.getByRole('button', { name: 'Trigger' }));
      const panel = screen.getByText('Portal tooltip');
      expect(panel).toBeInTheDocument();
      expect(container.contains(panel)).toBe(false);
    });
  });

  describe('2. ConfirmDialog Focus Behavior', () => {
    it('focuses the confirm button via autoFocus and does not manually focus the container', async () => {
      render(
        <ConfirmDialog
          isOpen={true}
          title="Test Title"
          message="Test message content"
          confirmLabel="Ya, Lanjutkan"
          cancelLabel="Batal"
          onConfirm={vi.fn()}
          onCancel={vi.fn()}
        />,
      );

      const confirmButton = screen.getByRole('button', { name: 'Ya, Lanjutkan' });
      expect(confirmButton).toBeInTheDocument();

      await waitFor(() => {
        expect(document.activeElement).toBe(confirmButton);
      });

      const dialogContainer = screen.getByRole('dialog').querySelector('[tabindex="-1"]');
      expect(dialogContainer).toBeInTheDocument();
      expect(document.activeElement).not.toBe(dialogContainer);
    });
  });

  describe('3. Toast Close Button Icon', () => {
    it('has SVG icon content inside the close button', async () => {
      render(
        <>
          <Toaster closeButton />
          <button type="button" onClick={() => toast.success('Toast Message')}>
            Show Toast
          </button>
        </>,
      );

      fireEvent.click(screen.getByRole('button', { name: 'Show Toast' }));
      expect(await screen.findByText('Toast Message')).toBeInTheDocument();

      const closeButton = await screen.findByRole('button', { name: /close|tutup/i });
      expect(closeButton.querySelector('svg')).toBeInTheDocument();
    });
  });

  describe('4. Sidebar Collapsed Tooltips', () => {
    it('shows tooltip on focus when sidebar is collapsed', () => {
      vi.mocked(useSidebarState).mockReturnValue({
        operasionalExpanded: false,
        inventoryExpanded: false,
        financeExpanded: false,
        settingsExpanded: false,
        autoHideEnabled: true,
        sidebarCollapsed: true,
        setSidebarCollapsed: mockSidebarCollapsed,
        setOperasionalExpanded: vi.fn(),
        setInventoryExpanded: vi.fn(),
        setFinanceExpanded: vi.fn(),
        setSettingsExpanded: vi.fn(),
        setAutoHideEnabled: mockAutoHideEnabled,
      });

      render(
        <SidebarProvider>
          <Sidebar />
        </SidebarProvider>,
      );

      const dashboardLink = screen.getByRole('link', { name: 'Dashboard' });
      fireEvent.focus(dashboardLink.parentElement!);

      expect(screen.getAllByText('Dashboard').length).toBeGreaterThan(1);
    });

    it('does not render duplicate tooltip text when sidebar is expanded', () => {
      vi.mocked(useSidebarState).mockReturnValue({
        operasionalExpanded: true,
        inventoryExpanded: true,
        financeExpanded: true,
        settingsExpanded: true,
        autoHideEnabled: false,
        sidebarCollapsed: false,
        setSidebarCollapsed: mockSidebarCollapsed,
        setOperasionalExpanded: vi.fn(),
        setInventoryExpanded: vi.fn(),
        setFinanceExpanded: vi.fn(),
        setSettingsExpanded: vi.fn(),
        setAutoHideEnabled: mockAutoHideEnabled,
      });

      render(
        <SidebarProvider>
          <Sidebar />
        </SidebarProvider>,
      );

      const dashboardLink = screen.getByRole('link', { name: 'Dashboard' });
      fireEvent.mouseEnter(dashboardLink.parentElement!);

      expect(screen.getAllByText('Dashboard')).toHaveLength(1);
    });
  });
});
