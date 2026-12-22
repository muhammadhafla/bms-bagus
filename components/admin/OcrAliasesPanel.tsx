'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  IconBook,
  IconCheck,
  IconEdit,
  IconPlus,
  IconRefresh,
  IconSearch,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import SelectInput from '@/components/ui/SelectInput';
import { inventoryApi } from '@/lib/api';
import { ocrAliasesApi, type SupplierOcrAlias } from '@/lib/api/ocr-aliases';
import { useSuppliers } from '@/lib/hooks/useSuppliers';
import { normalizeOcrAlias } from '@/lib/utils/ocr-invoice';
import type { InventoryItem } from '@/types/inventory';

function formatDateId(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

interface OcrAliasesPanelProps {
  refreshTrigger?: number;
}

export function OcrAliasesPanel({ refreshTrigger = 0 }: OcrAliasesPanelProps) {
  const { data: suppliers = [] } = useSuppliers({ activeOnly: false });
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [search, setSearch] = useState('');
  const [aliases, setAliases] = useState<SupplierOcrAlias[]>([]);
  const [catalog, setCatalog] = useState<InventoryItem[]>([]);
  const [customNoteDraft, setCustomNoteDraft] = useState('');
  const [loadingAliases, setLoadingAliases] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [savingAlias, setSavingAlias] = useState(false);
  const [deletingAlias, setDeletingAlias] = useState<SupplierOcrAlias | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Add form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSupplierId, setNewSupplierId] = useState('');
  const [newRawAlias, setNewRawAlias] = useState('');
  const [newInventoryId, setNewInventoryId] = useState('');

  // Inline edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRawAlias, setEditRawAlias] = useState('');
  const [editInventoryId, setEditInventoryId] = useState('');

  const loadCatalog = useCallback(async () => {
    const res = await inventoryApi.getAllForMatching();
    if (res.data) setCatalog(res.data);
  }, []);

  const loadAliases = useCallback(async (supplierId: string) => {
    setLoadingAliases(true);
    try {
      const [aliasRes, noteCtx] = await Promise.all([
        ocrAliasesApi.listAliases({
          supplierId: supplierId || undefined,
          limit: 200,
        }),
        supplierId
          ? ocrAliasesApi.getSupplierOcrContext(supplierId)
          : Promise.resolve({ customNote: '', aliases: [] }),
      ]);
      if (aliasRes.error) {
        toast.error(aliasRes.error.message || 'Gagal memuat alias supplier');
      }
      setAliases(aliasRes.data);
      setCustomNoteDraft(supplierId ? noteCtx.customNote : '');
    } finally {
      setLoadingAliases(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  useEffect(() => {
    void loadAliases(selectedSupplierId);
  }, [selectedSupplierId, loadAliases, refreshTrigger]);

  const supplierOptions = useMemo(
    () => [
      { value: '', label: 'Semua Supplier' },
      ...suppliers.map((s) => ({
        value: s.id,
        label: s.nama + (s.is_active === false ? ' (Nonaktif)' : ''),
      })),
    ],
    [suppliers],
  );

  const strictSupplierOptions = useMemo(
    () =>
      suppliers.map((s) => ({
        value: s.id,
        label: s.nama + (s.is_active === false ? ' (Nonaktif)' : ''),
      })),
    [suppliers],
  );

  const catalogOptions = useMemo(
    () =>
      catalog.map((item) => ({
        value: item.id,
        label: item.nama_barang,
        sublabel: item.kode_barcode || 'Tanpa barcode',
        badge: item.is_discontinued ? 'Discontinued' : undefined,
      })),
    [catalog],
  );

  const filteredAliases = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return aliases;
    return aliases.filter((a) => {
      const supName = a.supplier?.nama?.toLowerCase() || '';
      const invName = a.inventory?.nama_barang?.toLowerCase() || '';
      return (
        a.raw_alias.toLowerCase().includes(q) ||
        a.normalized_alias.includes(q) ||
        invName.includes(q) ||
        supName.includes(q)
      );
    });
  }, [aliases, search]);

  const handleSaveCustomNote = async () => {
    if (!selectedSupplierId) return;
    setSavingNote(true);
    try {
      const { error } = await ocrAliasesApi.updateSupplierOcrCustomNote(
        selectedSupplierId,
        customNoteDraft,
      );
      if (error) {
        toast.error(error.message || 'Gagal menyimpan aturan OCR supplier');
        return;
      }
      toast.success('Aturan kebiasaan OCR supplier disimpan.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleCreateAlias = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetSup = newSupplierId || selectedSupplierId;
    if (!targetSup) {
      toast.error('Pilih supplier terlebih dahulu.');
      return;
    }
    if (normalizeOcrAlias(newRawAlias).length < 2) {
      toast.error('Singkatan nota minimal 2 karakter.');
      return;
    }
    if (!newInventoryId) {
      toast.error('Pilih barang katalog tujuan.');
      return;
    }

    setSavingAlias(true);
    try {
      const { error } = await ocrAliasesApi.upsertSupplierOcrAliases(targetSup, [
        { raw_alias: newRawAlias.trim(), inventory_id: newInventoryId },
      ]);
      if (error) {
        toast.error(error.message || 'Gagal menyimpan alias baru');
        return;
      }
      toast.success('Alias supplier berhasil disimpan.');
      setNewRawAlias('');
      setNewInventoryId('');
      setShowAddForm(false);
      await loadAliases(selectedSupplierId);
    } finally {
      setSavingAlias(false);
    }
  };

  const handleStartEdit = (row: SupplierOcrAlias) => {
    setEditingId(row.id);
    setEditRawAlias(row.raw_alias);
    setEditInventoryId(row.inventory_id);
  };

  const handleSaveEdit = async () => {
    if (!editingId) return;
    if (!editInventoryId) {
      toast.error('Pilih barang katalog tujuan.');
      return;
    }
    setSavingAlias(true);
    try {
      const { error } = await ocrAliasesApi.updateAliasTarget(
        editingId,
        editRawAlias,
        editInventoryId,
      );
      if (error) {
        toast.error(error.message || 'Gagal memperbarui alias');
        return;
      }
      toast.success('Alias diperbarui.');
      setEditingId(null);
      await loadAliases(selectedSupplierId);
    } finally {
      setSavingAlias(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingAlias) return;
    setDeleting(true);
    try {
      const { error } = await ocrAliasesApi.deleteAlias(deletingAlias.id);
      if (error) {
        toast.error(error.message || 'Gagal menghapus alias');
        return;
      }
      toast.success(`Alias "${deletingAlias.raw_alias}" dihapus.`);
      setDeletingAlias(null);
      await loadAliases(selectedSupplierId);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <section
      aria-labelledby="ocr-aliases-heading"
      className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm sm:p-6 dark:border-neutral-800 dark:bg-neutral-900"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2
            id="ocr-aliases-heading"
            className="flex items-center gap-2.5 text-base font-bold text-neutral-900 dark:text-white"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <IconBook size={18} stroke={1.75} />
            </span>
            Kamus Alias &amp; Aturan OCR Supplier
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            Singkatan nota yang dicocokkan otomatis di client (0 token AI) dan aturan kebiasaan per
            supplier lintas perangkat.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<IconRefresh size={15} className={loadingAliases ? 'animate-spin' : ''} />}
            disabled={loadingAliases}
            onClick={() => void loadAliases(selectedSupplierId)}
          >
            Muat Ulang
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            leftIcon={<IconPlus size={15} />}
            onClick={() => {
              setNewSupplierId(selectedSupplierId);
              setShowAddForm((v) => !v);
            }}
          >
            Tambah Alias
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <SelectInput
          ariaLabel="Filter berdasarkan supplier"
          value={selectedSupplierId}
          onChange={setSelectedSupplierId}
          options={supplierOptions}
          placeholder="Semua Supplier"
          searchable
          inputSize="sm"
        />
        <div className="relative">
          <IconSearch
            size={15}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-neutral-400"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari singkatan nota atau nama barang..."
            aria-label="Cari alias supplier"
            className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 w-full rounded-xl border border-neutral-300 bg-white py-2 pr-3 pl-9 text-xs text-neutral-900 transition focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
          />
        </div>
      </div>

      {/* Supplier Custom Note Editor (when supplier selected) */}
      {selectedSupplierId && (
        <div className="space-y-2 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 p-3.5 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <label
            htmlFor="admin-supplier-ocr-note"
            className="block text-xs font-bold text-emerald-900 dark:text-emerald-200"
          >
            Aturan Kebiasaan OCR Supplier
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              id="admin-supplier-ocr-note"
              rows={2}
              maxLength={500}
              value={customNoteDraft}
              onChange={(e) => setCustomNoteDraft(e.target.value)}
              placeholder="Contoh: Qty stabilo hijau = diskon Rp 500/pcs, 1 kodi = 20 pcs"
              className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 flex-1 resize-none rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs text-neutral-900 transition focus-visible:ring-2 focus-visible:outline-none dark:border-emerald-800 dark:bg-neutral-950 dark:text-white"
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              disabled={savingNote}
              leftIcon={savingNote ? <IconRefresh size={14} className="animate-spin" /> : <IconCheck size={14} />}
              onClick={() => void handleSaveCustomNote()}
              className="self-end sm:self-center"
            >
              Simpan Aturan
            </Button>
          </div>
        </div>
      )}

      {/* Manual Add Form */}
      {showAddForm && (
        <form
          onSubmit={(e) => void handleCreateAlias(e)}
          className="grid grid-cols-1 gap-3 rounded-2xl border border-neutral-200 bg-neutral-50/70 p-3.5 sm:grid-cols-12 dark:border-neutral-800 dark:bg-neutral-800/30"
        >
          <div className="sm:col-span-3">
            <span className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
              Supplier *
            </span>
            <SelectInput
              ariaLabel="Pilih supplier untuk alias baru"
              value={newSupplierId}
              onChange={setNewSupplierId}
              options={strictSupplierOptions}
              placeholder="Pilih supplier..."
              searchable
              inputSize="sm"
            />
          </div>
          <div className="sm:col-span-3">
            <label
              htmlFor="new-ocr-raw-alias"
              className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300"
            >
              Singkatan Nota *
            </label>
            <input
              id="new-ocr-raw-alias"
              type="text"
              value={newRawAlias}
              onChange={(e) => setNewRawAlias(e.target.value)}
              placeholder="Mis. PPN STD H"
              className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 w-full rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs transition focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
            />
          </div>
          <div className="sm:col-span-4">
            <span className="mb-1 block text-[11px] font-semibold text-neutral-600 dark:text-neutral-300">
              Barang Katalog *
            </span>
            <SelectInput
              ariaLabel="Pilih barang katalog untuk alias baru"
              value={newInventoryId}
              onChange={setNewInventoryId}
              options={catalogOptions}
              placeholder="Pilih barang..."
              searchable
              inputSize="sm"
            />
          </div>
          <div className="flex items-end justify-end gap-1.5 sm:col-span-2">
            <Button
              type="button"
              variant="subtle"
              size="sm"
              onClick={() => setShowAddForm(false)}
            >
              Batal
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={savingAlias}>
              Simpan
            </Button>
          </div>
        </form>
      )}

      {/* Alias Table */}
      <div className="overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <table className="w-full min-w-[640px] border-collapse text-left text-xs">
          <thead className="bg-neutral-50 text-[11px] font-bold tracking-wide text-neutral-500 uppercase dark:bg-neutral-800/60 dark:text-neutral-400">
            <tr>
              <th className="px-3 py-2.5">Singkatan Nota</th>
              <th className="px-3 py-2.5">Barang Katalog</th>
              {!selectedSupplierId && <th className="px-3 py-2.5">Supplier</th>}
              <th className="px-3 py-2.5 text-center">Dipakai</th>
              <th className="px-3 py-2.5">Diperbarui</th>
              <th className="px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {loadingAliases ? (
              <tr>
                <td colSpan={selectedSupplierId ? 5 : 6} className="px-3 py-6 text-center text-neutral-500">
                  Memuat kamus alias...
                </td>
              </tr>
            ) : filteredAliases.length === 0 ? (
              <tr>
                <td colSpan={selectedSupplierId ? 5 : 6} className="px-3 py-6 text-center text-neutral-500">
                  {search.trim() ? (
                    <div className="flex flex-col items-center gap-2">
                      <span>Tidak ada alias yang cocok dengan pencarian &ldquo;{search.trim()}&rdquo;.</span>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setSearch('')}
                      >
                        Reset Pencarian
                      </Button>
                    </div>
                  ) : (
                    <>
                      Belum ada alias supplier. Alias akan terpelajari otomatis saat staf mencocokkan
                      barang di Scan Nota OCR.
                    </>
                  )}
                </td>
              </tr>
            ) : (
              filteredAliases.map((row) => {
                const isEditing = editingId === row.id;
                return (
                  <tr
                    key={row.id}
                    className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30"
                  >
                    <td className="px-3 py-2 font-mono font-semibold text-neutral-900 dark:text-white">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editRawAlias}
                          onChange={(e) => setEditRawAlias(e.target.value)}
                          aria-label="Edit singkatan nota"
                          className="focus-visible:border-brand-500 focus-visible:ring-brand-500/25 w-full rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs focus-visible:ring-2 focus-visible:outline-none dark:border-neutral-700 dark:bg-neutral-950"
                        />
                      ) : (
                        row.raw_alias
                      )}
                    </td>
                    <td className="px-3 py-2 text-neutral-700 dark:text-neutral-200">
                      {isEditing ? (
                        <SelectInput
                          ariaLabel="Edit barang katalog tujuan"
                          value={editInventoryId}
                          onChange={setEditInventoryId}
                          options={catalogOptions}
                          searchable
                          inputSize="sm"
                          usePortal
                        />
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium">
                            {row.inventory?.nama_barang || 'Barang terhapus'}
                          </span>
                          {row.inventory?.is_discontinued && (
                            <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
                              Discontinued
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    {!selectedSupplierId && (
                      <td className="px-3 py-2 text-neutral-600 dark:text-neutral-400">
                        {row.supplier?.nama || '-'}
                      </td>
                    )}
                    <td className="px-3 py-2 text-center tabular-nums">
                      <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                        {row.usage_count}×
                      </span>
                    </td>
                    <td className="px-3 py-2 text-neutral-500 dark:text-neutral-400">
                      {formatDateId(row.updated_at)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="inline-flex items-center gap-1">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              disabled={savingAlias}
                              onClick={() => void handleSaveEdit()}
                              aria-label="Simpan perubahan alias"
                              className="focus-visible:ring-brand-500 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-2 focus-visible:outline-none disabled:opacity-50"
                            >
                              <IconCheck size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Batal edit alias"
                              className="focus-visible:ring-brand-500 inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-neutral-800"
                            >
                              <IconX size={15} />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleStartEdit(row)}
                              aria-label={`Edit alias ${row.raw_alias}`}
                              className="hover:text-brand-600 focus-visible:ring-brand-500 inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-neutral-800"
                            >
                              <IconEdit size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingAlias(row)}
                              aria-label={`Hapus alias ${row.raw_alias}`}
                              className="focus-visible:ring-brand-500 inline-flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 hover:bg-rose-50 hover:text-rose-600 focus-visible:ring-2 focus-visible:outline-none dark:hover:bg-rose-950/40"
                            >
                              <IconTrash size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        isOpen={Boolean(deletingAlias)}
        title="Hapus Alias Supplier?"
        message={`Singkatan "${deletingAlias?.raw_alias ?? ''}" akan dihapus dari kamus alias OCR.`}
        confirmLabel="Hapus"
        cancelLabel="Batal"
        danger
        isLoading={deleting}
        onCancel={() => setDeletingAlias(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </section>
  );
}
