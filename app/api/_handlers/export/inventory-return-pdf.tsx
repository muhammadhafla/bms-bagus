import React from 'react';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { renderToStream, Document, Page, Text, View, StyleSheet } from '@react-pdf/renderer';
import { createAdminClient } from '@/lib/api/auth-guard';
import { createServerSupabaseClient } from '@/lib/supabase-server';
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
    fontSize: 8.5,
  },
  colNo: { width: '4%', textAlign: 'center', fontSize: 7.5 },
  colBarcode: { width: '15%', fontSize: 7, fontFamily: 'Courier' },
  colName: { width: '31%', fontSize: 7.5 },
  colReason: { width: '13%', fontSize: 7 },
  colNota: { width: '12%', fontSize: 7 },
  colQty: { width: '7%', textAlign: 'center', fontSize: 7.5, fontWeight: 'bold' },
  colHarga: { width: '9%', textAlign: 'right', fontSize: 7.5 },
  colSubtotal: { width: '9%', textAlign: 'right', fontSize: 7.5, fontWeight: 'bold' },
  noteBox: {
    backgroundColor: '#fffbeb',
    borderWidth: 0.5,
    borderColor: '#fef3c7',
    borderRadius: 3,
    padding: 5,
    marginBottom: 6,
  },
  noteLabel: { fontSize: 7, fontWeight: 'bold', color: '#92400e', marginBottom: 1 },
  noteText: { fontSize: 7, color: '#78350f' },
  summaryTotal: { fontSize: 9.5, fontWeight: 'bold', color: '#1e40af' },
  signatures: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 6,
    marginBottom: 10,
  },
  signCard: {
    flex: 1,
    borderWidth: 0.5,
    borderColor: '#d1d5db',
    borderRadius: 3,
    padding: 6,
    textAlign: 'center',
    backgroundColor: '#fafafa',
  },
  signHeader: { fontSize: 7.5, fontWeight: 'bold', color: '#374151', marginBottom: 2 },
  signSubtitle: { fontSize: 6.5, color: '#6b7280', marginBottom: 32 },
  signLine: {
    borderBottomWidth: 0.5,
    borderBottomColor: '#9ca3af',
    marginBottom: 3,
    marginHorizontal: 10,
  },
  signName: { fontSize: 7, fontWeight: 'bold', color: '#111827' },
  signStamp: { fontSize: 6, color: '#9ca3af', fontStyle: 'italic' },
  auditFooter: {
    borderTopWidth: 0.5,
    borderTopColor: '#e5e7eb',
    paddingTop: 4,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  auditText: { fontSize: 6.5, color: '#9ca3af' },
});

const REASON_LABEL_MAP: Record<string, string> = {
  rusak: 'Rusak / Cacat',
  expired: 'Kedaluwarsa',
  salah_kirim: 'Salah Kirim',
  konsinyasi: 'Tidak Laku',
  lainnya: 'Lainnya',
};

const METODE_KOMPENSASI_MAP: Record<string, string> = {
  potong_nota: 'Potong Nota Berikutnya',
  refund_kas: 'Refund Tunai / Transfer',
  tukar_barang: 'Tukar Barang',
};

const STATUS_LABEL_MAP: Record<string, string> = {
  BELUM_DIPAKAI: 'SALDO TERSEDIA',
  SEBAGIAN: 'TERPAKAI SEBAGIAN',
  MENUNGGU_REFUND: 'MENUNGGU REFUND',
  MENUNGGU_PENGGANTI: 'MENUNGGU PENGGANTI',
  SELESAI: 'SELESAI',
  DITOLAK: 'DITOLAK SUPPLIER',
};

