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
  colNo: { width: '5%', textAlign: 'center' },
  colBarcode: { width: '18%' },
  colName: { width: '37%' },
  colQty: { width: '12%', textAlign: 'center' },
  colUnit: { width: '8%', textAlign: 'center' },
  colCheck: { width: '10%', textAlign: 'center' },
  colNote: { width: '10%' },
  checkBox: {
    width: 10,
    height: 10,
    borderWidth: 1,
    borderColor: '#9ca3af',
    borderRadius: 2,
    alignSelf: 'center',
  },
  auditBadge: {
    fontSize: 7.5,
    fontWeight: 'bold',
    color: '#047857',
    backgroundColor: '#d1fae5',
    paddingVertical: 1.5,
    paddingHorizontal: 5,
    borderRadius: 3,
  },
  auditTime: {
    fontSize: 7,
    color: '#475569',
    marginTop: 1,
  },
});

interface SuratJalanPDFProps {
  data: any;
  logoDataUrl?: string;
  barcode128Url?: string;
  qrCodeUrl?: string;
}

const SuratJalanPDF = ({ data, logoDataUrl, barcode128Url, qrCodeUrl }: SuratJalanPDFProps) => {
  const totalQtyKirim = (data.items || []).reduce(
    (acc: number, item: any) => acc + (item.qty_kirim || 0),
    0,
  );
  const totalJenisBarang = (data.items || []).length;
  const departDate = data.tanggal_kirim
    ? new Date(data.tanggal_kirim).toLocaleDateString('id-ID', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : new Date(data.created_at).toLocaleDateString('id-ID');

  return (
    <Document>
      <Page size="A4" style={sharedPdfStyles.page}>
        <PdfDocumentHeader
          logoDataUrl={logoDataUrl}
          companySubtitle="Logistics & Multi-Warehouse Distribution"
          docTitle="SURAT JALAN"
          docSubtitle="TRANSFER STOK ANTAR CABANG"
          docNumber={data.nomor_transfer || data.id}
          barcode128Url={barcode128Url}
          barcode128Caption="Scan Barcode Gun (Fisik)"
          qrCodeUrl={qrCodeUrl}
          qrCodeCaption="Scan HP/Kamera"
        />

        <View style={sharedPdfStyles.infoSection}>
          <PdfInfoCard
            title="Gudang Pengirim (Asal)"
            rows={[
              { label: 'Nama Gudang', value: data.gudang_asal?.nama || '-' },
              { label: 'Penanggung Jawab', value: data.gudang_asal?.penanggung_jawab || '-' },
              { label: 'Alamat', value: data.gudang_asal?.alamat || '-', bold: false },
            ]}
          />
          <PdfInfoCard
            title="Gudang Penerima (Tujuan)"
            rows={[
              { label: 'Nama Gudang', value: data.gudang_tujuan?.nama || '-' },
              { label: 'Penanggung Jawab', value: data.gudang_tujuan?.penanggung_jawab || '-' },
              { label: 'Alamat', value: data.gudang_tujuan?.alamat || '-', bold: false },
            ]}
          />
        </View>

        <PdfMetaBar
          items={[
            { label: 'Tgl Berangkat:', value: departDate },
            { label: 'Kurir / Sopir:', value: data.kurir_pengirim || 'Internal Ekspedisi' },
            { label: 'Status Dokumen:', value: data.status || 'IN_TRANSIT' },
          ]}
        />

        <View style={sharedPdfStyles.table}>
          <View style={sharedPdfStyles.tableHeader}>
            <Text style={styles.colNo}>No</Text>
            <Text style={styles.colBarcode}>Kode / Barcode</Text>
            <Text style={styles.colName}>Nama Barang</Text>
            <Text style={styles.colQty}>Qty Kirim</Text>
            <Text style={styles.colUnit}>Satuan</Text>
            <Text style={styles.colCheck}>Cek Fisik</Text>
            <Text style={styles.colNote}>Catatan</Text>
          </View>

          {data.items?.map((item: any, i: number) => (
            <View
              style={[sharedPdfStyles.tableRow, i % 2 === 1 ? sharedPdfStyles.tableRowAlt : {}]}
              key={i}
            >
              <Text style={styles.colNo}>{i + 1}</Text>
              <Text style={{ ...styles.colBarcode, fontSize: 7.5, fontFamily: 'Courier' }}>
                {item.inventory?.kode_barcode || '-'}
              </Text>
              <Text style={{ ...styles.colName, fontWeight: 'bold' }}>
                {item.inventory?.nama_barang || item.inventory_id}
              </Text>
              <Text style={{ ...styles.colQty, fontWeight: 'bold' }}>{item.qty_kirim}</Text>
              <Text style={styles.colUnit}>{item.inventory?.unit || 'pcs'}</Text>
              <View style={styles.colCheck}>
                <View style={styles.checkBox} />
              </View>
              <Text style={{ ...styles.colNote, fontSize: 7.5, color: '#6b7280' }}>
                {item.catatan || '-'}
              </Text>
            </View>
          ))}
        </View>

        <View style={sharedPdfStyles.tableSummary}>
          <Text style={sharedPdfStyles.tableSummaryText}>
            Total Muatan: {totalJenisBarang} jenis barang
          </Text>
          <Text style={{ ...sharedPdfStyles.tableSummaryText, color: '#1e40af' }}>
            Total Jumlah Kirim: {totalQtyKirim} pcs
          </Text>
        </View>

        <View style={sharedPdfStyles.auditSection}>
          <View style={sharedPdfStyles.auditHeader}>
            <Text style={sharedPdfStyles.auditTitle}>
              VERIFIKASI LOGISTIK DIGITAL (PAPERLESS SYSTEM)
            </Text>
            <Text style={styles.auditBadge}>
              {data.status === 'RECEIVED' ? 'VERIFIKASI LENGKAP' : 'DALAM DISTRIBUSI'}
            </Text>
          </View>

          <View style={{ ...sharedPdfStyles.auditGrid, marginBottom: 6 }}>
            <View style={{ ...sharedPdfStyles.auditCol, paddingRight: 6 }}>
              <Text style={sharedPdfStyles.auditLabel}>1. Petugas Pengirim (Asal)</Text>
              <Text style={sharedPdfStyles.auditName}>
                {data.created_by_profile?.nama || 'Petugas Gudang Asal'}
              </Text>
              <Text style={styles.auditTime}>
                {data.tanggal_kirim
                  ? new Date(data.tanggal_kirim).toLocaleString('id-ID')
                  : new Date(data.created_at).toLocaleString('id-ID')}
              </Text>
            </View>

            <View style={{ ...sharedPdfStyles.auditCol, paddingRight: 6 }}>
              <Text style={sharedPdfStyles.auditLabel}>2. Kurir / Sopir Pengantar</Text>
              <Text style={sharedPdfStyles.auditName}>
                {data.kurir_pengirim || 'Driver Logistik Internal'}
              </Text>
              <Text style={styles.auditTime}>Armada Distribusi Resmi</Text>
            </View>

            <View style={sharedPdfStyles.auditCol}>
              <Text style={sharedPdfStyles.auditLabel}>3. Petugas Penerima (Tujuan)</Text>
              <Text style={sharedPdfStyles.auditName}>
                {data.received_by_profile?.nama ||
                  (data.status === 'RECEIVED' ? 'Staf Penerima' : 'Menunggu Pengecekan Fisik')}
              </Text>
              <Text style={styles.auditTime}>
                {data.tanggal_terima
                  ? new Date(data.tanggal_terima).toLocaleString('id-ID')
                  : 'Scan Barcode saat tiba di gudang'}
              </Text>
            </View>
          </View>

          <Text style={sharedPdfStyles.disclaimer}>
            * Dokumen ini diterbitkan dan diverifikasi secara elektronik melalui BMS Paperless
            Logistics. Penerimaan fisik diverifikasi langsung via pemindaian barcode tanpa
            memerlukan tanda tangan basah.
          </Text>
        </View>
      </Page>
    </Document>
  );
};

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const params = await context.params;
  const parsedId = z.uuid('ID dokumen tidak valid').safeParse(params.id);
  if (!parsedId.success) {
    return new NextResponse(parsedId.error.issues[0]?.message || 'ID dokumen tidak valid', {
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
    const isAdmin = requesterRoles.includes('admin');
    const isWarehouseStaff =
      isAdmin ||
      ['kepala_cabang', 'kepala_gudang', 'staff_gudang'].some((r) => requesterRoles.includes(r));

    if (!isWarehouseStaff) {
      return new NextResponse('Forbidden: Anda tidak memiliki izin untuk mengunduh Surat Jalan.', {
        status: 403,
      });
    }

    const { data, error } = await supabase
      .from('transfer_stok')
      .select(
        `
        *,
        gudang_asal:gudang_asal_id ( id, kode_gudang, nama, tipe, alamat, penanggung_jawab ),
        gudang_tujuan:gudang_tujuan_id ( id, kode_gudang, nama, tipe, alamat, penanggung_jawab ),
        created_by_profile:created_by ( id, nama ),
        received_by_profile:received_by ( id, nama ),
        items:transfer_stok_items (
          id,
          inventory_id,
          qty_kirim,
          qty_terima,
          catatan,
          inventory:inventory_id (
            id,
            nama_barang,
            kode_barcode,
            unit
          )
        )
      `,
      )
      .eq('id', id)
      .single();

    if (error || !data) {
      console.error('Error fetching data for PDF:', error);
      return new NextResponse('Data tidak ditemukan', { status: 404 });
    }

    const userGudangId = requesterProfile?.default_gudang_id;
    if (
      !isAdmin &&
      (!userGudangId ||
        (data.gudang_asal_id !== userGudangId && data.gudang_tujuan_id !== userGudangId))
    ) {
      return new NextResponse('Forbidden: Surat Jalan ini bukan milik cabang penempatan Anda.', {
        status: 403,
      });
    }

    const nomorTransfer = data.nomor_transfer || data.id;
    const logoDataUrl = loadCompanyLogoDataUrl();
    const { barcode128Url, qrCodeUrl } = await generateDocumentBarcodes(
      nomorTransfer,
      `/warehouse/transfers?detailId=${data.id}`,
    );

    const stream = await renderToStream(
      <SuratJalanPDF
        data={data}
        logoDataUrl={logoDataUrl}
        barcode128Url={barcode128Url}
        qrCodeUrl={qrCodeUrl}
      />,
    );

    return createPdfInlineResponse(stream, `Surat_Jalan_${nomorTransfer}.pdf`);
  } catch (err: unknown) {
    console.error('PDF generation error:', err);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
