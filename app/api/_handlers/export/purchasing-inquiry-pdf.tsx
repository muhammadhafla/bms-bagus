/* eslint-disable jsx-a11y/alt-text */
import React from 'react';
import path from 'path';
import fs from 'fs';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { renderToStream, Document, Page, Text, View, Image, StyleSheet } from '@react-pdf/renderer';
import { createServerSupabaseClient } from '@/lib/supabase-server';
import { INQUIRY_ITEM_STATUS_META, INQUIRY_STATUS_META } from '@/lib/utils/inquiry';
import type { InquiryItemStatus, InquiryStatus } from '@/types/inquiry';

export const dynamic = 'force-dynamic';

const styles = StyleSheet.create({
  page: {
    flexDirection: 'column',
    paddingTop: 28,
    paddingBottom: 32,
    paddingHorizontal: 30,
    fontFamily: 'Helvetica',
    fontSize: 9,
    color: '#1f2937',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1.5,
    borderBottomColor: '#2563eb',
    paddingBottom: 10,
    marginBottom: 14,
  },
  brandCol: {
    maxWidth: 230,
  },
  logo: {
    height: 36,
    width: 110,
    objectFit: 'contain',
    marginBottom: 4,
  },
  brandTitle: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#111827',
  },
  brandSub: {
    fontSize: 8,
    color: '#6b7280',
    marginTop: 2,
  },
  titleCol: {
    alignItems: 'flex-end',
  },
  docTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#1d4ed8',
    letterSpacing: 0.4,
  },
  docNumber: {
    fontSize: 10,
    fontWeight: 'bold',
    marginTop: 3,
    color: '#111827',
  },
  modeBadge: {
    marginTop: 4,
    fontSize: 7.5,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 3,
    backgroundColor: '#fef3c7',
    color: '#92400e',
  },
  metaGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 12,
  },
  metaBox: {
    flex: 1,
    padding: 8,
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 4,
  },
  metaLabel: {
    fontSize: 7,
    fontWeight: 'bold',
    color: '#6b7280',
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  metaValue: {
    fontSize: 9,
    color: '#111827',
    marginBottom: 2,
  },
  metaMuted: {
    fontSize: 8,
    color: '#4b5563',
  },
  table: {
    width: '100%',
    borderWidth: 1,
    borderColor: '#d1d5db',
    borderRadius: 3,
    overflow: 'hidden',
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#1e3a8a',
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 8,
    paddingVertical: 6,
    paddingHorizontal: 5,
  },
  tableRow: {
    flexDirection: 'row',
    borderTopWidth: 0.7,
    borderTopColor: '#e5e7eb',
    paddingVertical: 6,
    paddingHorizontal: 5,
    fontSize: 8.5,
  },
  tableRowAlt: {
    backgroundColor: '#f8fafc',
  },
  colNo: { width: 22, textAlign: 'center' },
  colBarcode: { width: 72, paddingRight: 4, fontSize: 7.5, color: '#4b5563' },
  colName: { flex: 1, paddingRight: 6 },
  colQty: { width: 48, textAlign: 'right', paddingRight: 4 },
  colUnit: { width: 42, textAlign: 'center' },
  colPrice: { width: 68, textAlign: 'right', paddingRight: 4 },
  colAvail: { width: 48, textAlign: 'right', paddingRight: 4 },
  colStatus: { width: 52, textAlign: 'center' },
  colNote: { width: 82, paddingLeft: 4, fontSize: 7.5, color: '#4b5563' },
  notesBox: {
    marginTop: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: '#e5e7eb',
    borderRadius: 4,
    backgroundColor: '#f9fafb',
  },
  signatureRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 28,
    paddingHorizontal: 16,
  },
  signatureCol: {
    width: 150,
    alignItems: 'center',
  },
  signatureLine: {
    marginTop: 42,
    borderTopWidth: 0.8,
    borderTopColor: '#374151',
    width: '100%',
    paddingTop: 4,
    textAlign: 'center',
    fontSize: 8,
    color: '#374151',
  },
  footer: {
    position: 'absolute',
    bottom: 14,
    left: 30,
    right: 30,
    flexDirection: 'row',
    justifyContent: 'space-between',
    fontSize: 7,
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
  gudang: { nama: string; kode_gudang: string } | null;
  items: InquiryPdfItem[];
}

const formatRp = (val: number | null | undefined) => {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '-';
  return `Rp ${Number(val).toLocaleString('id-ID')}`;
};

const formatDateId = (dateStr: string) => {
  try {
    const parsed = new Date(`${dateStr.slice(0, 10)}T00:00:00+07:00`);
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone: 'Asia/Jakarta',
    }).format(parsed);
  } catch {
    return dateStr;
  }
};

function getLogoPathIfExists(): string | null {
  try {
    const candidates = [
      path.join(process.cwd(), 'public', 'images', 'logo.png'),
      path.join(process.cwd(), 'public', 'icon-192x192.png'),
    ];
    return candidates.find((p) => fs.existsSync(p)) ?? null;
  } catch {
    return null;
  }
}