function parseReturnNote(note?: string) {
  if (!note) {
    return {
      kompensasi: 'Potong Nota Berikutnya',
      itemReasons: {} as Record<string, string>,
      userNote: '',
    };
  }

  let kompensasi = 'Potong Nota Berikutnya';
  const kompMatch = note.match(/\[Penyelesaian:\s*([^\]]+)\]/i);
  if (kompMatch) {
    const rawKomp = kompMatch[1].trim();
    kompensasi = rawKomp === 'Potong Hutang' ? 'Potong Nota Berikutnya' : rawKomp;
  }

  const itemReasons: Record<string, string> = {};
  const reasonMatch = note.match(/\[Alasan:\s*([^\]]+)\]/i);
  if (reasonMatch) {
    reasonMatch[1].split(',').forEach((p) => {
      const m = p.trim().match(/^(.+?)\s*\((.+?)\)$/);
      if (m) itemReasons[m[1].trim().toLowerCase()] = m[2].trim();
    });
  }

  let userNote = '';
  const noteMatch = note.match(/(?:^|\|\s*)Catatan:\s*(.+)$/i);
  if (noteMatch) {
    userNote = noteMatch[1].trim();
  } else if (!kompMatch && !reasonMatch) {
    userNote = note;
  }

  return { kompensasi, itemReasons, userNote };
}

function formatReason(rawReason?: string): string {
  if (!rawReason) return '-';
  return REASON_LABEL_MAP[rawReason.toLowerCase()] || rawReason;
}

interface ReturnPDFProps {
  data: any;
  logoDataUrl?: string;
  barcode128Url?: string;
  qrCodeUrl?: string;
  hidePrices?: boolean;
}

