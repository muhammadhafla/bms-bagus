'use client';

import {
  IconBrandWhatsapp,
  IconCheck,
  IconChevronDown,
  IconCopy,
  IconFileTypePdf,
  IconPlus,
} from '@tabler/icons-react';
import { Badge, Button, Modal, TextInput } from '@/components/ui';
import { DropdownMenu } from '@/components/ui/DropdownMenu/DropdownMenu';
import { buildInquiryPdfIntroMessage, buildInquiryWhatsAppMessage } from '@/lib/utils/inquiry';
import type { SupplierInquiry } from '@/types/inquiry';

export interface NewFreeItemModalProps {
  isOpen: boolean;
  nama: string;
  barcode: string;
  unit: string;
  qty: number;
  note: string;
  onClose: () => void;
  onNamaChange: (value: string) => void;
  onBarcodeChange: (value: string) => void;
  onUnitChange: (value: string) => void;
  onQtyChange: (value: number) => void;
  onNoteChange: (value: string) => void;
  onSubmit: () => void;
}

export function NewFreeItemModal({
  isOpen,
  nama,
  barcode,
  unit,
  qty,
  note,
  onClose,
  onNamaChange,
  onBarcodeChange,
  onUnitChange,
  onQtyChange,
  onNoteChange,
  onSubmit,
}: NewFreeItemModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Tambah Barang Baru (Luar Katalog)"
      size="md"
      isBottomSheetOnMobile
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
          Barang ini <strong>belum masuk ke master inventory</strong>. Anda baru perlu
          mendaftarkannya saat deal dibeli agar tidak ada SKU sampah jika stok kosong.
        </div>
        <TextInput
          label="Nama Barang"
          value={nama}
          onChange={(e) => onNamaChange(e.target.value)}
          placeholder="Contoh: Snack Viral Rasa Matcha 100g"
          autoFocus
        />
        <div className="grid grid-cols-3 gap-2.5">
          <TextInput
            label="Qty Minta"
            type="number"
            min={1}
            value={String(qty)}
            onChange={(e) => onQtyChange(Math.max(1, Number(e.target.value) || 1))}
          />
          <TextInput
            label="Satuan"
            value={unit}
            onChange={(e) => onUnitChange(e.target.value)}
            placeholder="pcs / dus"
          />
          <TextInput
            label="Barcode (ops.)"
            value={barcode}
            onChange={(e) => onBarcodeChange(e.target.value)}
          />
        </div>
        <TextInput
          label="Catatan Item (opsional)"
          value={note}
          onChange={(e) => onNoteChange(e.target.value)}
          placeholder="Ukuran / rasa / kemasan"
        />
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={onClose}>
            Batal
          </Button>
          <Button leftIcon={<IconPlus size={16} aria-hidden="true" />} onClick={onSubmit}>
            Tambahkan
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export interface CreatedBatchModalProps {
  batch: SupplierInquiry[] | null;
  onClose: () => void;
  onNavigateList: () => void;
  onNavigateDetail: (id: string) => void;
  onExportPdf: (inq: SupplierInquiry) => void;
  onOpenWa: (inq: SupplierInquiry) => void;
  onCopyText: (message: string, successMessage: string) => void;
}

export function CreatedBatchModal({
  batch,
  onClose,
  onNavigateList,
  onNavigateDetail,
  onExportPdf,
  onOpenWa,
  onCopyText,
}: CreatedBatchModalProps) {
  return (
    <Modal
      isOpen={Boolean(batch)}
      onClose={onClose}
      title={`${batch?.length || 0} Draft Inquiry Siap Dikirim`}
      size="lg"
      isBottomSheetOnMobile
    >
      <div className="space-y-3">
        <p className="text-xs text-neutral-600 dark:text-neutral-300">
          Seluruh draft sudah terikat dalam 1 grup perbandingan. Kirim sekarang langsung dari sini:
        </p>
        <div className="space-y-2">
          {(batch || []).map((inq) => (
            <div
              key={inq.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 p-3 dark:border-neutral-700"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-neutral-900 dark:text-white">
                    {inq.supplier?.nama || 'Daftar Umum'}
                  </span>
                  <Badge variant={inq.status === 'sent' ? 'info' : 'default'} size="sm">
                    {inq.status === 'sent' ? 'Terkirim' : 'Draft'}
                  </Badge>
                </div>
                <div className="text-xs text-neutral-500">
                  {inq.nomor_inquiry} • {inq.items?.length || 0} item
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {inq.supplier_id ? (
                  <>
                    <Button
                      size="sm"
                      variant="primary"
                      leftIcon={<IconFileTypePdf size={14} aria-hidden="true" />}
                      onClick={() => onExportPdf(inq)}
                    >
                      PDF
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<IconBrandWhatsapp size={14} aria-hidden="true" />}
                      onClick={() => onOpenWa(inq)}
                    >
                      WA
                    </Button>
                    <DropdownMenu
                      align="right"
                      items={[
                        {
                          label: 'Pengantar PDF',
                          value: 'pdf-intro',
                          icon: <IconCopy size={14} aria-hidden="true" />,
                        },
                        {
                          label: 'Teks Lengkap',
                          value: 'full-wa',
                          icon: <IconCopy size={14} aria-hidden="true" />,
                        },
                      ]}
                      onSelect={(val) => {
                        if (val === 'pdf-intro') {
                          onCopyText(
                            buildInquiryPdfIntroMessage(inq, inq.items || []),
                            'Pengantar PDF disalin',
                          );
                        } else {
                          onCopyText(
                            buildInquiryWhatsAppMessage(inq, inq.items || []),
                            'Teks WA disalin',
                          );
                        }
                      }}
                      trigger={
                        <span className="inline-flex h-8 items-center gap-1 rounded-xl border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700">
                          <IconCopy size={14} aria-hidden="true" />
                          Salin
                          <IconChevronDown size={13} aria-hidden="true" />
                        </span>
                      }
                    />
                  </>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => onNavigateDetail(inq.id)}>
                    Pilih Supplier
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onNavigateList}>
            Ke Daftar Inquiry
          </Button>
          <Button
            leftIcon={<IconCheck size={16} aria-hidden="true" />}
            onClick={() => {
              if (batch?.[0]) onNavigateDetail(batch[0].id);
            }}
          >
            Buka Matriks Perbandingan
          </Button>
        </div>
      </div>
    </Modal>
  );
}
