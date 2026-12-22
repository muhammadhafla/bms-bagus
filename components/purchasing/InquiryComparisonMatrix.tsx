'use client';

import React, { useMemo, useState } from 'react';
import {
  IconBrandWhatsapp,
  IconDeviceFloppy,
  IconFileTypePdf,
  IconShoppingCart,
  IconStarFilled,
} from '@tabler/icons-react';
import { Badge, Button } from '@/components/ui';
import { PriceInput } from '@/components/ui/PriceInput';
import { formatCurrency } from '@/lib/utils';
import {
  buildComparisonMatrix,
  getAutoSelectedConversionIds,
  INQUIRY_ITEM_STATUS_META,
} from '@/lib/utils/inquiry';
import type { SupplierInquiry } from '@/types/inquiry';

export interface MatrixReplyDraft {
  harga_penawaran: number | null;
  qty_tersedia: number | null;
}

interface InquiryComparisonMatrixProps {
  inquiries: SupplierInquiry[];
  isSaving?: boolean;
  onSaveReplies: (
    updates: Array<{
      id: string;
      inquiry_id: string;
      harga_penawaran: number | null;
      qty_tersedia: number | null;
    }>,
  ) => Promise<void>;
  onOpenWhatsApp: (inquiry: SupplierInquiry) => void;
  onDownloadPdf: (inquiry: SupplierInquiry) => void;
  onConvertSupplier: (
    inquiry: SupplierInquiry,
    selectedItemIds: string[],
    pendingUpdates: Array<{
      id: string;
      inquiry_id: string;
      harga_penawaran: number | null;
      qty_tersedia: number | null;
    }>,
  ) => Promise<void> | void;
}

