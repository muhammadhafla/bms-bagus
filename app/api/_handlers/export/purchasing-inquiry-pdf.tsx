/* eslint-disable jsx-a11y/alt-text */
import React from 'react';
import path from 'path';
import fs from 'fs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { renderToStream, Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { generateCode128DataUrl, generateQrCodeDataUrl } from '@/lib/utils/barcode-generator';
import {
  buildInquiryPdfFilename,
  INQUIRY_ITEM_STATUS_META,
  INQUIRY_STATUS_META,
} from '@/lib/utils/inquiry';
import type { InquiryItemStatus, InquiryStatus } from '@/types/inquiry';

export const dynamic = 'force-dynamic';

const styles = StyleSheet.create({
  page: {
    flexDirection: 'column',
    paddingTop: 24,
    paddingBottom: 38,
    paddingHorizontal: 28,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: '#1f2937',
  },
  // Header (matching warehouse-surat-jalan-pdf.tsx)
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1.5,
    borderBottomColor: '#2563eb',
    paddingBottom: 10,
    marginBottom: 12,
  },
  companyBrand: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    width: '28%',
  },
  logo: {
    height: 36,
    width: 30,
    objectFit: 'contain',
    marginBottom: 3,
  },
  brandFallback: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#1e3a8a',
  },
  companySubtitle: {
    fontSize: 7.5,
    color: '#6b7280',
    marginTop: 2,
  },
  docTitleWrapper: {
    width: '34%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  docTitle: {
    fontSize: 13.5,
    fontWeight: 'bold',
    color: '#111827',
    letterSpacing: 0.4,
    textAlign: 'center',
  },
  docSubtitle: {
    fontSize: 8,
    color: '#4b5563',
    marginTop: 2,
    textAlign: 'center',
  },
  docNumber: {
    fontSize: 9,
    fontWeight: 'bold',
    color: '#2563eb',
    marginTop: 3,
    textAlign: 'center',
  },
  modeBadge: {
    marginTop: 3,
    fontSize: 6.8,
    fontWeight: 'bold',
    paddingVertical: 1.5,
    paddingHorizontal: 5,
    borderRadius: 3,
    backgroundColor: '#fef3c7',
    color: '#92400e',
  },
  barcodesWrapper: {
    width: '38%',
    alignItems: 'flex-end',
    justifyContent: 'flex-end',
    flexDirection: 'row',
    gap: 8,
  },
  barcode128Img: {
    width: 128,
    height: 36,
    objectFit: 'contain',
  },
  qrCodeImg: {
    width: 40,
    height: 40,
    objectFit: 'contain',
  },
  barcodeCaption: {
    fontSize: 6,
    color: '#6b7280',
    textAlign: 'center',
    marginTop: 2.5,
  },
  // Info Cards
  infoSection: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  infoCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 4,
    padding: 8,
    backgroundColor: '#f9fafb',
  },
  cardTitle: {
    fontSize: 7.5,
    fontWeight: 'bold',
    color: '#2563eb',
    textTransform: 'uppercase',
    marginBottom: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: '#dbeafe',
    paddingBottom: 2,
  },
  infoRow: {
    flexDirection: 'row',
    marginBottom: 2.5,
  },
  infoLabel: {
    width: 62,
    fontSize: 7.5,
    color: '#6b7280',
  },
  infoValue: {
    flex: 1,
    fontSize: 7.8,
    color: '#111827',
    fontWeight: 'bold',
  },
  infoValueNormal: {
    flex: 1,
    fontSize: 7.8,
    color: '#374151',
    fontWeight: 'normal',
  },
  // Metadata Bar
  metaBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#eff6ff',
    borderWidth: 1,
    borderColor: '#bfdbfe',
    borderRadius: 4,
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginBottom: 10,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaItemLabel: {
    fontSize: 7.8,
    color: '#1e40af',
  },
  metaItemVal: {
    fontSize: 7.8,
    fontWeight: 'bold',
    color: '#1e3a8a',
  },
  // Table (no color/fontFamily on shared width styles so header stays crisp white!)
  table: {
    width: '100%',
    marginBottom: 6,
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#1f2937',
    color: '#ffffff',
    paddingVertical: 5.5,
    paddingHorizontal: 6,
    borderRadius: 2,
    fontWeight: 'bold',
    fontSize: 7.5,
    alignItems: 'center',
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 0.5,
    borderBottomColor: '#e5e7eb',
    paddingVertical: 5,
    paddingHorizontal: 6,
    alignItems: 'center',
    fontSize: 7.8,
  },
  tableRowAlt: {
    backgroundColor: '#f9fafb',
  },
  // Supplier mode widths (sum = 100%)
  colNo: { width: '5%', textAlign: 'center' },
  colNoSupplier: { width: '6%', textAlign: 'center' },
  colBarcode: { width: '24%', paddingRight: 8 },
  colNameSupplier: { width: '48%', paddingRight: 8 },
  colQtySupplier: { width: '12%', textAlign: 'center' },
  colUnitSupplier: { width: '10%', textAlign: 'center' },
  // Internal mode widths (sum = 100%)
  colNameInternal: { width: '31%', paddingRight: 6 },
  colQty: { width: '7%', textAlign: 'center' },
  colUnit: { width: '6%', textAlign: 'center' },
  colPriceInternal: { width: '14%', paddingHorizontal: 3, textAlign: 'right' },
  colAvailInternal: { width: '9%', textAlign: 'center' },
  colStatus: { width: '14%', textAlign: 'center' },
  // Row-specific typography
  barcodeText: {
    fontFamily: 'Courier',
    fontSize: 7,
    color: '#374151',
  },
  nameText: {
    fontWeight: 'bold',
    fontSize: 8,
    color: '#111827',
  },
  itemNoteText: {
    fontSize: 7,
    color: '#6b7280',
    fontStyle: 'italic',
    marginTop: 1.5,
  },
  qtyText: {
    fontWeight: 'bold',
    fontSize: 8,
    color: '#111827',
  },
  tableSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    paddingHorizontal: 8,
    backgroundColor: '#f3f4f6',
    borderRadius: 3,
    marginTop: 2,
  },
  tableSummaryText: {
    fontSize: 8.2,
    fontWeight: 'bold',
    color: '#111827',
  },
  tableSummaryHighlight: {
    fontSize: 8.2,
    fontWeight: 'bold',
    color: '#1e40af',
  },
  // Notes card
  notesBox: {
    marginTop: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    backgroundColor: '#f8fafc',
  },
  notesLabel: {
    fontSize: 7,
    fontWeight: 'bold',
    color: '#475569',
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  notesText: {
    fontSize: 7.8,
    color: '#334155',
  },
  // Closing / Sender signature (supplier) & Paperless summary (internal)
  closingMessage: {
    marginTop: 14,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#dbeafe',
    borderRadius: 4,
    backgroundColor: '#f8fafc',
    fontSize: 8,
    lineHeight: 1.45,
    color: '#334155',
  },
  closingBold: {
    fontWeight: 'bold',
    color: '#1e3a8a',
  },
  senderSignWrap: {
    marginTop: 22,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingRight: 8,
  },
  senderSignCol: {
    width: 175,
    alignItems: 'center',
  },
  auditSection: {
    marginTop: 14,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 4,
    padding: 9,
    backgroundColor: '#f8fafc',
  },
  auditHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 0.5,
    borderBottomColor: '#cbd5e1',
    paddingBottom: 4,
    marginBottom: 6,
  },
  auditHeaderTitle: {
    fontSize: 7.5,
    fontWeight: 'bold',
    color: '#0f172a',
    letterSpacing: 0.4,
  },
  auditBadgeInternal: {
    fontSize: 6.8,
    fontWeight: 'bold',
    color: '#92400e',
    backgroundColor: '#fef3c7',
    paddingVertical: 1.5,
    paddingHorizontal: 5,
    borderRadius: 3,
  },
  auditGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
  },
  auditCol: {
    flex: 1,
  },
  auditLabel: {
    fontSize: 6.8,
    color: '#64748b',
    textTransform: 'uppercase',
  },
  auditVal: {
    fontSize: 8,
    fontWeight: 'bold',
    color: '#0f172a',
    marginTop: 1.5,
  },
  signatureRole: {
    fontSize: 8,
    color: '#475569',
  },
  signatureLine: {
    marginTop: 40,
    borderTopWidth: 0.8,
    borderTopColor: '#334155',
    width: '100%',
    paddingTop: 4,
    textAlign: 'center',
    fontSize: 8,
    fontWeight: 'bold',
    color: '#0f172a',
  },
  signatureSub: {
    fontSize: 7,
    color: '#64748b',
    marginTop: 1.5,
    textAlign: 'center',
  },
  disclaimer: {
    fontSize: 6.8,
    color: '#64748b',
    fontStyle: 'italic',
    textAlign: 'center',
    borderTopWidth: 0.5,
    borderTopColor: '#e2e8f0',
    marginTop: 8,
    paddingTop: 4,
  },
  // Fixed bottom footer
  footer: {
    position: 'absolute',
    bottom: 14,
    left: 28,
    right: 28,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 0.5,
    borderTopColor: '#e5e7eb',
    paddingTop: 4,
    fontSize: 6.8,
    color: '#9ca3af',
  },
});