const ReturnPDF = ({
  data,
  logoDataUrl,
  barcode128Url,
  qrCodeUrl,
  hidePrices = false,
}: ReturnPDFProps) => {
  const nomorRetur = `RET-${(data.id || '').slice(0, 8).toUpperCase()}`;
  const totalJenisBarang = (data.items || []).length;
  const totalQty = (data.items || []).reduce((acc: number, it: any) => acc + (Number(it.qty) || 0), 0);
  const returnDate = new Date(data.tanggal).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <PdfDocumentHeader
          logoDataUrl={logoDataUrl}
          companySubtitle="Logistics & Multi-Warehouse Distribution"
          docTitle="SURAT RETUR PEMBELIAN"
          docSubtitle="PENGEMBALIAN BARANG KE SUPPLIER"
          docNumber={`#${nomorRetur}`}
          barcode128Url={barcode128Url}
          barcode128Caption="Scan Barcode Gun"
          qrCodeUrl={qrCodeUrl}
          qrCodeCaption="Scan HP/Kamera"
        />

        <View style={sharedPdfStyles.infoSection}>
          <PdfInfoCard
            title="Gudang Pengirim (Asal)"
            labelWidth={75}
            rows={[
              { label: 'Nama Gudang', value: data.gudang?.nama || 'Gudang Utama' },
              {
                label: 'Penanggung Jawab',
                value: data.gudang?.penanggung_jawab || data.creator?.nama || '-',
              },
              { label: 'Alamat', value: data.gudang?.alamat || '-', bold: false },
              { label: 'No. Kontak', value: data.gudang?.kontak_pj || '-', bold: false },
            ]}
          />
          <PdfInfoCard
            title="Tujuan Pengembalian (Supplier)"
            labelWidth={75}
            rows={[
              { label: 'Nama Supplier', value: data.supplier?.nama || data.supplier_nama || '-' },
              { label: 'No. Kontak / HP', value: data.supplier?.kontak || '-', bold: false },
              { label: 'Alamat', value: data.supplier?.alamat || '-', bold: false },
            ]}
          />
        </View>

        <PdfMetaBar
          items={[
            { label: 'Tgl Retur:', value: returnDate },
            { label: 'Penyelesaian:', value: data.parsedKompensasi || 'Potong Nota Berikutnya' },
            { label: 'Dibuat Oleh:', value: data.creator?.nama || 'Petugas Gudang' },
            { label: 'Status:', value: data.statusLabel || 'SELESAI' },
          ]}
        />

        <View style={sharedPdfStyles.table}>
          <View style={sharedPdfStyles.tableHeader}>
            <Text style={styles.colNo}>No</Text>
            <Text style={styles.colBarcode}>Barcode / SKU</Text>
            <Text style={styles.colName}>Nama Barang</Text>
            <Text style={styles.colReason}>Alasan Retur</Text>
            <Text style={styles.colNota}>Ref Nota Beli</Text>
            <Text style={styles.colQty}>Qty</Text>
            {!hidePrices && <Text style={styles.colHarga}>Harga Satuan</Text>}
            {!hidePrices && <Text style={styles.colSubtotal}>Subtotal</Text>}
          </View>

          {data.items?.map((item: any, i: number) => {
            const hargaSatuan = (Number(item.harga_beli) || 0) - (Number(item.diskon) || 0);
            return (
              <View
                style={[sharedPdfStyles.tableRow, i % 2 === 1 ? sharedPdfStyles.tableRowAlt : {}]}
                key={i}
              >
                <Text style={styles.colNo}>{i + 1}</Text>
                <Text style={styles.colBarcode}>{item.barcode || '-'}</Text>
                <View style={styles.colName}>
                  <Text style={{ fontWeight: 'bold' }}>{item.nama_barang}</Text>
                  {item.unit && (
                    <Text style={{ fontSize: 6.5, color: '#6b7280' }}>Satuan: {item.unit}</Text>
                  )}
                  {item.rejectedQty > 0 && (
                    <Text style={{ fontSize: 6.5, color: '#b91c1c' }}>
                      (Awal: {item.originalQty}, Ditolak: {item.rejectedQty})
                    </Text>
                  )}
                </View>
                <Text style={styles.colReason}>{item.alasanFormatted}</Text>
                <View style={styles.colNota}>
                  <Text style={{ fontSize: 7, fontWeight: 'bold', color: '#374151' }}>
                    {item.nomor_nota ? `#${item.nomor_nota}` : '-'}
                  </Text>
                  {item.tanggal_pembelian && item.tanggal_pembelian !== '-' && (
                    <Text style={{ fontSize: 6, color: '#6b7280' }}>{item.tanggal_pembelian}</Text>
                  )}
                </View>
                <Text style={styles.colQty}>{item.qty}</Text>
                {!hidePrices && (
                  <Text style={styles.colHarga}>Rp {hargaSatuan.toLocaleString('id-ID')}</Text>
                )}
                {!hidePrices && (
                  <Text style={styles.colSubtotal}>
                    Rp {(Number(item.harga_final) || 0).toLocaleString('id-ID')}
                  </Text>
                )}
              </View>
            );
          })}
        </View>

        {data.userNote ? (
          <View style={styles.noteBox}>
            <Text style={styles.noteLabel}>Catatan Pengembalian:</Text>
            <Text style={styles.noteText}>{data.userNote}</Text>
          </View>
        ) : null}

        {data.rejectionNote ? (
          <View style={{ ...styles.noteBox, backgroundColor: '#fef2f2', borderColor: '#fecaca' }}>
            <Text style={{ ...styles.noteLabel, color: '#991b1b' }}>Catatan Penolakan Supplier:</Text>
            <Text style={{ ...styles.noteText, color: '#7f1d1d' }}>{data.rejectionNote}</Text>
          </View>
        ) : null}

        <View style={{ ...sharedPdfStyles.tableSummary, marginBottom: 12 }}>
          <Text style={sharedPdfStyles.tableSummaryText}>
            Total: {totalJenisBarang} jenis produk ({totalQty} pcs)
          </Text>
          {!hidePrices && (
            <Text style={styles.summaryTotal}>
              TOTAL RETUR: Rp {(Number(data.total) || 0).toLocaleString('id-ID')}
            </Text>
          )}
        </View>

        <View style={styles.signatures}>
          <View style={styles.signCard}>
            <Text style={styles.signHeader}>Diserahkan Oleh,</Text>
            <Text style={styles.signSubtitle}>Staff Gudang / Checker</Text>
            <View style={styles.signLine} />
            <Text style={styles.signName}>{data.creator?.nama || 'Petugas Gudang'}</Text>
          </View>

          <View style={styles.signCard}>
            <Text style={styles.signHeader}>Dibawa Oleh,</Text>
            <Text style={styles.signSubtitle}>Driver / Ekspedisi</Text>
            <View style={styles.signLine} />
            <Text style={styles.signName}>( ___________________ )</Text>
          </View>

          <View style={styles.signCard}>
            <Text style={styles.signHeader}>Diterima Oleh,</Text>
            <Text style={styles.signSubtitle}>Pihak Supplier (Cap & TTD)</Text>
            <View style={styles.signLine} />
            <Text style={styles.signName}>{data.supplier?.nama || data.supplier_nama}</Text>
            <Text style={styles.signStamp}>Tanda Tangan & Cap Stempel</Text>
          </View>
        </View>

        <View style={styles.auditFooter}>
          <Text style={styles.auditText}>
            Dokumen sah diterbitkan melalui BMS Inventory Management System.
          </Text>
          <Text style={styles.auditText}>Dicetak: {new Date().toLocaleString('id-ID')} WIB</Text>
        </View>
      </Page>
    </Document>
  );
};

