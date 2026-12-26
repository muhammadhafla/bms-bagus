import React from 'react';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { renderToStream, Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import {
  buildInquiryPdfFilename,
  INQUIRY_ITEM_STATUS_META,
  INQUIRY_STATUS_META,
} from '@/lib/utils/inquiry';
import type { InquiryItemStatus, InquiryStatus } from '@/types/inquiry';
import {
  createPdfInlineResponse,
  generateDocumentBarcodes,
  loadCompanyLogoDataUrl,
  PdfDocumentHeader,
  PdfInfoCard,
  PdfMetaBar,
  sharedPdfStyles,
} from './_pdf-shared';

export const dynamic = 'force-dynamic';

const styles = StyleSheet.create({
  page: {
    ...sharedPdfStyles.page,
    paddingBottom: 38,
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
  colNo: { width: '5%', textAlign: 'center' },
  colNoSupplier: { width: '6%', textAlign: 'center' },
  colBarcode: { width: '24%', paddingRight: 8 },
  colNameSupplier: { width: '48%', paddingRight: 8 },
  colQtySupplier: { width: '12%', textAlign: 'center' },
  colUnitSupplier: { width: '10%', textAlign: 'center' },
  colNameInternal: { width: '31%', paddingRight: 6 },
  colQty: { width: '7%', textAlign: 'center' },
  colUnit: { width: '6%', textAlign: 'center' },
  colPriceInternal: { width: '14%', paddingHorizontal: 3, textAlign: 'right' },
  colAvailInternal: { width: '9%', textAlign: 'center' },
  colStatus: { width: '14%', textAlign: 'center' },
  barcodeText: { fontFamily: 'Courier', fontSize: 7, color: '#374151' },
  nameText: { fontWeight: 'bold', fontSize: 8, color: '#111827' },
  itemNoteText: { fontSize: 7, color: '#6b7280', fontStyle: 'italic', marginTop: 1.5 },
  qtyText: { fontWeight: 'bold', fontSize: 8, color: '#111827' },
  tableSummaryHighlight: { fontSize: 8.2, fontWeight: 'bold', color: '#1e40af' },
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
  notesText: { fontSize: 7.8, color: '#334155' },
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
  closingBold: { fontWeight: 'bold', color: '#1e3a8a' },
  senderSignWrap: {
    marginTop: 22,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingRight: 8,
  },
  senderSignCol: { width: 175, alignItems: 'center' },
  auditBadgeInternal: {
    fontSize: 6.8,
    fontWeight: 'bold',
    color: '#92400e',
    backgroundColor: '#fef3c7',
    paddingVertical: 1.5,
    paddingHorizontal: 5,
    borderRadius: 3,
  },
  signatureRole: { fontSize: 8, color: '#475569' },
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
  signatureSub: { fontSize: 7, color: '#64748b', marginTop: 1.5, textAlign: 'center' },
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

  const picValue = inquiry.gudang?.penanggung_jawab
    ? inquiry.gudang.kontak_pj
      ? `${inquiry.gudang.penanggung_jawab} (${inquiry.gudang.kontak_pj})`
      : inquiry.gudang.penanggung_jawab
    : inquiry.gudang?.kontak_pj || '-';

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <PdfDocumentHeader
          logoDataUrl={logoDataUrl}
          companySubtitle="Pengadaan & Pembelian Stok"
          docTitle={isInternal ? 'REKAP INQUIRY' : 'SURAT INQUIRY'}
          docSubtitle={isInternal ? 'ARSIP INTERNAL PEMBELIAN' : 'PERMINTAAN HARGA SUPPLIER'}
          docNumber={inquiry.nomor_inquiry}
          barcode128Url={barcode128Url}
          barcode128Caption="No. Dokumen"
          qrCodeUrl={isInternal ? qrCodeUrl : undefined}
          qrCodeCaption="Buka Detail"
          badge={isInternal ? <Text style={styles.modeBadge}>DOKUMEN INTERNAL</Text> : undefined}
          brandStyle={{ width: '28%', alignItems: 'flex-start' }}
          logoStyle={{ width: 30, height: 36 }}
          titleWrapperStyle={{ width: '34%', paddingHorizontal: 4 }}
          barcodesStyle={{ width: '38%', justifyContent: 'flex-end' }}
        />

        <View style={sharedPdfStyles.infoSection}>
          <PdfInfoCard
            title="Kepada Supplier"
            labelWidth={62}
            rows={[
              { label: 'Nama', value: inquiry.supplier?.nama || 'Belum Ditentukan' },
              { label: 'Kontak', value: inquiry.supplier?.kontak || '-', bold: false },
              { label: 'Alamat', value: inquiry.supplier?.alamat || '-', bold: false },
            ]}
          />
          <PdfInfoCard
            title="Tujuan Kirim / Cabang"
            labelWidth={62}
            rows={[
              {
                label: 'Gudang',
                value: inquiry.gudang
                  ? `${inquiry.gudang.nama} (${inquiry.gudang.kode_gudang})`
                  : 'Menyusul',
              },
              { label: 'PIC / Kontak', value: picValue, bold: false },
              { label: 'Alamat', value: inquiry.gudang?.alamat || '-', bold: false },
            ]}
          />
        </View>

        <PdfMetaBar
          items={[
            { label: 'Tanggal:', value: formatDateShortId(inquiry.tanggal) },
            { label: 'Total Item:', value: `${rows.length} jenis barang` },
            { label: 'Status:', value: statusText },
          ]}
        />

        <View style={sharedPdfStyles.table}>
          <View style={sharedPdfStyles.tableHeader} fixed>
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
              style={[sharedPdfStyles.tableRow, idx % 2 === 1 ? sharedPdfStyles.tableRowAlt : {}]}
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

        <View style={sharedPdfStyles.tableSummary} wrap={false}>
          <Text style={sharedPdfStyles.tableSummaryText}>
            Total Item: {rows.length} jenis barang
          </Text>
          <Text style={styles.tableSummaryHighlight}>Total Qty Diminta: {totalQtyLabel}</Text>
        </View>

        {inquiry.catatan ? (
          <View style={styles.notesBox} wrap={false}>
            <Text style={styles.notesLabel}>Catatan Tambahan</Text>
            <Text style={styles.notesText}>{inquiry.catatan}</Text>
          </View>
        ) : null}

        {isInternal ? (
          <View style={sharedPdfStyles.auditSection} wrap={false}>
            <View style={sharedPdfStyles.auditHeader}>
              <Text style={sharedPdfStyles.auditTitle}>RINGKASAN ARSIP INTERNAL</Text>
              <Text style={styles.auditBadgeInternal}>RAHASIA INTERNAL</Text>
            </View>
            <View style={sharedPdfStyles.auditGrid}>
              <View style={sharedPdfStyles.auditCol}>
                <Text style={sharedPdfStyles.auditLabel}>No. Inquiry</Text>
                <Text style={sharedPdfStyles.auditName}>{inquiry.nomor_inquiry}</Text>
              </View>
              <View style={sharedPdfStyles.auditCol}>
                <Text style={sharedPdfStyles.auditLabel}>Status Dokumen</Text>
                <Text style={sharedPdfStyles.auditName}>
                  {INQUIRY_STATUS_META[inquiry.status]?.label || inquiry.status}
                </Text>
              </View>
              <View style={sharedPdfStyles.auditCol}>
                <Text style={sharedPdfStyles.auditLabel}>Tujuan Cabang</Text>
                <Text style={sharedPdfStyles.auditName}>
                  {inquiry.gudang
                    ? `${inquiry.gudang.nama} (${inquiry.gudang.kode_gudang})`
                    : 'Menyusul'}
                </Text>
              </View>
            </View>
            <Text style={{ ...sharedPdfStyles.disclaimer, marginTop: 8 }}>
              * Dokumen internal — memuat harga referensi pembelian. Jangan dikirim langsung ke
              supplier.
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

    if (
      !isAdminOrFinance &&
      (!profile?.default_gudang_id || inquiry.gudang_id !== profile.default_gudang_id)
    ) {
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

    const logoDataUrl = loadCompanyLogoDataUrl(true);
    const { barcode128Url, qrCodeUrl } = await generateDocumentBarcodes(
      inquiry.nomor_inquiry,
      mode === 'internal' ? `/inquiry/${id}` : undefined,
    );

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

    return createPdfInlineResponse(stream, filename);
  } catch (err: unknown) {
    console.error('Export inquiry PDF error:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