export function InquiryComparisonMatrix({
  inquiries,
  isSaving = false,
  onSaveReplies,
  onOpenWhatsApp,
  onDownloadPdf,
  onConvertSupplier,
}: InquiryComparisonMatrixProps) {
  const [drafts, setDrafts] = useState<Record<string, MatrixReplyDraft>>({});

  const mergedInquiries = useMemo(() => {
    return inquiries.map((inq) => ({
      ...inq,
      items: (inq.items || []).map((item) => {
        const draft = drafts[item.id];
        if (!draft) return item;
        return {
          ...item,
          harga_penawaran: draft.harga_penawaran,
          qty_tersedia: draft.qty_tersedia,
        };
      }),
    }));
  }, [inquiries, drafts]);

  const rows = useMemo(() => buildComparisonMatrix(mergedInquiries), [mergedInquiries]);
  const dirtyIds = Object.keys(drafts);

  const buildPendingUpdates = () =>
    dirtyIds
      .map((itemId) => {
        const owner = inquiries.find((inq) => (inq.items || []).some((it) => it.id === itemId));
        if (!owner) return null;
        return {
          id: itemId,
          inquiry_id: owner.id,
          harga_penawaran: drafts[itemId].harga_penawaran,
          qty_tersedia: drafts[itemId].qty_tersedia,
        };
      })
      .filter(Boolean) as Array<{
      id: string;
      inquiry_id: string;
      harga_penawaran: number | null;
      qty_tersedia: number | null;
    }>;

  const updateCell = (
    itemId: string,
    originalPrice: number | null,
    originalQty: number | null,
    patch: Partial<MatrixReplyDraft>,
  ) => {
    setDrafts((prev) => {
      const current = prev[itemId] ?? {
        harga_penawaran: originalPrice,
        qty_tersedia: originalQty,
      };
      return {
        ...prev,
        [itemId]: { ...current, ...patch },
      };
    });
  };

  const handleSave = async () => {
    const updates = buildPendingUpdates();
    if (updates.length === 0) return;
    await onSaveReplies(updates);
    setDrafts({});
  };

  return (
    <div className="space-y-3">
      {dirtyIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 dark:border-amber-900/50 dark:bg-amber-950/30">
          <span className="text-xs font-medium text-amber-800 sm:text-sm dark:text-amber-200">
            {dirtyIds.length} sel balasan belum disimpan. Menyimpan otomatis menandai status item menjadi{' '}
            <strong>Dibalas</strong>.
          </span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setDrafts({})} disabled={isSaving}>
              Batal
            </Button>
            <Button
              size="sm"
              leftIcon={<IconDeviceFloppy size={15} />}
              loading={isSaving}
              onClick={handleSave}
            >
              Simpan Balasan
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">
        <table className="w-full min-w-[720px] border-collapse text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-800/60">
              <th className="sticky left-0 z-10 min-w-[210px] bg-neutral-50 px-4 py-3 font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-200">
                Barang &amp; Qty Minta
              </th>
              {mergedInquiries.map((inq) => {
                const autoIds = getAutoSelectedConversionIds(inq.id, inq.items || [], rows);
                const canConvert = autoIds.length > 0 && inq.status !== 'cancelled';
                return (
                  <th
                    key={inq.id}
                    className="min-w-[220px] border-l border-neutral-200 px-3 py-3 align-top dark:border-neutral-700"
                  >
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-bold text-neutral-900 dark:text-white">
                          {inq.supplier?.nama || 'Daftar Umum'}
                        </span>
                        <Badge variant="default" size="sm">
                          {inq.nomor_inquiry.split('/').pop()}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenWhatsApp(inq)}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
                        >
                          <IconBrandWhatsapp size={13} /> WA
                        </button>
                        <button
                          type="button"
                          onClick={() => onDownloadPdf(inq)}
                          className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-200 dark:bg-neutral-700 dark:text-neutral-200"
                        >
                          <IconFileTypePdf size={13} /> PDF
                        </button>
                        {canConvert && (
                          <button
                            type="button"
                            onClick={() => {
                              const updates = buildPendingUpdates().filter(
                                (u) => u.inquiry_id === inq.id,
                              );
                              void onConvertSupplier(inq, autoIds, updates);
                              if (updates.length > 0) {
                                setDrafts((prev) => {
                                  const next = { ...prev };
                                  for (const u of updates) delete next[u.id];
                                  return next;
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-brand-700"
                            title="Preselect item termurah & konversi ke pembelian"
                          >
                            <IconShoppingCart size={13} /> Beli ({autoIds.length})
                          </button>
                        )}
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {rows.map((row) => (
              <tr key={row.rowKey} className="align-top">
                <td className="sticky left-0 z-10 bg-white px-4 py-3 dark:bg-neutral-900">
                  <div className="font-semibold text-neutral-900 dark:text-white">
                    {row.nama_barang}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
                    <span>
                      Minta: <strong>{row.qty_minta}</strong> {row.unit || 'pcs'}
                    </span>
                    {row.harga_referensi !== null && (
                      <span>Ref: {formatCurrency(row.harga_referensi)}</span>
                    )}
                    {!row.inventory_id && (
                      <Badge variant="info" size="sm">
                        Baru
                      </Badge>
                    )}
                  </div>
                </td>

                {mergedInquiries.map((inq) => {
                  const cell = row.cellsByInquiryId[inq.id];
                  const item = cell?.item;
                  if (!item) {
                    return (
                      <td
                        key={inq.id}
                        className="border-l border-neutral-100 px-3 py-3 text-center text-xs text-neutral-400 dark:border-neutral-800"
                      >
                        —
                      </td>
                    );
                  }

                  const locked =
                    item.item_status === 'converted' ||
                    item.item_status === 'skipped' ||
                    inq.status === 'cancelled';
                  const statusMeta = INQUIRY_ITEM_STATUS_META[item.item_status];
                  const origItem = (
                    inquiries.find((x) => x.id === inq.id)?.items || []
                  ).find((it) => it.id === item.id);
                  const origPrice = origItem?.harga_penawaran ?? null;
                  const origQty = origItem?.qty_tersedia ?? null;

                  return (
                    <td
                      key={inq.id}
                      className={`border-l border-neutral-100 px-3 py-2.5 dark:border-neutral-800 ${
                        cell.isLowestPrice
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                          : item.item_status === 'skipped' || item.item_status === 'unavailable'
                            ? 'bg-neutral-50/80 opacity-75 dark:bg-neutral-800/30'
                            : ''
                      }`}
                    >
                      <div className="mb-1.5 flex items-center justify-between gap-1">
                        <Badge variant={statusMeta.variant} size="sm">
                          {statusMeta.label}
                        </Badge>
                        {cell.isLowestPrice && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                            <IconStarFilled size={9} /> Termurah
                          </span>
                        )}
                      </div>

                      {locked ? (
                        <div className="space-y-0.5 text-xs">
                          <div className="font-semibold text-neutral-900 dark:text-white">
                            {item.harga_penawaran !== null
                              ? formatCurrency(item.harga_penawaran)
                              : '—'}
                          </div>
                          <div className="text-[11px] text-neutral-500">
                            Tersedia: {item.qty_tersedia ?? '—'} {item.unit || 'pcs'}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <PriceInput
                            value={item.harga_penawaran ?? 0}
                            onChange={(val) =>
                              updateCell(item.id, origPrice, origQty, {
                                harga_penawaran: val > 0 ? val : null,
                              })
                            }
                            placeholder="Harga tawar"
                          />
                          <div className="flex items-center gap-1.5">
                            <span className="shrink-0 text-[10px] text-neutral-500">Qty ada:</span>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={item.qty_tersedia ?? ''}
                              onChange={(e) => {
                                const raw = e.target.value;
                                updateCell(item.id, origPrice, origQty, {
                                  qty_tersedia: raw === '' ? null : Math.max(0, Number(raw)),
                                });
                              }}
                              placeholder={String(item.qty_minta)}
                              className="w-full rounded-lg border border-neutral-200 bg-white px-2 py-1 text-right text-xs text-neutral-900 focus:border-brand-500 focus:outline-none dark:border-neutral-700 dark:bg-neutral-800 dark:text-white"
                            />
                          </div>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