async function fetchReturnRelations(supabase: any, data: any) {
  let gudangData: any = null;
  if (data.gudang_id) {
    const { data: g } = await supabase
      .from('gudang')
      .select('id, kode_gudang, nama, alamat, penanggung_jawab, kontak_pj')
      .eq('id', data.gudang_id)
      .maybeSingle();
    gudangData = g;
  }
  if (!gudangData) {
    const { data: defaultG } = await supabase
      .from('gudang')
      .select('id, kode_gudang, nama, alamat, penanggung_jawab, kontak_pj')
      .eq('is_default', true)
      .maybeSingle();
    gudangData = defaultG;
  }

  let supplierData: any = null;
  if (data.supplier_id) {
    const { data: s } = await supabase
      .from('supplier')
      .select('id, nama, kontak, alamat')
      .eq('id', data.supplier_id)
      .maybeSingle();
    supplierData = s;
  }

  let creatorProfile: any = null;
  if (data.created_by) {
    const { data: p } = await supabase
      .from('profiles')
      .select('id, nama')
      .eq('id', data.created_by)
      .maybeSingle();
    creatorProfile = p;
  }

  const inventoryIds = Array.from(
    new Set((data.items || []).map((it: any) => it.inventory_id).filter(Boolean)),
  );
  const inventoryMap: Record<string, { kode_barcode?: string; unit?: string }> = {};
  if (inventoryIds.length > 0) {
    const { data: invList } = await supabase
      .from('inventory')
      .select('id, kode_barcode, unit')
      .in('id', inventoryIds);
    (invList || []).forEach((inv: any) => {
      inventoryMap[inv.id] = { kode_barcode: inv.kode_barcode, unit: inv.unit };
    });
  }

  const pembelianItemIds = (data.items || [])
    .map((it: any) => it.pembelian_item_id)
    .filter((itemId: unknown): itemId is string => Boolean(itemId));
  const invoiceMap: Record<string, { nomor_nota: string; tanggal: string }> = {};
  if (pembelianItemIds.length > 0) {
    const { data: pItems } = await supabase
      .from('pembelian_items')
      .select('id, pembelian:pembelian(nomor_nota, tanggal)')
      .in('id', pembelianItemIds);
    (pItems || []).forEach((pi: any) => {
      const pemb = Array.isArray(pi.pembelian) ? pi.pembelian[0] : pi.pembelian;
      if (pemb) {
        invoiceMap[pi.id] = { nomor_nota: pemb.nomor_nota || '-', tanggal: pemb.tanggal || '-' };
      }
    });
  }

  return { gudangData, supplierData, creatorProfile, inventoryMap, invoiceMap };
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const parsedId = z.uuid('ID retur tidak valid').safeParse(params.id);
  if (!parsedId.success) {
    return new NextResponse(parsedId.error.issues[0]?.message || 'ID retur tidak valid', {
      status: 400,
    });
  }
  const id = parsedId.data;

  const supabaseAuth = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabaseAuth.auth.getUser();
  if (!user) {
    return new NextResponse('Unauthorized: Silakan login terlebih dahulu.', { status: 401 });
  }

  const supabase = process.env.SUPABASE_SERVICE_ROLE_KEY ? createAdminClient() : supabaseAuth;

  try {
    const { data: requesterProfile } = await supabase
      .from('profiles')
      .select('roles, default_gudang_id')
      .eq('id', user.id)
      .maybeSingle();

    const requesterRoles: string[] = requesterProfile?.roles || [];
    const canViewHpp = requesterRoles.includes('admin') || requesterRoles.includes('finance');
    const allowedRoles = [
      'admin',
      'finance',
      'kepala_cabang',
      'kepala_gudang',
      'staff_gudang',
      'kasir',
    ];
    if (!allowedRoles.some((r) => requesterRoles.includes(r))) {
      return new NextResponse('Forbidden: Anda tidak memiliki izin untuk mengunduh Bukti Retur.', {
        status: 403,
      });
    }

    const { data, error } = await supabase
      .from('pembelian_return')
      .select('*, items:pembelian_return_items(*)')
      .eq('id', id)
      .single();

    if (error || !data) {
      console.error('Error fetching return data:', error);
      return new NextResponse('Data tidak ditemukan', { status: 404 });
    }

    const userGudangId = requesterProfile?.default_gudang_id;
    if (!canViewHpp && (!userGudangId || data.gudang_id !== userGudangId)) {
      return new NextResponse('Forbidden: Bukti retur ini bukan milik cabang penempatan Anda.', {
        status: 403,
      });
    }

    const { gudangData, supplierData, creatorProfile, inventoryMap, invoiceMap } =
      await fetchReturnRelations(supabase, data);

    const { kompensasi: parsedKomp, itemReasons, userNote } = parseReturnNote(
      data.note ?? undefined,
    );
    const kompensasi =
      (data.metode_kompensasi && METODE_KOMPENSASI_MAP[data.metode_kompensasi]) || parsedKomp;
    const statusLabel =
      (data.status_kompensasi && STATUS_LABEL_MAP[data.status_kompensasi]) || 'SELESAI';
    const isFullRejected = data.status_kompensasi === 'DITOLAK';
    const activeItems = (data.items || []).filter((item: any) => {
      if (item.voided_at) return false;
      if (isFullRejected) return true;
      const rejectedQty =
        Number(item.qty_ditolak_restock || 0) + Number(item.qty_ditolak_writeoff || 0);
      return Number(item.qty || 0) - rejectedQty > 0;
    });

    const nomorRetur = `RET-${id.slice(0, 8).toUpperCase()}`;
    const logoDataUrl = loadCompanyLogoDataUrl();
    const { barcode128Url, qrCodeUrl } = await generateDocumentBarcodes(
      nomorRetur,
      `/transactions/history?tab=retur_pembelian&search=${id.slice(0, 8)}`,
    );

    const total = canViewHpp
      ? activeItems.reduce((sum: number, item: any) => sum + (Number(item.harga_final) || 0), 0)
      : 0;

    const returnData = {
      id: data.id,
      tanggal: data.tanggal,
      supplier_nama: data.supplier_nama || '-',
      supplier: supplierData,
      gudang: gudangData,
      creator: creatorProfile,
      parsedKompensasi: kompensasi,
      statusLabel,
      userNote,
      rejectionNote: data.rejection_note || '',
      items: activeItems.map((item: any) => {
        const invInfo = invoiceMap[item.pembelian_item_id];
        const invDetails = inventoryMap[item.inventory_id];
        const rawReason = itemReasons[(item.nama_barang || '').toLowerCase()];
        const originalQty = Number(item.qty || 0);
        const rejectedQty =
          Number(item.qty_ditolak_restock || 0) + Number(item.qty_ditolak_writeoff || 0);
        return {
          barcode: invDetails?.kode_barcode || '-',
          unit: invDetails?.unit || 'pcs',
          nama_barang: item.nama_barang || '-',
          alasanFormatted: formatReason(rawReason),
          nomor_nota: invInfo?.nomor_nota || '-',
          tanggal_pembelian: invInfo?.tanggal || '-',
          qty: Math.max(0, originalQty - rejectedQty),
          originalQty,
          rejectedQty,
          harga_beli: canViewHpp ? Number(item.harga_beli) || 0 : 0,
          diskon: canViewHpp ? Number(item.diskon) || 0 : 0,
          harga_final: canViewHpp ? Number(item.harga_final) || 0 : 0,
        };
      }),
      total,
    };

    const stream = await renderToStream(
      <ReturnPDF
        data={returnData}
        logoDataUrl={logoDataUrl}
        barcode128Url={barcode128Url}
        qrCodeUrl={qrCodeUrl}
        hidePrices={!canViewHpp}
      />,
    );

    return createPdfInlineResponse(stream, `Surat_Retur_${nomorRetur}.pdf`);
  } catch (err: unknown) {
    console.error('PDF generation error:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
