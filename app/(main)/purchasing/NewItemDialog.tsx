import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { resolveDefaultKategori } from '@/lib/api/kategori';
import { generateAutoBarcode, getCategoryBarcodePrefix } from '@/lib/utils';
import { IconCheck, IconAlertCircle, IconAlertTriangle } from '@tabler/icons-react';
import { PriceInput } from '@/components/ui/PriceInput';
import { Button, Modal, SelectInput, TextInput } from '@/components/ui';
import { useHotkeys } from 'react-hotkeys-hook';
import { useKategoris } from '@/lib/hooks/useKategoris';
import { useSubmitLock } from '@/hooks/useSubmitLock';

interface NewItemDialogProps {
  open: boolean;
  initialBarcode?: string;
  initialName?: string;
  initialHargaBeli?: number;
  onClose: () => void;
  onSubmit: (data: {
    nama_barang: string;
    barcode: string;
    kategori: string;
    id_kategori?: string;
    harga_beli: number;
    harga_jual: number;
    diskon: number;
  }) => void | Promise<void>;
}

export function NewItemDialog({
  open,
  initialBarcode,
  initialName,
  initialHargaBeli,
  onClose,
  onSubmit,
}: NewItemDialogProps) {
  const [nama_barang, setNamaBarang] = useState('');
  // null = belum diubah manual (otomatis mengikuti kategori default saat tersedia)
  const [selectedKategori, setSelectedKategori] = useState<string | null>(null);
  // null = mode auto-barcode; string = input barcode manual oleh user
  const [manualBarcode, setManualBarcode] = useState<string | null>(null);
  const [autoSuffix, setAutoSuffix] = useState<string | null>(null);
  const [kategoriError, setKategoriError] = useState<string | null>(null);
  const [harga_beli, setHargaBeli] = useState(0);
  const [harga_jual, setHargaJual] = useState(0);
  const { submitting, isLockedRef, runWithLock } = useSubmitLock();
  const { data: kategoriResponse, isLoading: isKategoriLoading } = useKategoris();

  const sortedKategoris = useMemo(() => {
    const list = kategoriResponse ?? [];
    return [...list].sort((a, b) => {
      if (Boolean(a.is_default) !== Boolean(b.is_default)) {
        return a.is_default ? -1 : 1;
      }
      return a.nama.localeCompare(b.nama, 'id');
    });
  }, [kategoriResponse]);

  const defaultKategori = useMemo(
    () => resolveDefaultKategori(kategoriResponse),
    [kategoriResponse],
  );

  const kategoriOptions = useMemo(
    () =>
      sortedKategoris.map((k) => ({
        value: k.nama,
        label: k.is_default ? `${k.nama} (Default)` : k.nama,
      })),
    [sortedKategoris],
  );

  const effectiveKategori = selectedKategori ?? defaultKategori?.nama ?? '';
  const hasCategories = sortedKategoris.length > 0;
  const noCategoriesReady = !isKategoriLoading && !hasCategories;
  const missingDefaultWarning = !isKategoriLoading && hasCategories && !defaultKategori;
  const needsManualKategori = !isKategoriLoading && !effectiveKategori.trim();

  const isAutoBarcode = manualBarcode === null;
  const effectiveBarcode =
    manualBarcode !== null
      ? manualBarcode
      : effectiveKategori.trim() && autoSuffix
        ? `${getCategoryBarcodePrefix(effectiveKategori)}-${autoSuffix}`
        : '';

  const marginWarning = harga_beli > 0 && harga_jual > 0 && harga_beli >= harga_jual;

  const openKey = open ? `${initialBarcode ?? ''}|${initialName ?? ''}|${initialHargaBeli ?? ''}` : null;
  const [prevOpenKey, setPrevOpenKey] = useState<string | null>(null);
  if (openKey !== prevOpenKey) {
    setPrevOpenKey(openKey);
    if (openKey !== null) {
      setNamaBarang(initialName || '');
      setSelectedKategori(null);
      setKategoriError(null);
      setHargaBeli(initialHargaBeli && initialHargaBeli > 0 ? initialHargaBeli : 0);
      setHargaJual(0);
      const trimmedBarcode = initialBarcode?.trim() ?? '';
      setManualBarcode(trimmedBarcode ? trimmedBarcode : null);
      setAutoSuffix(null);
    }
  }

  useEffect(() => {
    if (open && !(initialBarcode && initialBarcode.trim())) {
      const timer = setTimeout(() => {
        setAutoSuffix((prev) => prev ?? generateAutoBarcode('X').split('-')[1] ?? null);
      }, 0);
      return () => clearTimeout(timer);
    }
  }, [open, initialBarcode]);

  const handleBarcodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    if (value.trim() === '') {
      setManualBarcode(null);
      if (!autoSuffix) {
        setAutoSuffix(generateAutoBarcode('X').split('-')[1] ?? null);
      }
    } else {
      setManualBarcode(value);
    }
  };

  const updateKategori = (nextKategori: string) => {
    setSelectedKategori(nextKategori);
    setKategoriError(null);
    if (manualBarcode === null && !autoSuffix) {
      setAutoSuffix(generateAutoBarcode('X').split('-')[1] ?? null);
    }
  };

  const canSubmit =
    !marginWarning && !submitting && Boolean(nama_barang.trim()) && Boolean(effectiveKategori.trim());

  const handleSubmit = async (e: React.FormEvent | Event) => {
    e.preventDefault();
    if (marginWarning || !nama_barang.trim()) return;

    const finalKategori = effectiveKategori.trim();
    if (!finalKategori) {
      setKategoriError('Pilih kategori terlebih dahulu.');
      return;
    }

    const matchedKategori = kategoriResponse?.find(
      (k) => k.nama.trim().toLowerCase() === finalKategori.toLowerCase(),
    );
    if (!matchedKategori) {
      setKategoriError('Kategori tidak ditemukan. Silakan pilih kategori yang tersedia.');
      return;
    }

    setKategoriError(null);
    await runWithLock(async () => {
      const finalBarcode = effectiveBarcode.trim() || generateAutoBarcode(matchedKategori.nama);
      await onSubmit({
        nama_barang: nama_barang.trim(),
        barcode: finalBarcode,
        kategori: matchedKategori.nama,
        id_kategori: matchedKategori.id,
        harga_beli,
        harga_jual,
        diskon: 0,
      });
    });
  };

  useHotkeys(
    'f9',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      if (canSubmit && !isLockedRef.current) {
        handleSubmit(new Event('submit') as unknown as React.FormEvent);
      }
    },
    { enableOnFormTags: true, enabled: open },
    [canSubmit, open, handleSubmit, isLockedRef],
  );

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (
        e.key === 'Escape' &&
        !e.defaultPrevented &&
        !document.querySelector('[data-select-open="true"]')
      ) {
        onClose();
      }
    };
    if (open) document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <Modal isOpen={open} onClose={onClose} title="Barang Baru" size="md" isBottomSheetOnMobile>
      <form
        onSubmit={handleSubmit}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
            if (e.defaultPrevented) return;
            e.preventDefault();
            const form = e.currentTarget;
            const focusable = Array.from(
              form.querySelectorAll(
                'input:not([type="hidden"]):not([disabled]), button[aria-haspopup="listbox"]:not([disabled]), button[type="submit"]:not([disabled])',
              ),
            ) as HTMLElement[];
            const index = focusable.indexOf(e.target as HTMLElement);
            if (index > -1 && index < focusable.length - 1) {
              focusable[index + 1].focus();
            }
          }
        }}
      >
        <div className="mb-4">
          <TextInput
            label="Nama Barang"
            value={nama_barang}
            onChange={(e) => setNamaBarang(e.target.value)}
            autoFocus
          />
        </div>

        <div className="mb-4">
          <TextInput
            label="Barcode"
            helperText="(kosongkan untuk auto generate)"
            value={effectiveBarcode}
            onChange={handleBarcodeChange}
            className="font-mono"
            placeholder={
              isAutoBarcode && !effectiveKategori.trim()
                ? 'Pilih kategori untuk generate otomatis'
                : undefined
            }
          />
          {isAutoBarcode && effectiveBarcode.trim().length > 0 && (
            <p className="text-brand-600 dark:text-brand-400 mt-1.5 flex items-center gap-1 text-xs">
              <IconCheck size={14} /> Barcode dihasilkan otomatis oleh sistem
            </p>
          )}
        </div>

        <div className="mb-5">
          <SelectInput
            label="Kategori"
            value={effectiveKategori}
            onChange={updateKategori}
            options={kategoriOptions}
            placeholder={isKategoriLoading ? 'Memuat kategori...' : 'Pilih kategori'}
            searchPlaceholder="Cari kategori..."
            emptyMessage="Kategori tidak ditemukan"
            disabled={isKategoriLoading || noCategoriesReady}
            required
          />

          {noCategoriesReady && (
            <div
              role="alert"
              className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <IconAlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <p>
                Belum ada kategori.{' '}
                <Link
                  href="/inventory/kategori"
                  className="font-semibold underline hover:text-amber-900 dark:hover:text-amber-100"
                >
                  Tambah &amp; pilih kategori default di Manajemen Kategori
                </Link>
                .
              </p>
            </div>
          )}

          {missingDefaultWarning && !kategoriError && (
            <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-300">
              {needsManualKategori
                ? 'Pilih kategori terlebih dahulu (belum ada kategori default). '
                : 'Belum ada kategori default. '}
              <Link href="/inventory/kategori" className="font-semibold underline">
                Atur default
              </Link>
            </p>
          )}

          {kategoriError && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400">
              {kategoriError}
            </p>
          )}
        </div>

        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-2 block text-sm font-semibold text-neutral-700 dark:text-neutral-300">
              Harga Beli
            </label>
            <PriceInput
              value={harga_beli}
              onChange={setHargaBeli}
              className="focus:border-brand-500 w-full rounded-xl border border-white/40 bg-white/50 px-3 py-2.5 shadow-sm backdrop-blur-sm transition-all focus:outline-none dark:border-white/10 dark:bg-neutral-950/50"
              min={0}
            />
          </div>
          <div>
            <label className="mb-2 block text-sm font-semibold text-neutral-700 dark:text-neutral-300">
              Harga Jual
            </label>
            <PriceInput
              value={harga_jual}
              onChange={setHargaJual}
              className="focus:border-brand-500 w-full rounded-xl border border-white/40 bg-white/50 px-3 py-2.5 shadow-sm backdrop-blur-sm transition-all focus:outline-none dark:border-white/10 dark:bg-neutral-950/50"
              min={0}
            />
          </div>
        </div>

        {marginWarning && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600 dark:border-red-900/50 dark:bg-red-900/20 dark:text-red-400">
            <IconAlertCircle className="h-5 w-5 shrink-0" />
            <p>
              Harga Beli lebih besar atau sama dengan Harga Jual. Silakan periksa kembali untuk
              menghindari margin negatif.
            </p>
          </div>
        )}

        <div className="flex gap-3">
          <Button
            variant="primary"
            type="submit"
            className="w-full"
            disabled={!canSubmit}
            loading={submitting}
          >
            {submitting ? 'Menyimpan...' : 'Simpan (F9)'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
