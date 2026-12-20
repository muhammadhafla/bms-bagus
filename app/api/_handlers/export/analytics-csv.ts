import { NextResponse } from 'next/server';
import { z } from 'zod';
import Papa from 'papaparse';
import { createServerSupabaseClient } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

const DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const CHUNK_SIZE = 1000;
const MAX_CHUNKS = 50; // Safety cap: 50.000 baris

const analyticsExportQuerySchema = z.object({
  type: z.enum([
    'stock',
    'sales',
    'profit',
    'top_items',
    'value',
    'returns',
    'branches',
    'members',
    'promos',
    'suppliers',
  ]),
  startDate: z.string().regex(DATE_REGEX, 'Format startDate tidak valid').optional(),
  endDate: z.string().regex(DATE_REGEX, 'Format endDate tidak valid').optional(),
  categoryId: z.string().uuid('Format categoryId tidak valid').optional(),
  gudangId: z.string().uuid('Format gudangId tidak valid').optional(),
  sortBy: z
    .enum(['qty', 'profit', 'sales', 'value_desc', 'stok_desc', 'margin_desc', 'name_asc'])
    .optional(),
  search: z.string().max(120).optional(),
  tipe: z.enum(['IN', 'OUT', 'ADJUSTMENT']).optional(),
  stockFilter: z.enum(['all', 'low', 'out']).optional(),
  itemType: z.enum(['all', 'regular', 'complimentary']).optional(),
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
    search: searchParams.get('search') || undefined,
    tipe: searchParams.get('tipe') || undefined,
    stockFilter: searchParams.get('stockFilter') || undefined,
    itemType: searchParams.get('itemType') || undefined,
  });

  if (!parsedQuery.success) {
    return new NextResponse(parsedQuery.error.issues[0]?.message || 'Parameter tidak valid', {
      status: 400,
    });
  }

  const {
    type,
    startDate,
    endDate,
    categoryId,
    gudangId,
    sortBy,
    search,
    tipe,
    stockFilter,
    itemType,
  } = parsedQuery.data;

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

  let headers: string[] = [];
  let csvRows: (string | number)[][] = [];
  let truncated = false;

  if (type === 'branches' || type === 'members' || type === 'promos' || type === 'suppliers') {
    if (type === 'branches') {
      const res = await supabaseAuth.rpc('get_analytics_branches_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
      });
      if (res.error) {
        return new NextResponse(`Gagal mengekspor data: ${res.error.message}`, { status: 500 });
      }
      const payload = (res.data || {}) as any;
      const branches = (payload.branches || []) as Record<string, unknown>[];
      headers = [
        'Kode Gudang',
        'Nama Cabang',
        'Tipe',
        'Transaksi',
        'ATV',
        'Omzet Kotor',
        'Retur',
        'Omzet Bersih',
        'Laba Kotor',
        'Margin %',
        'Biaya Operasional',
        'Est. Laba Operasional',
        'Return Rate %',
        'Nilai Stok',
      ];
      csvRows = branches.map((b) => [
        sanitizeCsvCell(b.kode_gudang),
        sanitizeCsvCell(b.nama_gudang),
        sanitizeCsvCell(b.tipe_gudang),
        Number(b.transaction_count || 0),
        Number(b.atv || 0),
        Number(b.gross_sales || 0),
        Number(b.return_value || 0),
        Number(b.net_sales || 0),
        Number(b.gross_profit || 0),
        `${Number(b.margin_pct || 0).toFixed(2)}%`,
        Number(b.operational_expense || 0),
        Number(b.net_operating_profit || 0),
        `${Number(b.return_rate_pct || 0).toFixed(2)}%`,
        Number(b.inventory_value || 0),
      ]);
      if (Number(payload.central_operational_expense || 0) > 0) {
        csvRows.push([
          'PUSAT',
          'Biaya Pusat / Non-Cabang',
          '-',
          0,
          0,
          0,
          0,
          0,
          0,
          '0.00%',
          Number(payload.central_operational_expense || 0),
          -Number(payload.central_operational_expense || 0),
          '0.00%',
          0,
        ]);
      }
    } else if (type === 'members') {
      const res = await supabaseAuth.rpc('get_analytics_members_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      if (res.error) {
        return new NextResponse(`Gagal mengekspor data: ${res.error.message}`, { status: 500 });
      }
      const payload = (res.data || {}) as any;
      const topMembers = (payload.top_members || []) as Record<string, unknown>[];
      headers = ['Rank', 'Nama Member', 'No. WhatsApp', 'Tier', 'Jumlah Transaksi', 'Total Belanja', 'Poin'];
      csvRows = topMembers.map((m, idx) => [
        idx + 1,
        sanitizeCsvCell(m.name),
        sanitizeCsvCell(m.whatsapp_number),
        sanitizeCsvCell(m.tier_name),
        Number(m.tx_count || 0),
        Number(m.total_sales || 0),
        Number(m.points || 0),
      ]);
    } else if (type === 'promos') {
      const res = await supabaseAuth.rpc('get_analytics_promos_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      if (res.error) {
        return new NextResponse(`Gagal mengekspor data: ${res.error.message}`, { status: 500 });
      }
      const payload = (res.data || {}) as any;
      const campaigns = (payload.campaigns || []) as Record<string, unknown>[];
      headers = [
        'Nama Promo',
        'Status',
        'Member Only',
        'Mulai',
        'Selesai',
        'SKU',
        'Qty Terjual',
        'Uplift %',
        'Omzet Promo',
        'Diskon Diberikan',
        'Laba Pasca Diskon',
        'Margin %',
      ];
      csvRows = campaigns.map((c) => [
        sanitizeCsvCell(c.nama),
        sanitizeCsvCell(c.status),
        c.is_member_only ? 'Ya' : 'Tidak',
        sanitizeCsvCell(c.tanggal_mulai),
        sanitizeCsvCell(c.tanggal_selesai),
        Number(c.item_count || 0),
        Number(c.sold_qty || 0),
        c.uplift_pct !== null && c.uplift_pct !== undefined
          ? `${Number(c.uplift_pct).toFixed(1)}%`
          : '-',
        Number(c.net_revenue || 0),
        Number(c.discount_given || 0),
        Number(c.profit_after_discount || 0),
        `${Number(c.margin_pct || 0).toFixed(2)}%`,
      ]);
    } else {
      const res = await supabaseAuth.rpc('get_analytics_suppliers_v1' as any, {
        p_start_date: startDate || undefined,
        p_end_date: endDate || undefined,
        p_gudang_id: gudangId || undefined,
      });
      if (res.error) {
        return new NextResponse(`Gagal mengekspor data: ${res.error.message}`, { status: 500 });
      }
      const payload = (res.data || {}) as any;
      const suppliers = (payload.suppliers || []) as Record<string, unknown>[];
      headers = [
        'Nama Supplier',
        'Nota PO',
        'Belanja Kotor',
        'Qty Retur Supplier',
        'Retur Supplier',
        'Belanja Bersih',
        'Omzet Penjualan',
        'Laba Kotor',
        'Margin %',
        'Qty Retur Pelanggan',
        'Retur Pelanggan',
        'SKU Dead Stock',
        'Modal Dead Stock',
      ];
      csvRows = suppliers.map((sup) => [
        sanitizeCsvCell(sup.supplier_nama),
        Number(sup.purchase_count || 0),
        Number(sup.gross_purchase_total || 0),
        Number(sup.purchase_return_qty || 0),
        Number(sup.purchase_return_total || 0),
        Number(sup.net_purchase_total || 0),
        Number(sup.sales_revenue || 0),
        Number(sup.gross_profit || 0),
        `${Number(sup.margin_pct || 0).toFixed(2)}%`,
        Number(sup.customer_return_qty || 0),
        Number(sup.customer_return_value || 0),
        Number(sup.dead_stock_count || 0),
        Number(sup.dead_stock_capital || 0),
      ]);
    }
  } else {
    const allRows: Record<string, unknown>[] = [];

    for (let page = 1; page <= MAX_CHUNKS; page++) {
      let rpcRes: { data: Record<string, unknown>[] | null; error: { message: string } | null };

      if (type === 'stock') {
        rpcRes = (await supabaseAuth.rpc('get_stock_mutations_v2' as any, {
          p_start_date: startDate || undefined,
          p_end_date: endDate || undefined,
          p_gudang_id: gudangId || undefined,
          p_tipe: tipe || undefined,
          p_search: search || undefined,
          p_page: page,
          p_limit: CHUNK_SIZE,
        })) as any;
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
        const safeSort =
          sortBy === 'profit' || sortBy === 'sales' || sortBy === 'qty' ? sortBy : 'qty';
        rpcRes = (await supabaseAuth.rpc('get_top_selling_items_v4' as any, {
          p_start_date: startDate || undefined,
          p_end_date: endDate || undefined,
          p_category_id: categoryId || undefined,
          p_gudang_id: gudangId || undefined,
          p_sort_by: safeSort,
          p_search: search || undefined,
          p_stock_filter: stockFilter || 'all',
          p_item_type: itemType || 'all',
          p_page: page,
          p_limit: CHUNK_SIZE,
        })) as any;
      } else if (type === 'value') {
        const safeSort =
          sortBy === 'value_desc' ||
          sortBy === 'stok_desc' ||
          sortBy === 'margin_desc' ||
          sortBy === 'name_asc'
            ? sortBy
            : 'value_desc';
        rpcRes = (await supabaseAuth.rpc('get_inventory_value_v2' as any, {
          p_gudang_id: gudangId || undefined,
          p_category_id: categoryId || undefined,
          p_search: search || undefined,
          p_sort_by: safeSort,
          p_page: page,
          p_limit: CHUNK_SIZE,
        })) as any;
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
      const usesLimitPlusOne = type === 'stock';
      const hasMore = usesLimitPlusOne
        ? batch.length > CHUNK_SIZE
        : batch.length === CHUNK_SIZE;

      const cleanBatch =
        usesLimitPlusOne && batch.length > CHUNK_SIZE ? batch.slice(0, CHUNK_SIZE) : batch;

      allRows.push(...cleanBatch);

      if (!hasMore) {
        break;
      }

      if (page === MAX_CHUNKS) {
        truncated = true;
      }
    }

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
      headers = [
        'Rank',
        'Barcode',
        'Nama Barang',
        'Kategori',
        'Stok Saat Ini',
        'Qty Total',
        'Qty Reguler',
        'Qty Pelengkap',
        'Total Penjualan',
        'Total Profit',
        'Margin %',
        'Porsi Omzet %',
      ];
      csvRows = allRows.map((row, idx) => [
        idx + 1,
        sanitizeCsvCell(row.barcode || ''),
        sanitizeCsvCell(row.nama_barang || ''),
        sanitizeCsvCell(row.kategori || '-'),
        Number(row.current_stock || 0),
        Number(row.total_qty || 0),
        Number(row.regular_qty ?? row.total_qty ?? 0),
        Number(row.complimentary_qty ?? 0),
        Number(row.total_sales || 0),
        Number(row.total_profit || 0),
        `${Number(row.margin_pct || 0).toFixed(2)}%`,
        `${Number(row.revenue_share_pct || 0).toFixed(2)}%`,
      ]);
    } else if (type === 'value') {
      headers = [
        'Barcode',
        'Nama Barang',
        'Kategori',
        'Stok',
        'Harga Beli',
        'Harga Jual',
        'Nilai Modal',
        'Potensi Omzet',
        'Potensi Laba',
      ];
      csvRows = allRows.map((row) => [
        sanitizeCsvCell(row.barcode || ''),
        sanitizeCsvCell(row.nama_barang || ''),
        sanitizeCsvCell(row.kategori || '-'),
        Number(row.stok || 0),
        Number(row.harga_beli || 0),
        Number(row.harga_jual || 0),
        Number(row.total_value || 0),
        Number(row.total_retail_value || 0),
        Number(row.potential_profit || 0),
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
