'use client';

import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useSubmitLock } from '@/hooks/useSubmitLock';
import {
  returnApi,
  AggregatedReturnItem,
  MetodeKompensasi,
  ALASAN_RETUR_LABEL_MAP,
  METODE_KOMPENSASI_LABEL_MAP,
} from '@/lib/api/return';
import { generateIdempotencyKey } from '@/lib/utils';
import { downloadOrShareFile } from '@/lib/utils/file-share';
import { queryKeys, invalidatePurchasingMutation } from '@/lib/queryKeys';
import { Supplier } from '@/lib/api/supplier';

export interface ReturnPreviewData {
  idempotencyKey: string;
  tanggal: string;
  supplierNama: string;
  supplierId: string;
  gudangId: string;
  gudangNama: string;
  metodeKompensasi: MetodeKompensasi;
  refundReceived: boolean;
  note: string;
  items: AggregatedReturnItem[];
  totalAmount: number;
  totalQty: number;
  productCount: number;
}

export interface ReturnSuccessModalData {
  returnId: string;
  total: number;
  itemCount: number;
  productCount: number;
  supplierNama: string;
  metodeKompensasi: MetodeKompensasi;
  refundReceived: boolean;
}

interface UseReturnSubmitParams {
  selectedSupplier: Supplier | null;
  selectedGudangId: string;
  selectedGudangNama: string;
  tanggal: string;
  activeCartItems: AggregatedReturnItem[];
  metodeKompensasi: MetodeKompensasi;
  refundReceived: boolean;
  note: string;
  totalReturnAmount: number;
  totalReturnQty: number;
  setError: (msg: string | null) => void;
  clearAfterSubmit: () => void;
}

export function useReturnSubmit({
  selectedSupplier,
  selectedGudangId,
  selectedGudangNama,
  tanggal,
  activeCartItems,
  metodeKompensasi,
  refundReceived,
  note,
  totalReturnAmount,
  totalReturnQty,
  setError,
  clearAfterSubmit,
}: UseReturnSubmitParams) {
  const queryClient = useQueryClient();

  const { submitting, runWithLock } = useSubmitLock();
  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<ReturnPreviewData | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [successModalData, setSuccessModalData] = useState<ReturnSuccessModalData | null>(null);

  const handlePrepareSubmit = useCallback(() => {
    if (!selectedSupplier) {
      setError('Pilih supplier terlebih dahulu.');
      return;
    }
    if (activeCartItems.length === 0 || totalReturnQty === 0) {
      setError('Keranjang retur masih kosong.');
      return;
    }

    setError(null);
    setPreviewData({
      idempotencyKey: generateIdempotencyKey(),
      tanggal,
      supplierNama: selectedSupplier.nama,
      supplierId: selectedSupplier.id,
      gudangId: selectedGudangId,
      gudangNama: selectedGudangNama,
      metodeKompensasi,
      refundReceived: metodeKompensasi === 'refund_kas' ? refundReceived : false,
      note: note.trim(),
      items: activeCartItems,
      totalAmount: totalReturnAmount,
      totalQty: totalReturnQty,
      productCount: activeCartItems.length,
    });
    setShowPreview(true);
  }, [
    selectedSupplier,
    activeCartItems,
    totalReturnQty,
    tanggal,
    selectedGudangId,
    selectedGudangNama,
    metodeKompensasi,
    refundReceived,
    note,
    totalReturnAmount,
    setError,
  ]);

  const handleConfirmSubmit = useCallback(async () => {
    if (!previewData) return;

    const itemsPayload: { pembelian_item_id: string; inventory_id: string; qty: number }[] = [];
    previewData.items.forEach((item) => {
      item.batches.forEach((batch) => {
        if (batch.allocated_qty > 0) {
          itemsPayload.push({
            pembelian_item_id: batch.pembelian_item_id,
            inventory_id: item.inventory_id,
            qty: batch.allocated_qty,
          });
        }
      });
    });

    if (itemsPayload.length === 0) {
      setError('Tidak ada rincian nota yang valid untuk disimpan.');
      return;
    }

    await runWithLock(async () => {
      setError(null);

      const kompensasiLabel = METODE_KOMPENSASI_LABEL_MAP[previewData.metodeKompensasi];
      const alasanSummary = previewData.items
        .map((i) => `${i.nama_barang} (${ALASAN_RETUR_LABEL_MAP[i.alasan] || i.alasan})`)
        .join(', ');

      const fullNote = [
        `[Penyelesaian: ${kompensasiLabel}]`,
        `[Alasan: ${alasanSummary}]`,
        previewData.note ? `Catatan: ${previewData.note}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

      try {
        const result = await returnApi.submitBatchReturn({
          supplier_id: previewData.supplierId,
          supplier_nama: previewData.supplierNama,
          tanggal: previewData.tanggal,
          note: fullNote,
          idempotency_key: previewData.idempotencyKey,
          gudang_id: previewData.gudangId || undefined,
          metode_kompensasi: previewData.metodeKompensasi,
          refund_received: previewData.refundReceived,
          items: itemsPayload,
        });

        if (result.error) {
          setError(result.error.message || 'Gagal menyimpan transaksi retur.');
          return;
        }

        const returnId = result.data as string;
        await invalidatePurchasingMutation(queryClient);
        await queryClient.invalidateQueries({
          queryKey: queryKeys.transactions.availableReturnCreditsAll,
        });

        clearAfterSubmit();
        setShowPreview(false);
        setSuccessModalData({
          returnId,
          total: previewData.totalAmount,
          itemCount: previewData.totalQty,
          productCount: previewData.productCount,
          supplierNama: previewData.supplierNama,
          metodeKompensasi: previewData.metodeKompensasi,
          refundReceived: previewData.refundReceived,
        });
        toast.success('Transaksi retur pembelian berhasil disimpan.');
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : 'Terjadi kesalahan sistem saat menyimpan retur.',
        );
      }
    });
  }, [previewData, queryClient, setError, clearAfterSubmit, runWithLock]);

  const handleExportPdf = useCallback(async (returnId: string) => {
    setExportingPdf(true);
    setPdfError(null);
    try {
      await downloadOrShareFile(
        `/api/export/inventory/return/${returnId}`,
        `Surat_Retur_${returnId.slice(0, 8)}.pdf`,
        'Surat Retur Barang',
      );
    } catch (err: unknown) {
      setPdfError(err instanceof Error ? err.message : 'Gagal mengunduh Surat Retur PDF');
    } finally {
      setExportingPdf(false);
    }
  }, []);

  return {
    submitting,
    showPreview,
    setShowPreview,
    previewData,
    exportingPdf,
    pdfError,
    successModalData,
    setSuccessModalData,
    handlePrepareSubmit,
    handleConfirmSubmit,
    handleExportPdf,
  };
}