const paramsSchema = z.object({
  id: z.uuid('ID Inquiry tidak valid'),
  mode: z.enum(['supplier', 'internal']).default('supplier'),
});

interface InquiryPdfItem {
  id: string;
  kode_barcode: string | null;
  nama_barang: string;
  unit: string | null;
  qty_minta: number;
  harga_referensi: number | null;
  harga_penawaran: number | null;
  qty_tersedia: number | null;
  catatan_item: string | null;
  item_status: InquiryItemStatus;
}

interface InquiryPdfData {
  nomor_inquiry: string;
  tanggal: string;
  status: InquiryStatus;
  catatan: string | null;
  supplier: { nama: string; kontak: string | null; alamat: string | null } | null;
  gudang: {
    nama: string;
    kode_gudang: string;
    alamat: string | null;
    penanggung_jawab: string | null;
    kontak_pj: string | null;
  } | null;
  items: InquiryPdfItem[];
}

const formatRp = (val: number | null | undefined) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '-';
  return `Rp ${Number(val).toLocaleString('id-ID')}`;
};

const formatDateShortId = (dateStr: string) => {
  try {
    const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00+07:00`);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }).format(parsed);
  } catch {
    return dateStr;
  }
};

function loadLogoDataUrl(): string {
  try {
    const candidates = [
      path.join(process.cwd(), 'public', 'images', 'logo.png'),
      path.join(process.cwd(), 'public', 'icon-192x192.png'),
    ];
    const found = candidates.find((p) => fs.existsSync(p));
    if (!found) return '';
    const buf = fs.readFileSync(found);
    return `data:image/png;base64,${buf.toString('base64')}`;
  } catch {
    return '';
  }
}

export const PurchasingInquiryPdfDoc = ({
  inquiry,
  mode,
  logoDataUrl,
  barcode128Url,
  qrCodeUrl,
}: {
  inquiry: InquiryPdfData;
  mode: 'supplier' | 'internal';
  logoDataUrl?: string;
  barcode128Url?: string;
  qrCodeUrl?: string;
}) => {
  const isInternal = mode === 'internal';
  const rows = isInternal
    ? inquiry.items
    : inquiry.items.filter((item) => item.item_status !== 'skipped');

  const totalQty = rows.reduce((acc, item) => acc + Number(item.qty_minta || 0), 0);
  const unitSet = new Set(rows.map((item) => (item.unit || 'pcs').trim().toLowerCase()));
  const singleUnit = unitSet.size === 1 ? rows[0]?.unit || 'pcs' : null;
  const totalQtyLabel = singleUnit
    ? `${totalQty.toLocaleString('id-ID')} ${singleUnit}`
    : `${totalQty.toLocaleString('id-ID')} (satuan campuran)`;

  const printedAt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());

  const statusText = isInternal
    ? INQUIRY_STATUS_META[inquiry.status]?.label || inquiry.status
    : 'Permintaan Penawaran';

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        {/* HEADER SECTION */}
        <View style={styles.headerContainer}>
          <View style={styles.companyBrand}>
            {logoDataUrl ? (
              <Image src={logoDataUrl} style={styles.logo} />
            ) : (
              <Text style={styles.brandFallback}>BMS INVENTORY</Text>
            )}
            <Text style={styles.companySubtitle}>Pengadaan &amp; Pembelian Stok</Text>
          </View>

          <View style={styles.docTitleWrapper}>
            <Text style={styles.docTitle}>{isInternal ? 'REKAP INQUIRY' : 'SURAT INQUIRY'}</Text>
            <Text style={styles.docSubtitle}>
              {isInternal ? 'ARSIP INTERNAL PEMBELIAN' : 'PERMINTAAN HARGA SUPPLIER'}
            </Text>
            <Text style={styles.docNumber}>{inquiry.nomor_inquiry}</Text>
            {isInternal ? <Text style={styles.modeBadge}>DOKUMEN INTERNAL</Text> : null}
          </View>

          <View style={styles.barcodesWrapper}>
            {barcode128Url ? (
              <View style={{ alignItems: 'center' }}>
                <Image src={barcode128Url} style={styles.barcode128Img} />
                <Text style={styles.barcodeCaption}>No. Dokumen</Text>
              </View>
            ) : null}
            {isInternal && qrCodeUrl ? (
              <View style={{ alignItems: 'center' }}>
                <Image src={qrCodeUrl} style={styles.qrCodeImg} />
                <Text style={styles.barcodeCaption}>Buka Detail</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* SUPPLIER & DESTINATION CARDS */}
        <View style={styles.infoSection}>
          <View style={styles.infoCard}>
            <Text style={styles.cardTitle}>Kepada Supplier</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Nama</Text>
              <Text style={styles.infoValue}>: {inquiry.supplier?.nama || 'Belum Ditentukan'}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Kontak</Text>
              <Text style={styles.infoValueNormal}>: {inquiry.supplier?.kontak || '-'}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Alamat</Text>
              <Text style={styles.infoValueNormal}>: {inquiry.supplier?.alamat || '-'}</Text>
            </View>
          </View>

          <View style={styles.infoCard}>
            <Text style={styles.cardTitle}>Tujuan Kirim / Cabang</Text>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Gudang</Text>
              <Text style={styles.infoValue}>
                : {inquiry.gudang ? `${inquiry.gudang.nama} (${inquiry.gudang.kode_gudang})` : 'Menyusul'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>PIC / Kontak</Text>
              <Text style={styles.infoValueNormal}>
                :{' '}
                {inquiry.gudang?.penanggung_jawab
                  ? inquiry.gudang.kontak_pj
                    ? `${inquiry.gudang.penanggung_jawab} (${inquiry.gudang.kontak_pj})`
                    : inquiry.gudang.penanggung_jawab
                  : inquiry.gudang?.kontak_pj || '-'}
              </Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>Alamat</Text>
              <Text style={styles.infoValueNormal}>: {inquiry.gudang?.alamat || '-'}</Text>
            </View>
          </View>
        </View>

        {/* METADATA BAR */}
        <View style={styles.metaBar}>
          <View style={styles.metaItem}>
            <Text style={styles.metaItemLabel}>Tanggal:</Text>
            <Text style={styles.metaItemVal}>{formatDateShortId(inquiry.tanggal)}</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaItemLabel}>Total Item:</Text>
            <Text style={styles.metaItemVal}>{rows.length} jenis barang</Text>
          </View>
          <View style={styles.metaItem}>
            <Text style={styles.metaItemLabel}>Status:</Text>
            <Text style={styles.metaItemVal}>{statusText}</Text>
          </View>
        </View>

        {/* ITEMS TABLE */}
        <View style={styles.table}>
          <View style={styles.tableHeader} fixed>
            <Text style={isInternal ? styles.colNo : styles.colNoSupplier}>No</Text>
            {!isInternal ? <Text style={styles.colBarcode}>Kode / Barcode</Text> : null}
            <Text style={isInternal ? styles.colNameInternal : styles.colNameSupplier}>
              Nama Barang
            </Text>
            <Text style={isInternal ? styles.colQty : styles.colQtySupplier}>
              {isInternal ? 'Qty' : 'Qty Diminta'}
            </Text>
            <Text style={isInternal ? styles.colUnit : styles.colUnitSupplier}>
              {isInternal ? 'Sat' : 'Satuan'}
            </Text>
            {isInternal ? <Text style={styles.colPriceInternal}>Ref. Internal</Text> : null}
            {isInternal ? <Text style={styles.colPriceInternal}>Harga Tawar</Text> : null}
            {isInternal ? <Text style={styles.colAvailInternal}>Qty Ada</Text> : null}
            {isInternal ? <Text style={styles.colStatus}>Status</Text> : null}
          </View>

          {rows.map((item, idx) => (
            <View
              key={item.id}
              style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
              wrap={false}
            >
              <Text style={isInternal ? styles.colNo : styles.colNoSupplier}>{idx + 1}</Text>
              {!isInternal ? (
                <Text style={[styles.colBarcode, styles.barcodeText]}>
                  {item.kode_barcode || '-'}
                </Text>
              ) : null}
              <View style={isInternal ? styles.colNameInternal : styles.colNameSupplier}>
                <Text style={styles.nameText}>{item.nama_barang}</Text>
                {item.catatan_item ? (
                  <Text style={styles.itemNoteText}>Catatan: {item.catatan_item}</Text>
                ) : null}
              </View>
              <Text style={[isInternal ? styles.colQty : styles.colQtySupplier, styles.qtyText]}>
                {Number(item.qty_minta)}
              </Text>
              <Text style={isInternal ? styles.colUnit : styles.colUnitSupplier}>
                {item.unit || 'pcs'}
              </Text>
              {isInternal ? (
                <>
                  <Text style={styles.colPriceInternal}>{formatRp(item.harga_referensi)}</Text>
                  <Text style={styles.colPriceInternal}>{formatRp(item.harga_penawaran)}</Text>
                  <Text style={styles.colAvailInternal}>
                    {item.qty_tersedia !== null ? Number(item.qty_tersedia) : '-'}
                  </Text>
                  <Text style={styles.colStatus}>
                    {INQUIRY_ITEM_STATUS_META[item.item_status]?.label || item.item_status}
                  </Text>
                </>
              ) : null}
            </View>
          ))}
        </View>

        {/* SUMMARY BAR */}
        <View style={styles.tableSummary} wrap={false}>
          <Text style={styles.tableSummaryText}>Total Item: {rows.length} jenis barang</Text>
          <Text style={styles.tableSummaryHighlight}>Total Qty Diminta: {totalQtyLabel}</Text>
        </View>

        {/* NOTES */}
        {inquiry.catatan ? (
          <View style={styles.notesBox} wrap={false}>
            <Text style={styles.notesLabel}>Catatan Tambahan</Text>
            <Text style={styles.notesText}>{inquiry.catatan}</Text>
          </View>
        ) : null}

        {/* CLOSING & SENDER (supplier) OR PAPERLESS ARCHIVE SUMMARY (internal) */}
        {isInternal ? (
          <View style={styles.auditSection} wrap={false}>
            <View style={styles.auditHeader}>
              <Text style={styles.auditHeaderTitle}>RINGKASAN ARSIP INTERNAL</Text>
              <Text style={styles.auditBadgeInternal}>RAHASIA INTERNAL</Text>
            </View>
            <View style={styles.auditGrid}>
              <View style={styles.auditCol}>
                <Text style={styles.auditLabel}>No. Inquiry</Text>
                <Text style={styles.auditVal}>{inquiry.nomor_inquiry}</Text>
              </View>
              <View style={styles.auditCol}>
                <Text style={styles.auditLabel}>Status Dokumen</Text>
                <Text style={styles.auditVal}>
                  {INQUIRY_STATUS_META[inquiry.status]?.label || inquiry.status}
                </Text>
              </View>
              <View style={styles.auditCol}>
                <Text style={styles.auditLabel}>Tujuan Cabang</Text>
                <Text style={styles.auditVal}>
                  {inquiry.gudang
                    ? `${inquiry.gudang.nama} (${inquiry.gudang.kode_gudang})`
                    : 'Menyusul'}
                </Text>
              </View>
            </View>
            <Text style={styles.disclaimer}>
              * Dokumen internal — memuat harga referensi pembelian. Jangan dikirim langsung ke supplier.
            </Text>
          </View>
        ) : (
          <View wrap={false}>
            <View style={styles.closingMessage}>
              <Text>
                Mohon informasikan ketersediaan stok, harga penawaran, dan estimasi pengiriman.
                Balasan dapat dikirimkan menggunakan format daftar harga / quotation Bapak/Ibu
                dengan mencantumkan nomor{' '}
                <Text style={styles.closingBold}>{inquiry.nomor_inquiry}</Text>. Terima kasih.
              </Text>
            </View>
            <View style={styles.senderSignWrap}>
              <View style={styles.senderSignCol}>
                <Text style={styles.signatureRole}>Hormat kami,</Text>
                <Text style={styles.signatureLine}>
                  {inquiry.gudang?.penanggung_jawab || 'Bagian Pembelian / Gudang'}
                </Text>
                <Text style={styles.signatureSub}>
                  {inquiry.gudang
                    ? `${inquiry.gudang.nama} (${inquiry.gudang.kode_gudang})`
                    : 'BMS Inventory'}
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* FIXED FOOTER */}
        <View style={styles.footer} fixed>
          <Text>
            {isInternal
              ? `Arsip Internal • ${inquiry.nomor_inquiry}`
              : `BMS Inventory • ${inquiry.nomor_inquiry}`}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Dicetak: ${printedAt} WIB • Hal ${pageNumber}/${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const { searchParams } = new URL(request.url);
  const parsed = paramsSchema.safeParse({
    id: params.id,
    mode: searchParams.get('mode') === 'internal' ? 'internal' : 'supplier',
  });

  if (!parsed.success) {
    return new NextResponse(parsed.error.issues[0]?.message || 'Parameter tidak valid', {
      status: 400,
    });
  }

  const { id, mode } = parsed.data;
  const supabase = await createServerSupabaseClient();

  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return new NextResponse('Unauthorized: Silakan login terlebih dahulu.', { status: 401 });
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('roles, default_gudang_id')
      .eq('id', user.id)
      .maybeSingle();

    const roles: string[] = profile?.roles || [];
    const allowed = roles.some((r) =>
      ['admin', 'finance', 'kepala_gudang', 'kepala_cabang'].includes(r),
    );
    if (!allowed) {
      return new NextResponse('Forbidden: Anda tidak memiliki akses mengekspor inquiry.', {
        status: 403,
      });
    }

    const isAdminOrFinance = roles.includes('admin') || roles.includes('finance');

    const { data: inquiry, error } = await supabase
      .from('supplier_inquiries')
      .select(
        `
          id,
          nomor_inquiry,
          tanggal,
          status,
          catatan,
          gudang_id,
          supplier:supplier_id(nama, kontak, alamat),
          gudang:gudang_id(nama, kode_gudang, alamat, penanggung_jawab, kontak_pj),
          items:supplier_inquiry_items(
            id,
            kode_barcode,
            nama_barang,
            unit,
            qty_minta,
            harga_referensi,
            harga_penawaran,
            qty_tersedia,
            catatan_item,
            item_status,
            created_at
          )
        `,
      )
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('Export inquiry query error:', error);
      return new NextResponse('Gagal memuat data inquiry', { status: 500 });
    }

    if (!inquiry) {
      return new NextResponse('Inquiry tidak ditemukan', { status: 404 });
    }

    if (!isAdminOrFinance && (!profile?.default_gudang_id || inquiry.gudang_id !== profile.default_gudang_id)) {
      return new NextResponse('Forbidden: Anda tidak memiliki akses ke cabang ini.', {
        status: 403,
      });
    }

    const sortedItems = ((inquiry.items || []) as Array<InquiryPdfItem & { created_at?: string }>)
      .sort((a, b) => (a.created_at || '').localeCompare(b.created_at || ''))
      .map((item) => ({
        ...item,
        qty_minta: Number(item.qty_minta ?? 0),
        harga_referensi:
          mode === 'internal' && item.harga_referensi !== null ? Number(item.harga_referensi) : null,
        harga_penawaran: item.harga_penawaran !== null ? Number(item.harga_penawaran) : null,
        qty_tersedia: item.qty_tersedia !== null ? Number(item.qty_tersedia) : null,
      }));

    const pdfData: InquiryPdfData = {
      nomor_inquiry: inquiry.nomor_inquiry,
      tanggal: inquiry.tanggal,
      status: inquiry.status as InquiryStatus,
      catatan: inquiry.catatan,
      supplier: (inquiry.supplier as unknown as InquiryPdfData['supplier']) || null,
      gudang: (inquiry.gudang as unknown as InquiryPdfData['gudang']) || null,
      items: sortedItems,
    };

    const logoDataUrl = loadLogoDataUrl();

    // Generate Code 128 barcode for document lookup (graceful fallback if generation fails)
    let barcode128Url = '';
    try {
      barcode128Url = await generateCode128DataUrl(inquiry.nomor_inquiry, {
        scale: 3,
        height: 11,
        includeText: true,
      });
    } catch (barcodeErr) {
      console.warn('Could not generate inquiry barcode:', barcodeErr);
    }

    // Generate QR Code only for internal archive PDF (avoids exposing login-walled URL to suppliers)
    let qrCodeUrl = '';
    if (mode === 'internal') {
      try {
        let appOrigin = 'https://bms.bagusin.sbs';
        const rawAppUrl = process.env.NEXT_PUBLIC_APP_URL;
        if (rawAppUrl) {
          try {
            const parsedAppUrl = new URL(rawAppUrl);
            if (parsedAppUrl.protocol === 'http:' || parsedAppUrl.protocol === 'https:') {
              appOrigin = parsedAppUrl.origin;
            }
          } catch {
            // fallback ke default appOrigin
          }
        }
        qrCodeUrl = await generateQrCodeDataUrl(`${appOrigin}/inquiry/${id}`, { scale: 3 });
      } catch (qrErr) {
        console.warn('Could not generate internal inquiry QR code:', qrErr);
      }
    }

    const stream = await renderToStream(
      <PurchasingInquiryPdfDoc
        inquiry={pdfData}
        mode={mode}
        logoDataUrl={logoDataUrl}
        barcode128Url={barcode128Url}
        qrCodeUrl={qrCodeUrl}
      />,
    );

    const filename = buildInquiryPdfFilename(
      inquiry.nomor_inquiry,
      pdfData.supplier?.nama,
      mode,
    );

    return new Response(stream as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${filename}"`,
      },
    });
  } catch (err: unknown) {
    console.error('Export inquiry PDF error:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