const PurchasingInquiryPdfDoc = ({
  inquiry,
  mode,
  logoPath,
}: {
  inquiry: InquiryPdfData;
  mode: 'supplier' | 'internal';
  logoPath: string | null;
}) => {
  const isInternal = mode === 'internal';
  const rows = isInternal
    ? inquiry.items
    : inquiry.items.filter((item) => item.item_status !== 'skipped');
  const printedAt = new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View style={styles.brandCol}>
            {logoPath ? <Image src={logoPath} style={styles.logo} /> : null}
            <Text style={styles.brandTitle}>BMS Inventory</Text>
            <Text style={styles.brandSub}>
              {inquiry.gudang
                ? `Cabang Tujuan: ${inquiry.gudang.nama} (${inquiry.gudang.kode_gudang})`
                : 'Pengadaan & Pembelian Stok'}
            </Text>
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.docTitle}>
              {isInternal ? 'REKAP INQUIRY (INTERNAL)' : 'PERMINTAAN HARGA (INQUIRY)'}
            </Text>
            <Text style={styles.docNumber}>{inquiry.nomor_inquiry}</Text>
            {isInternal ? (
              <Text style={styles.modeBadge}>
                ARSIP INTERNAL • {INQUIRY_STATUS_META[inquiry.status]?.label || inquiry.status}
              </Text>
            ) : null}
          </View>
        </View>

        <View style={styles.metaGrid}>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>Kepada Supplier</Text>
            <Text style={styles.metaValue}>{inquiry.supplier?.nama || 'Belum Ditentukan'}</Text>
            {inquiry.supplier?.kontak ? (
              <Text style={styles.metaMuted}>Kontak: {inquiry.supplier.kontak}</Text>
            ) : null}
            {inquiry.supplier?.alamat ? (
              <Text style={styles.metaMuted}>{inquiry.supplier.alamat}</Text>
            ) : null}
          </View>
          <View style={styles.metaBox}>
            <Text style={styles.metaLabel}>Detail Permintaan</Text>
            <Text style={styles.metaValue}>Tanggal: {formatDateId(inquiry.tanggal)}</Text>
            <Text style={styles.metaMuted}>Jumlah Item: {rows.length} baris</Text>
            <Text style={styles.metaMuted}>
              Tujuan Kirim: {inquiry.gudang?.nama || 'Menyusul'}
            </Text>
          </View>
        </View>

        <View style={styles.table}>
          <View style={styles.tableHeader}>
            <Text style={styles.colNo}>No</Text>
            {!isInternal ? <Text style={styles.colBarcode}>Barcode</Text> : null}
            <Text style={styles.colName}>Nama Barang</Text>
            <Text style={styles.colQty}>Qty Minta</Text>
            <Text style={styles.colUnit}>Satuan</Text>
            {isInternal ? <Text style={styles.colPrice}>Ref. Internal</Text> : null}
            <Text style={styles.colPrice}>Harga Tawar</Text>
            <Text style={styles.colAvail}>Qty Ada</Text>
            {isInternal ? <Text style={styles.colStatus}>Status</Text> : <Text style={styles.colNote}>Catatan</Text>}
          </View>

          {rows.map((item, idx) => (
            <View
              key={item.id}
              style={[styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}]}
              wrap={false}
            >
              <Text style={styles.colNo}>{idx + 1}</Text>
              {!isInternal ? <Text style={styles.colBarcode}>{item.kode_barcode || '-'}</Text> : null}
              <Text style={styles.colName}>{item.nama_barang}</Text>
              <Text style={styles.colQty}>{Number(item.qty_minta)}</Text>
              <Text style={styles.colUnit}>{item.unit || 'pcs'}</Text>
              {isInternal ? <Text style={styles.colPrice}>{formatRp(item.harga_referensi)}</Text> : null}
              <Text style={styles.colPrice}>
                {isInternal
                  ? formatRp(item.harga_penawaran)
                  : item.harga_penawaran !== null
                    ? formatRp(item.harga_penawaran)
                    : '................'}
              </Text>
              <Text style={styles.colAvail}>
                {item.qty_tersedia !== null ? Number(item.qty_tersedia) : isInternal ? '-' : '........'}
              </Text>
              {isInternal ? (
                <Text style={styles.colStatus}>
                  {INQUIRY_ITEM_STATUS_META[item.item_status]?.label || item.item_status}
                </Text>
              ) : (
                <Text style={styles.colNote}>{item.catatan_item || ''}</Text>
              )}
            </View>
          ))}
        </View>

        {inquiry.catatan ? (
          <View style={styles.notesBox}>
            <Text style={styles.metaLabel}>Catatan</Text>
            <Text style={styles.metaMuted}>{inquiry.catatan}</Text>
          </View>
        ) : null}

        <View style={styles.signatureRow} wrap={false}>
          <View style={styles.signatureCol}>
            <Text style={styles.metaMuted}>Hormat kami,</Text>
            <Text style={styles.signatureLine}>Bagian Pembelian / Gudang</Text>
          </View>
          <View style={styles.signatureCol}>
            <Text style={styles.metaMuted}>Konfirmasi Supplier,</Text>
            <Text style={styles.signatureLine}>{inquiry.supplier?.nama || 'Nama & Stempel'}</Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text>
            {isInternal
              ? 'Dokumen internal — memuat harga referensi pembelian.'
              : 'Mohon konfirmasi harga satuan & ketersediaan stok. Terima kasih.'}
          </Text>
          <Text>Dicetak: {printedAt} WIB</Text>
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
          gudang:gudang_id(nama, kode_gudang),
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

    const logoPath = getLogoPathIfExists();
    const stream = await renderToStream(
      <PurchasingInquiryPdfDoc inquiry={pdfData} mode={mode} logoPath={logoPath} />,
    );

    const safeNo = inquiry.nomor_inquiry.replace(/[/\\:*?"<>|]/g, '-');
    const suffix = mode === 'internal' ? '_Internal' : '';

    return new Response(stream as unknown as BodyInit, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="Inquiry_${safeNo}${suffix}.pdf"`,
      },
    });
  } catch (err: unknown) {
    console.error('Export inquiry PDF error:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
