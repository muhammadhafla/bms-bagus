import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import SupplierPage from './page';
import { supplierApi, Supplier } from '@/lib/api/supplier';
import { toast } from 'sonner';

const mockAuthState = vi.hoisted(() => ({
  initialized: true,
  profile: { id: 'u-1', roles: ['kepala_gudang'] } as { id: string; roles: string[] } | null,
}));

vi.mock('@/lib/auth', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) =>
    selector({
      initialized: mockAuthState.initialized,
      profile: mockAuthState.profile,
      isAdmin: () => !!mockAuthState.profile?.roles.includes('admin'),
      hasAnyRole: (roles: string[]) => {
        const userRoles = mockAuthState.profile?.roles || [];
        if (userRoles.includes('admin')) return true;
        return roles.some((r) => {
          if (r === 'kepala_cabang' || r === 'kepala_gudang') {
            return userRoles.includes('kepala_cabang') || userRoles.includes('kepala_gudang');
          }
          return userRoles.includes(r);
        });
      },
    }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/lib/api/supplier', () => ({
  supplierApi: {
    getAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    setActive: vi.fn(),
    checkCanDelete: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('@/components/ui/Portal', () => ({
  Portal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock('@/hooks/useBodyScrollLock', () => ({
  useBodyScrollLock: () => {},
}));

vi.mock('@/hooks/useMediaQuery', () => ({
  useMediaQuery: () => true,
}));

vi.mock('@/hooks/useHaptic', () => ({
  useHaptic: () => ({ light: vi.fn(), medium: vi.fn(), heavy: vi.fn() }),
}));

vi.mock('@/lib/hooks/useFocusTrap', () => ({
  useFocusTrap: () => React.createRef<HTMLDivElement>(),
}));

const sampleSuppliers: Supplier[] = [
  {
    id: 'sup-1',
    nama: 'PT Maju Jaya',
    kontak: '08123456789',
    alamat: 'Jl. Merdeka No. 1',
    is_active: true,
    created_at: '2026-07-02T02:57:36.465398',
  },
  {
    id: 'sup-2',
    nama: 'CV Lama',
    kontak: null,
    alamat: null,
    is_active: false,
    created_at: null,
  },
];

function renderWithQueryClient() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <SupplierPage />
    </QueryClientProvider>,
  );
}

describe('SupplierPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState.initialized = true;
    mockAuthState.profile = { id: 'u-1', roles: ['kepala_gudang'] };
    (supplierApi.getAll as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: sampleSuppliers,
      error: null,
    });
    (supplierApi.checkCanDelete as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { can_delete: true, pembelian_count: 0, return_count: 0 },
      error: null,
    });
  });

  it('shows loading spinner before auth initializes without flashing Akses Ditolak', () => {
    mockAuthState.initialized = false;
    mockAuthState.profile = null;
    renderWithQueryClient();

    expect(screen.getByText('Memeriksa hak akses...')).toBeInTheDocument();
    expect(screen.queryByText('Akses Ditolak')).not.toBeInTheDocument();
    expect(supplierApi.getAll).not.toHaveBeenCalled();
  });

  it('shows Akses Ditolak fallback for unauthorized roles like kasir', () => {
    mockAuthState.profile = { id: 'u-2', roles: ['kasir'] };
    renderWithQueryClient();

    expect(screen.getByText('Akses Ditolak')).toBeInTheDocument();
    expect(supplierApi.getAll).not.toHaveBeenCalled();
  });

  it('renders suppliers without Aksi column and filters by status/search', async () => {
    renderWithQueryClient();

    await waitFor(() => {
      expect(screen.getAllByText('PT Maju Jaya').length).toBeGreaterThan(0);
    });

    expect(screen.queryByText('Invalid Date')).not.toBeInTheDocument();
    expect(screen.queryByText('Aksi')).not.toBeInTheDocument();

    // Filter Non-aktif
    fireEvent.click(screen.getByRole('tab', { name: /Non-aktif/i }));
    expect(screen.queryByText('PT Maju Jaya')).not.toBeInTheDocument();
    expect(screen.getAllByText('CV Lama').length).toBeGreaterThan(0);

    // Back to Semua & search + clear button
    fireEvent.click(screen.getByRole('tab', { name: /Semua/i }));
    const searchInput = screen.getByLabelText('Cari supplier');
    fireEvent.change(searchInput, { target: { value: 'Maju' } });
    expect(screen.queryByText('CV Lama')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Hapus pencarian'));
    expect(screen.getAllByText('CV Lama').length).toBeGreaterThan(0);
  });

  it('opens edit modal when clicking row/card, checks duplicates inline, and clears kontak/alamat to null', async () => {
    (supplierApi.update as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...sampleSuppliers[0], kontak: null, alamat: null },
      error: null,
    });

    renderWithQueryClient();
    await waitFor(() => {
      expect(screen.getAllByText('PT Maju Jaya').length).toBeGreaterThan(0);
    });

    // Try adding duplicate case-insensitive name
    fireEvent.click(screen.getByRole('button', { name: /Tambah/i }));
    fireEvent.change(screen.getByLabelText(/Nama Supplier/i), {
      target: { value: '  pt maju jaya ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Supplier/i }));

    expect(screen.getByText('Nama supplier sudah terdaftar')).toBeInTheDocument();
    expect(supplierApi.create).not.toHaveBeenCalled();

    // Close modal and click supplier row directly
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getAllByText('PT Maju Jaya')[0]);

    await waitFor(() => {
      expect(screen.getByText('Detail & Ubah Supplier')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Kontak/i), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText(/Alamat/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /Simpan Supplier/i }));

    await waitFor(() => {
      expect(supplierApi.update).toHaveBeenCalledWith('sup-1', {
        nama: 'PT Maju Jaya',
        kontak: null,
        alamat: null,
        is_active: true,
      });
    });
    expect(toast.success).toHaveBeenCalledWith('Supplier berhasil diperbarui');
  });

  it('hides delete button inside modal when supplier already has transactions and allows deactivation', async () => {
    (supplierApi.checkCanDelete as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { can_delete: false, pembelian_count: 4, return_count: 1 },
      error: null,
    });
    (supplierApi.setActive as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...sampleSuppliers[0], is_active: false },
      error: null,
    });

    renderWithQueryClient();
    await waitFor(() => {
      expect(screen.getAllByText('PT Maju Jaya').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('PT Maju Jaya')[0]);

    await waitFor(() => {
      expect(screen.getByText(/4 pembelian, 1 retur/i)).toBeInTheDocument();
    });

    expect(screen.queryByRole('button', { name: /Hapus Supplier/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Nonaktifkan/i }));
    expect(screen.getByText('Nonaktifkan Supplier')).toBeInTheDocument();

    // Cancel reopens modal
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(screen.getByText('Detail & Ubah Supplier')).toBeInTheDocument();

    // Confirm deactivates
    fireEvent.click(screen.getByRole('button', { name: /Nonaktifkan/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Nonaktifkan' }));

    await waitFor(() => {
      expect(supplierApi.setActive).toHaveBeenCalledWith('sup-1', false);
    });
    expect(toast.success).toHaveBeenCalledWith('Supplier berhasil dinonaktifkan');
  });

  it('shows delete button inside modal when supplier has no transactions and handles FK fallback', async () => {
    (supplierApi.checkCanDelete as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { can_delete: true, pembelian_count: 0, return_count: 0 },
      error: null,
    });
    (supplierApi.delete as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { deleted: false, reason: 'foreign_key' },
      error: null,
    });
    (supplierApi.setActive as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: { ...sampleSuppliers[0], is_active: false },
      error: null,
    });

    renderWithQueryClient();
    await waitFor(() => {
      expect(screen.getAllByText('PT Maju Jaya').length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getAllByText('PT Maju Jaya')[0]);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Hapus Supplier/i })).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Hapus Supplier/i }));
    expect(screen.getByText('Hapus Supplier')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ya, Hapus' }));

    await waitFor(() => {
      expect(screen.getByText('Nonaktifkan Supplier')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Ya, Nonaktifkan' }));
    await waitFor(() => {
      expect(supplierApi.setActive).toHaveBeenCalledWith('sup-1', false);
    });
  });

  it('paginates with 50 items per page', async () => {
    const manySuppliers: Supplier[] = Array.from({ length: 55 }, (_, i) => ({
      id: `sup-${i + 1}`,
      nama: `Supplier ${String(i + 1).padStart(2, '0')}`,
      kontak: null,
      alamat: null,
      is_active: true,
      created_at: null,
    }));
    (supplierApi.getAll as ReturnType<typeof vi.fn>).mockResolvedValue({
      data: manySuppliers,
      error: null,
    });

    renderWithQueryClient();
    await waitFor(() => {
      expect(screen.getAllByText('Supplier 01').length).toBeGreaterThan(0);
    });

    expect(screen.getAllByText('Supplier 50').length).toBeGreaterThan(0);
    expect(screen.queryByText('Supplier 51')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getAllByText('Supplier 51').length).toBeGreaterThan(0);
    expect(screen.queryByText('Supplier 01')).not.toBeInTheDocument();
  });
});
