// @vitest-environment node
import fs from 'fs';
import path from 'path';
import React from 'react';
import { describe, expect, it } from 'vitest';
import { renderToBuffer } from '@react-pdf/renderer';
import { PurchasingInquiryPdfDoc } from './purchasing-inquiry-pdf';
import { generateCode128DataUrl, generateQrCodeDataUrl } from '@/lib/utils/barcode-generator';

const sampleInquiry = {
  nomor_inquiry: 'INQ/202612/0002',
  tanggal: '2026-12-22',
  status: 'draft' as const,
  catatan: 'Mohon konfirmasi stok siap kirim sebelum Jumat.',
  supplier: {
    nama: 'BERLIN',
    kontak: '0812-3456-7890',
    alamat: 'Jl. Tondano pekalongan',
  },
  gudang: {
    nama: 'Wonopringgo',
    kode_gudang: 'PK01',
    alamat: 'Jl. Raya Wonopringgo, Pekalongan',
    penanggung_jawab: 'Admin Pembelian',
    kontak_pj: null,
  },
  items: [
    { id: '1', kode_barcode: 'AUTO-449094', nama_barang: 'ALIBABA 524K-2', unit: 'pcs', qty_minta: 1, harga_referensi: 15000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '2', kode_barcode: 'AUTO-MTVFZRUR-K8IJ', nama_barang: 'BOLONI ROBLOK TG', unit: 'pcs', qty_minta: 1, harga_referensi: 22000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '3', kode_barcode: 'AUTO-MTVF-GAF7-N3XY', nama_barang: 'COMFY 24002 puma', unit: 'pcs', qty_minta: 1, harga_referensi: 18500, harga_penawaran: null, qty_tersedia: null, catatan_item: 'Seri warna gelap, ukuran 38-42', item_status: 'pending' as const },
    { id: '4', kode_barcode: 'AUTO-MTVFGTT8-B14T', nama_barang: 'COMFY 609 TG', unit: 'pcs', qty_minta: 1, harga_referensi: 19000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '5', kode_barcode: 'AUTO-MVHP-PU6W-RPWT', nama_barang: 'DILI 263', unit: 'pcs', qty_minta: 1, harga_referensi: 17000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '6', kode_barcode: 'AUTO-115350', nama_barang: 'DILI 862', unit: 'pcs', qty_minta: 1, harga_referensi: 16500, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '7', kode_barcode: 'AUTO-MTE4QI7U-IYQX', nama_barang: 'DULUX 740D', unit: 'pcs', qty_minta: 1, harga_referensi: 18500, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '8', kode_barcode: 'AUTO-MVS7NSD9-230K', nama_barang: 'MODIS 9001', unit: 'pcs', qty_minta: 1, harga_referensi: 21000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '9', kode_barcode: 'AUTO-MUE0MXNO-80Y7', nama_barang: 'NEW ERA 10103', unit: 'pcs', qty_minta: 1, harga_referensi: 25000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '10', kode_barcode: 'AUTO-MSOR5CFS-QLZH', nama_barang: 'NEW ERA TK 49119', unit: 'pcs', qty_minta: 1, harga_referensi: 24500, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '11', kode_barcode: 'AUTO-296801', nama_barang: 'POLO GREAT 03226', unit: 'pcs', qty_minta: 1, harga_referensi: 32000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '12', kode_barcode: 'AUTO-MSOQ8GX8-S58F', nama_barang: 'PORTO 1023 TG', unit: 'pcs', qty_minta: 1, harga_referensi: 28000, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
    { id: '13', kode_barcode: 'AUTO-MTVGEB0I-KA8X', nama_barang: 'PORTO 1103B', unit: 'pcs', qty_minta: 1, harga_referensi: 27500, harga_penawaran: null, qty_tersedia: null, catatan_item: null, item_status: 'pending' as const },
  ],
};

describe('PurchasingInquiryPdfDoc', () => {
  it('renders valid supplier and internal inquiry PDF documents with logo and barcodes', async () => {
    const logoPath = path.join(process.cwd(), 'public', 'images', 'logo.png');
    const logoDataUrl = fs.existsSync(logoPath)
      ? `data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`
      : '';
    const barcode128Url = await generateCode128DataUrl(sampleInquiry.nomor_inquiry, {
      scale: 3,
      height: 10,
      includeText: true,
    });
    const qrCodeUrl = await generateQrCodeDataUrl('https://bms.bagusin.sbs/inquiry/demo', {
      scale: 3,
    });

    const supplierBuf = await renderToBuffer(
      <PurchasingInquiryPdfDoc
        inquiry={sampleInquiry}
        mode="supplier"
        logoDataUrl={logoDataUrl}
        barcode128Url={barcode128Url}
      />,
    );

    const internalBuf = await renderToBuffer(
      <PurchasingInquiryPdfDoc
        inquiry={sampleInquiry}
        mode="internal"
        logoDataUrl={logoDataUrl}
        barcode128Url={barcode128Url}
        qrCodeUrl={qrCodeUrl}
      />,
    );

    expect(supplierBuf.subarray(0, 4).toString()).toBe('%PDF');
    expect(internalBuf.subarray(0, 4).toString()).toBe('%PDF');
    expect(supplierBuf.length).toBeGreaterThan(5000);
    expect(internalBuf.length).toBeGreaterThan(5000);

    if (process.env.PREVIEW_PDF_DIR) {
      fs.mkdirSync(process.env.PREVIEW_PDF_DIR, { recursive: true });
      fs.writeFileSync(path.join(process.env.PREVIEW_PDF_DIR, 'preview_supplier.pdf'), supplierBuf);
      fs.writeFileSync(path.join(process.env.PREVIEW_PDF_DIR, 'preview_internal.pdf'), internalBuf);
    }
  });
});
