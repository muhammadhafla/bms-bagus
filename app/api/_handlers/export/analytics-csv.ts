import { NextResponse } from 'next/server';
import { z } from 'zod';
import Papa from 'papaparse';
import { createServerSupabaseClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

const DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CHUNK_SIZE = 1000;
const MAX_CHUNKS = 50; // Safety cap: 50.000 baris

const analyticsExportQuerySchema = z.object({
  type: z.enum(['stock', 'sales', 'profit', 'top_items', 'value', 'returns']),
  startDate: z.string().regex(DATE_REGEX, 'Format startDate tidak valid').optional(),
  endDate: z.string().regex(DATE_REGEX, 'Format endDate tidak valid').optional(),
  categoryId: z.string().uuid('Format categoryId tidak valid').optional(),
  gudangId: z.string().uuid('Format gudangId tidak valid').optional(),
  sortBy: z.enum(['qty', 'profit']).optional(),
});

function sanitizeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function formatDateTimeWIB(dateValue: string | null | undefined): string {
  if (!dateValue) return '-';
  const normalized =
    typeof dateValue === 'string' &&
    dateValue.includes('T') &&
    !dateValue.endsWith('Z') &&
    !/[+-]\d{2}:\d{2}$/.test(dateValue)
      ? `${dateValue}Z`
      : typeof dateValue === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(dateValue)
        ? `${dateValue.replace(' ', 'T')}Z`
        : dateValue;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return String(dateValue);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
    .format(date)
    .replace(',', '');
}

function formatDateWIBFilename(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsedQuery = analyticsExportQuerySchema.safeParse({
    type: searchParams.get('type') || undefined,
    startDate: searchParams.get('startDate') || undefined,
    endDate: searchParams.get('endDate') || undefined,
    categoryId: searchParams.get('categoryId') || undefined,
    gudangId: searchParams.get('gudangId') || undefined,
    sortBy: searchParams.get('sortBy') || undefined,
  });

  if (!parsedQuery.success) {
    return new NextResponse(parsedQuery.error.issues[0]?.message || 'Parameter tidak valid', {
      status: 400,
    });
  }

  const { type, startDate, endDate, categoryId, gudangId, sortBy } = parsedQuery.data;

  const supabaseAuth = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabaseAuth.auth.getUser();

  if (!user) {
    return new NextResponse('Unauthorized: Silakan login terlebih dahulu.', { status: 401 });
  }

  const { data: requesterProfile } = await supabaseAuth
    .from('profiles')
    .select('roles')
    .eq('id', user.id)
    .maybeSingle();

  const requesterRoles: string[] = requesterProfile?.roles || [];
  const isAllowed = requesterRoles.includes('admin') || requesterRoles.includes('finance');

  if (!isAllowed) {
    return new NextResponse(
      'Forbidden: Anda tidak memiliki izin untuk mengunduh laporan analitik.',
      { status: 403 },
    );
  }

  const allRows: Record<string, unknown>[] = [];
  let truncated = false;

  for (let page = 1; page <= MAX_CHUNKS; page++) {
    let rpcRes: { data: Record<string, unknown>[] | null; error: { message: string } | null };

    if (type === 'stock') {
      rpcRes = await supabaseAuth.rpc('get_stock_mutations_paginated', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
      });
    } else if (type === 'sales') {
      rpcRes = await supabaseAuth.rpc('get_sales_report', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
        p_gudang_id: gudangId || undefined,
      });
    } else if (type === 'profit') {
      rpcRes = await supabaseAuth.rpc('get_profit_report', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
        p_gudang_id: gudangId || undefined,
      });
    } else if (type === 'top_items') {
      rpcRes = await supabaseAuth.rpc('get_top_selling_items_v2', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_category_id: categoryId || undefined,
        p_gudang_id: gudangId || undefined,
        p_sort_by: sortBy || 'qty',
        p_page: page,
        p_limit: CHUNK_SIZE,
      });
    } else if (type === 'value') {
      rpcRes = await supabaseAuth.rpc('get_inventory_value_paginated', {
        p_gudang_id: gudangId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
      });
    } else {
      rpcRes = await supabaseAuth.rpc('get_returns_export_paginated', {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
      });
    }

    if (rpcRes.error) {
      return new NextResponse(`Gagal mengekspor data: ${rpcRes.error.message}`, { status: 500 });
    }

    const batch = rpcRes.data || [];
    const usesLimitPlusOne = type === 'stock' || type === 'value';
    const hasMore = usesLimitPlusOne
      ? batch.length > CHUNK_SIZE
      : batch.length === CHUNK_SIZE;

    const cleanBatch = usesLimitPlusOne && batch.length > CHUNK_SIZE
      ? batch.slice(0, CHUNK_SIZE)
      : batch;

    allRows.push(...cleanBatch);

    if (!hasMore) {
      break;
    }

    if (page === MAX_CHUNKS) {
      truncated = true;
    }
  }

  let headers: string[] = [];
  let csvRows: (string | number)[][] = [];

  if (type === 'stock') {
    headers = ['Tanggal (WIB)', 'Gudang', 'Barcode', 'Nama Barang', 'Tipe', 'Qty', 'Referensi'];
    csvRows = allRows.map((row) => [
      sanitizeCsvCell(formatDateTimeWIB(row.created_at as string)),
      sanitizeCsvCell(row.gudang_nama || '-'),
      sanitizeCsvCell(row.barcode || ''),
      sanitizeCsvCell(row.nama_barang || ''),
      sanitizeCsvCell(String(row.direction || '').toUpperCase() === 'IN' ? 'IN' : 'OUT'),
      Number(row.qty_mutation || 0),
      sanitizeCsvCell(row.referensi || '-'),
    ]);
  } else if (type === 'sales') {
    headers = ['Tanggal', 'Jumlah Transaksi', 'Total Item', 'Cash', 'QRIS', 'Total Penjualan'];
    csvRows = allRows.map((row) => [
      sanitizeCsvCell(row.report_date),
      Number(row.transaction_count || 0),
      Number(row.total_items || 0),
      Number(row.total_cash || 0),
      Number(row.total_qris || 0),
      Number(row.total_sales || 0),
    ]);
  } else if (type === 'profit') {
    headers = ['Tanggal', 'Total Modal (HPP)', 'Total Penjualan', 'Profit', 'Margin %'];
    csvRows = allRows.map((row) => [
      sanitizeCsvCell(row.report_date),
      Number(row.total_modal || 0),
      Number(row.total_penjualan || 0),
      Number(row.total_profit || 0),
      `${Number(row.margin_percentage || 0).toFixed(2)}%`,
    ]);
  } else if (type === 'top_items') {
    headers = ['Rank', 'Barcode', 'Nama Barang', 'Kategori', 'Qty Terjual', 'Total Penjualan', 'Total Profit'];
    csvRows = allRows.map((row, idx) => [
      idx + 1,
      sanitizeCsvCell(row.barcode || ''),
      sanitizeCsvCell(row.nama_barang || ''),
      sanitizeCsvCell(row.kategori || '-'),
      Number(row.total_qty || 0),
      Number(row.total_sales || 0),
      Number(row.total_profit || 0),
    ]);
  } else if (type === 'value') {
    headers = ['Barcode', 'Nama Barang', 'Kategori', 'Stok', 'Harga Beli', 'Harga Jual', 'Nilai Total'];
    csvRows = allRows.map((row) => [
      sanitizeCsvCell(row.barcode || ''),
      sanitizeCsvCell(row.nama_barang || ''),
      sanitizeCsvCell(row.kategori || '-'),
      Number(row.stok || 0),
      Number(row.harga_beli || 0),
      Number(row.harga_jual || 0),
      Number(row.total_value || 0),
    ]);
  } else {
    headers = ['Tanggal', 'Gudang', 'Nama Barang', 'Qty', 'Harga Satuan', 'Nilai Retur', 'Alasan'];
    csvRows = allRows.map((row) => [
      sanitizeCsvCell(row.tanggal),
      sanitizeCsvCell(row.gudang_nama || '-'),
      sanitizeCsvCell(row.nama_barang || ''),
      Number(row.qty || 0),
      Number(row.harga_final || 0),
      Number(row.total_value || 0),
      sanitizeCsvCell(row.reason || 'Tanpa Alasan'),
    ]);
  }

  const csvBody = Papa.unparse(
    {
      fields: headers,
      data: csvRows,
    },
    { quotes: true },
  );

  const bom = '\uFEFF';
  const filename = `report_${type}_${formatDateWIBFilename()}.csv`;

  return new NextResponse(bom + csvBody, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Truncated': truncated ? 'true' : 'false',
    },
  });
}
