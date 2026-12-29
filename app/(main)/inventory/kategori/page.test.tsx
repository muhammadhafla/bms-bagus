import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAll: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  setDefault: vi.fn(),
  delete: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
  toastWarning: vi.fn(),
}));

vi.mock('@/lib/api', () => ({
  kategoriApi: {
    getAll: mocks.getAll,
    create: mocks.create,
    update: mocks.update,
    setDefault: mocks.setDefault,
    delete: mocks.delete,
  },
}));

vi.mock('sonner', () => ({
  toast: {
    success: mocks.toastSuccess,
    error: mocks.toastError,
    warning: mocks.toastWarning,
  },
}));

vi.mock('@/lib/auth', () => ({
  useIsAdmin: () => true,
}));

vi.mock('@/components/role', () => ({
  AdminOnly: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('next/dynamic', () => ({
  default: () => {
    const Passthrough = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;
    return Passthrough;
  },
}));

vi.mock('@/components/ui/Modal', () => ({
  Modal: ({
    isOpen,
    title,
    children,
  }: {
    isOpen: boolean;
    title?: string;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}));

import KategoriPage from './page';

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <KategoriPage />
    </QueryClientProvider>,
  );
}

describe('KategoriPage default category management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows warning banner when categories exist without any default', async () => {
    mocks.getAll.mockResolvedValue({
      data: [
        { id: 'c1', nama: 'umum', is_default: false, created_at: '2026-12-29T00:00:00Z' },
      ],
      error: null,
    });

    renderPage();
    expect(await screen.findByText('Belum ada kategori default')).toBeInTheDocument();
  });

  it('shows Default badge and allows switching default via quick action', async () => {
    mocks.getAll.mockResolvedValue({
      data: [
        { id: 'c1', nama: 'umum', is_default: true, created_at: '2026-12-29T00:00:00Z' },
        { id: 'c2', nama: 'Alat Tulis', is_default: false, created_at: '2026-12-29T00:00:00Z' },
      ],
      error: null,
    });
    mocks.setDefault.mockResolvedValue({
      data: { id: 'c2', nama: 'Alat Tulis', is_default: true, created_at: '2026-12-29T00:00:00Z' },
      error: null,
    });

    renderPage();
    expect(await screen.findByText('Default')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Opsi untuk Alat Tulis'));
    fireEvent.click(screen.getByRole('button', { name: 'Jadikan Default' }));

    await waitFor(() => {
      expect(mocks.setDefault).toHaveBeenCalledWith('c2');
      expect(mocks.toastSuccess).toHaveBeenCalledWith(
        '"Alat Tulis" ditetapkan sebagai kategori default',
      );
    });
  });

  it('blocks deleting default category when other categories exist', async () => {
    mocks.getAll.mockResolvedValue({
      data: [
        { id: 'c1', nama: 'umum', is_default: true, created_at: '2026-12-29T00:00:00Z' },
        { id: 'c2', nama: 'Alat Tulis', is_default: false, created_at: '2026-12-29T00:00:00Z' },
      ],
      error: null,
    });

    renderPage();
    await screen.findByText('umum');

    fireEvent.click(screen.getByLabelText('Opsi untuk umum'));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));

    expect(mocks.toastError).toHaveBeenCalledWith(
      'Pindahkan status default ke kategori lain terlebih dahulu sebelum menghapus kategori ini.',
    );
    expect(mocks.delete).not.toHaveBeenCalled();
  });

  it('rejects case-insensitive duplicate name before calling API', async () => {
    mocks.getAll.mockResolvedValue({
      data: [
        { id: 'c1', nama: 'umum', is_default: true, created_at: '2026-12-29T00:00:00Z' },
      ],
      error: null,
    });

    renderPage();
    await screen.findByText('umum');

    fireEvent.click(screen.getByRole('button', { name: /Tambah Kategori/i }));
    fireEvent.change(screen.getByPlaceholderText('Masukkan nama kategori'), {
      target: { value: 'UMUM' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.toastError).toHaveBeenCalledWith(
      'Kategori "umum" sudah ada (nama tidak membedakan huruf besar/kecil).',
    );
  });

  it('shows friendly message when create succeeds but setDefault fails', async () => {
    mocks.getAll.mockResolvedValue({ data: [], error: null });
    mocks.create.mockResolvedValue({
      data: { id: 'c9', nama: 'ATK', is_default: false, created_at: '2026-12-29T00:00:00Z' },
      error: null,
    });
    mocks.setDefault.mockResolvedValue({
      data: null,
      error: { message: 'network error' },
    });

    renderPage();
    await screen.findByText('Tidak ada kategori');

    fireEvent.click(screen.getByRole('button', { name: /Tambah Kategori/i }));
    fireEvent.change(screen.getByPlaceholderText('Masukkan nama kategori'), {
      target: { value: 'ATK' },
    });
    fireEvent.click(screen.getByLabelText(/Jadikan Kategori Default/i));
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => {
      expect(mocks.create).toHaveBeenCalledWith('ATK');
      expect(mocks.setDefault).toHaveBeenCalledWith('c9');
      expect(mocks.toastWarning).toHaveBeenCalled();
    });
    expect(await screen.findByText('ATK')).toBeInTheDocument();
  });

  it('shows friendly message when delete fails due to FK constraint 23503', async () => {
    mocks.getAll.mockResolvedValue({
      data: [
        { id: 'c1', nama: 'umum', is_default: true, created_at: '2026-12-29T00:00:00Z' },
        { id: 'c2', nama: 'Sandal', is_default: false, created_at: '2026-12-29T00:00:00Z' },
      ],
      error: null,
    });
    mocks.delete.mockResolvedValue({
      data: null,
      error: { code: '23503', message: 'violates foreign key constraint' },
    });

    renderPage();
    await screen.findByText('Sandal');

    fireEvent.click(screen.getByLabelText('Opsi untuk Sandal'));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
    // Confirm dialog button
    const confirmButtons = screen.getAllByRole('button', { name: 'Hapus' });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(mocks.toastError).toHaveBeenCalledWith(
        'Kategori tidak dapat dihapus karena masih digunakan oleh barang.',
      );
    });
  });
});
