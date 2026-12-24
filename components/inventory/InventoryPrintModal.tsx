'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { IconPrinter } from '@tabler/icons-react';
import { Modal } from '@/components/ui/Modal';
import TextInput from '@/components/ui/TextInput';
import SelectInput from '@/components/ui/SelectInput';
import Button from '@/components/ui/Button';
import { formatCurrency } from '@/lib/utils';
import { resolveLabelPrice } from '@/lib/utils/label-pricing';
import { fetchApi } from '@/lib/fetchApi';
import { promoApi } from '@/lib/api';
import { gudangApi } from '@/lib/api/warehouse';
import { useAuthStore } from '@/lib/auth';
import { toast } from 'sonner';
import { InventoryItem } from '@/types/inventory';
import { useSubmitLock } from '@/hooks/useSubmitLock';

export interface InventoryPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: InventoryItem | null;
  nested?: boolean;
}

export default function InventoryPrintModal({
  isOpen,
  onClose,
  item,
  nested,
}: InventoryPrintModalProps) {
  const profile = useAuthStore((state) => state.profile);
  const [templates, setTemplates] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [printForm, setPrintForm] = useState({ template_id: '', gudang_id: '', qty: 1 });
  const [activePromosMap, setActivePromosMap] = useState<Record<string, number>>({});
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState(false);
  const { submitting: isPrinting, runWithLock } = useSubmitLock();

  const itemKey = isOpen && item ? item.id : null;
  const [prevItemKey, setPrevItemKey] = useState<string | null>(null);
  if (itemKey !== prevItemKey) {
    setPrevItemKey(itemKey);
    if (itemKey !== null) {
      setPrintForm({ template_id: '', gudang_id: '', qty: 1 });
      setActivePromosMap({});
      setPromoError(false);
      setPromoLoading(true);
    }
  }

  const reloadPromoPreview = useCallback(async () => {
    if (!item) return;
    setPromoLoading(true);
    setPromoError(false);
    try {
      const map = await promoApi.getActivePromosMap({ inventoryIds: [item.id] });
      setActivePromosMap(map);
    } catch {
      setPromoError(true);
    } finally {
      setPromoLoading(false);
    }
  }, [item]);

  useEffect(() => {
    if (isOpen && item) {
      let active = true;

      const loadInitialData = async () => {
        try {
          const [templatesResult, gudangResult, promoResult] = await Promise.allSettled([
            fetchApi('/api/templates').then((res) => res.json()),
            gudangApi.getAll({ activeOnly: true }),
            promoApi.getActivePromosMap({ inventoryIds: [item.id] }),
          ]);

          let initialTemplateId = '';
          if (
            templatesResult.status === 'fulfilled' &&
            templatesResult.value?.templates?.length > 0
          ) {
            if (active) setTemplates(templatesResult.value.templates);
            initialTemplateId = templatesResult.value.templates[0].id;
          } else if (templatesResult.status === 'rejected') {
            console.error('Error fetching print templates', templatesResult.reason);
          }

          let initialGudangId = '';
          const gudangList =
            gudangResult.status === 'fulfilled' ? gudangResult.value.data : null;
          if (gudangList && gudangList.length > 0) {
            if (active) setWarehouses(gudangList);
            const userGudang = profile?.default_gudang_id
              ? gudangList.find((g) => g.id === profile.default_gudang_id)
              : null;
            const defaultGudang = gudangList.find((g) => g.is_default);
            initialGudangId = (userGudang || defaultGudang || gudangList[0]).id;
          } else if (gudangResult.status === 'rejected') {
            console.error('Error fetching print warehouses', gudangResult.reason);
          }

          if (active) {
            setPrintForm({
              template_id: initialTemplateId,
              gudang_id: initialGudangId,
              qty: 1,
            });

            if (promoResult.status === 'fulfilled') {
              setActivePromosMap(promoResult.value);
              setPromoError(false);
            } else {
              console.error('Error fetching active promo preview', promoResult.reason);
              setActivePromosMap({});
              setPromoError(true);
            }
            setPromoLoading(false);
          }
        } catch (err) {
          console.error('Error fetching print modal data', err);
          if (active) {
            setPromoError(true);
            setPromoLoading(false);
          }
        }
      };

      void loadInitialData();
      return () => {
        active = false;
      };
    }
  }, [isOpen, item, profile]);

  const handlePrintSubmit = async () => {
    if (!item || !printForm.template_id || !printForm.gudang_id) return;
    await runWithLock(async () => {
      try {
        const res = await fetchApi('/api/print', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            template_id: printForm.template_id,
            gudang_id: printForm.gudang_id,
            items: [{ inventory_id: item.id, qty: printForm.qty }],
          }),
        });

        if (res.ok) {
          toast.success('Antrean cetak berhasil dibuat');
          onClose();
        } else {
          const errorData = await res.json();
          toast.error(errorData.error || 'Gagal membuat antrean cetak');
        }
      } catch (err) {
        console.error(err);
        toast.error('Terjadi kesalahan sistem');
      }
    });
  };

  if (!item) return null;

  const pricing = resolveLabelPrice(item, activePromosMap);

  return (
    <Modal
      isOpen={isOpen && !!item}
      onClose={onClose}
      title="Cetak Label"
      size="sm"
      isBottomSheetOnMobile
      nested={nested}
    >
      <div className="space-y-4">
        <p className="text-sm text-neutral-600 dark:text-neutral-400">
          Cetak label untuk <strong>{item.nama_barang}</strong>
        </p>

        <div className="rounded-xl border border-neutral-200/70 bg-neutral-50/80 px-3.5 py-2.5 dark:border-neutral-800 dark:bg-neutral-900/60">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
              Preview Harga Label
            </span>
            {pricing.hasDiscount && (
              <span
                className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                  pricing.source === 'promo'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300'
                }`}
              >
                {pricing.source === 'promo' ? 'Promo' : 'Diskon'} -
                {formatCurrency(pricing.appliedDiskon)}
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-base font-bold text-neutral-900 tabular-nums dark:text-white">
              {formatCurrency(pricing.finalPrice)}
            </span>
            {pricing.hasDiscount && (
              <span className="text-xs text-neutral-400 line-through tabular-nums">
                {formatCurrency(pricing.basePrice)}
              </span>
            )}
          </div>
          {promoLoading && (
            <p className="mt-1 text-[11px] text-neutral-400">Memuat promo aktif...</p>
          )}
          {!promoLoading && promoError && (
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-amber-700 dark:text-amber-300">
              <span>Preview promo gagal dimuat (server tetap verifikasi saat cetak).</span>
              <button
                type="button"
                onClick={() => void reloadPromoPreview()}
                className="shrink-0 font-semibold underline hover:opacity-80"
              >
                Coba lagi
              </button>
            </div>
          )}
        </div>

        <SelectInput
          label="Gudang Tujuan"
          value={printForm.gudang_id}
          onChange={(val) => setPrintForm((prev) => ({ ...prev, gudang_id: val }))}
          clearable={false}
          inputSize="sm"
          options={warehouses.map((w) => ({
            value: w.id,
            label: `${w.nama} (${w.kode_gudang})${w.is_default ? ' - Utama' : ''}`,
          }))}
          placeholder="Pilih gudang tujuan"
          required
        />

        <SelectInput
          label="Template Label"
          value={printForm.template_id}
          onChange={(val) => setPrintForm((prev) => ({ ...prev, template_id: val }))}
          clearable={false}
          inputSize="sm"
          options={templates.map((t) => ({ value: t.id, label: t.name }))}
          placeholder="Pilih template"
        />

        <TextInput
          label="Jumlah (Qty)"
          type="number"
          min={1}
          value={printForm.qty === 0 ? '' : printForm.qty}
          placeholder="1"
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const val = e.target.value;
            setPrintForm((prev) => ({
              ...prev,
              qty: val === '' ? 0 : Math.max(1, parseInt(val, 10) || 1),
            }));
          }}
          onBlur={() => {
            if (!printForm.qty || printForm.qty < 1) {
              setPrintForm((prev) => ({ ...prev, qty: 1 }));
            }
          }}
          required
        />

        <div className="mt-6 flex gap-2.5 border-t border-neutral-200 pt-4 dark:border-neutral-800">
          <Button
            variant="subtle"
            size="sm"
            onClick={onClose}
            className="shrink-0 px-4 whitespace-nowrap"
          >
            Batal
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handlePrintSubmit}
            disabled={isPrinting || !printForm.template_id || !printForm.gudang_id}
            className="flex-1 whitespace-nowrap"
            leftIcon={<IconPrinter size={16} />}
          >
            {isPrinting ? 'Memproses...' : 'Cetak'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
