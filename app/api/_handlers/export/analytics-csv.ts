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

type AnalyticsQuery = z.infer<typeof analyticsExportQuerySchema>;
type SimpleReportType = 'branches' | 'members' | 'promos' | 'suppliers';
type PaginatedReportType = Exclude<AnalyticsQuery['type'], SimpleReportType>;
type CsvRow = (string | number)[];
type CsvDataset = { headers: string[]; rows: CsvRow[]; truncated: boolean };
type SupabaseServer = Awaited<ReturnType<typeof createServerSupabaseClient>>;
type RpcListResult = { data: Record<string, unknown>[] | null; error: { message: string } | null };

function sanitizeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

function toFixedPct(val: unknown, digits = 2): string {
  return `${Number(val || 0).toFixed(digits)}%`;
}

function formatDateTimeWIB(dateValue: string | null | undefined): string {
  if (!dateValue) return '-';
  let normalized: string = dateValue;
  if (dateValue.includes('T') && !dateValue.endsWith('Z') && !/[+-]\d{2}:\d{2}$/.test(dateValue)) {
    normalized = `${dateValue}Z`;
  } else if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(dateValue)) {
    normalized = `${dateValue.replace(' ', 'T')}Z`;
  }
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

const SIMPLE_REPORT_BUILDERS: Record<
  SimpleReportType,
  (supabase: SupabaseServer, q: AnalyticsQuery) => Promise<{ dataset?: CsvDataset; error?: string }>
> = {
  async branches(supabase, q) {
    const res = await supabase.rpc('get_analytics_branches_v1' as any, {
      p_start_date: q.startDate || undefined,
      p_end_date: q.endDate || undefined,
    });
    if (res.error) return { error: res.error.message };
    const payload = (res.data || {}) as Record<string, any>;
    const branches = (payload.branches || []) as Record<string, unknown>[];
    const rows: CsvRow[] = branches.map((b) => [
      sanitizeCsvCell(b.kode_gudang),
      sanitizeCsvCell(b.nama_gudang),
      sanitizeCsvCell(b.tipe_gudang),
      Number(b.transaction_count || 0),
      Number(b.atv || 0),
      Number(b.gross_sales || 0),
      Number(b.return_value || 0),
      Number(b.net_sales || 0),
      Number(b.gross_profit || 0),
      toFixedPct(b.margin_pct),
      Number(b.operational_expense || 0),
      Number(b.net_operating_profit || 0),
      toFixedPct(b.return_rate_pct),
      Number(b.inventory_value || 0),
    ]);
    const centralExpense = Number(payload.central_operational_expense || 0);
    if (centralExpense > 0) {
      rows.push([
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
        centralExpense,
        -centralExpense,
        '0.00%',
        0,
      ]);
    }
    return {
      dataset: {
        headers: [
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
        ],
        rows,
        truncated: false,
      },
    };
  },

  async members(supabase, q) {
    const res = await supabase.rpc('get_analytics_members_v1' as any, {
      p_start_date: q.startDate || undefined,
      p_end_date: q.endDate || undefined,
      p_gudang_id: q.gudangId || undefined,
    });
    if (res.error) return { error: res.error.message };
    const topMembers = (((res.data || {}) as Record<string, any>).top_members ||
      []) as Record<string, unknown>[];
    return {
      dataset: {
        headers: [
          'Rank',
          'Nama Member',
          'No. WhatsApp',
          'Tier',
          'Jumlah Transaksi',
          'Total Belanja',
          'Poin',
        ],
        rows: topMembers.map((m, idx) => [
          idx + 1,
          sanitizeCsvCell(m.name),
          sanitizeCsvCell(m.whatsapp_number),
          sanitizeCsvCell(m.tier_name),
          Number(m.tx_count || 0),
          Number(m.total_sales || 0),
          Number(m.points || 0),
        ]),
        truncated: false,
      },
    };
  },

  async promos(supabase, q) {
    const res = await supabase.rpc('get_analytics_promos_v1' as any, {
      p_start_date: q.startDate || undefined,
      p_end_date: q.endDate || undefined,
      p_gudang_id: q.gudangId || undefined,
    });
    if (res.error) return { error: res.error.message };
    const campaigns = (((res.data || {}) as Record<string, any>).campaigns ||
      []) as Record<string, unknown>[];
    return {
      dataset: {
        headers: [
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
        ],
        rows: campaigns.map((c) => [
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
          toFixedPct(c.margin_pct),
        ]),
        truncated: false,
      },
    };
  },

  async suppliers(supabase, q) {
    const res = await supabase.rpc('get_analytics_suppliers_v1' as any, {
      p_start_date: q.startDate || undefined,
      p_end_date: q.endDate || undefined,
      p_gudang_id: q.gudangId || undefined,
    });
    if (res.error) return { error: res.error.message };
    const suppliers = (((res.data || {}) as Record<string, any>).suppliers ||
      []) as Record<string, unknown>[];
    return {
      dataset: {
        headers: [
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
        ],
        rows: suppliers.map((sup) => [
          sanitizeCsvCell(sup.supplier_nama),
          Number(sup.purchase_count || 0),
          Number(sup.gross_purchase_total || 0),
          Number(sup.purchase_return_qty || 0),
          Number(sup.purchase_return_total || 0),
          Number(sup.net_purchase_total || 0),
          Number(sup.sales_revenue || 0),
          Number(sup.gross_profit || 0),
          toFixedPct(sup.margin_pct),
          Number(sup.customer_return_qty || 0),
          Number(sup.customer_return_value || 0),
          Number(sup.dead_stock_count || 0),
          Number(sup.dead_stock_capital || 0),
        ]),
        truncated: false,
      },
    };
  },
};

const PAGINATED_REPORT_BUILDERS: Record<
  PaginatedReportType,
  {
    headers: string[];
    usesLimitPlusOne?: boolean;
    fetchPage: (
      supabase: SupabaseServer,
      q: AnalyticsQuery,
      page: number,
    ) => PromiseLike<RpcListResult>;
    mapRow: (row: Record<string, unknown>, idx: number) => CsvRow;
  }
> = {
  stock: {
    headers: ['Tanggal (WIB)', 'Gudang', 'Barcode', 'Nama Barang', 'Tipe', 'Qty', 'Referensi'],
    usesLimitPlusOne: true,
    fetchPage: (supabase, q, page) =>
      supabase.rpc('get_stock_mutations_v2' as any, {
        p_start_date: q.startDate || undefined,
        p_end_date: q.endDate || undefined,
        p_gudang_id: q.gudangId || undefined,
        p_tipe: q.tipe || undefined,
        p_search: q.search || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
      }) as any,
    mapRow: (row) => [
      sanitizeCsvCell(formatDateTimeWIB(row.created_at as string)),
      sanitizeCsvCell(row.gudang_nama || '-'),
      sanitizeCsvCell(row.barcode || ''),
      sanitizeCsvCell(row.nama_barang || ''),
      sanitizeCsvCell(String(row.direction || '').toUpperCase() === 'IN' ? 'IN' : 'OUT'),
      Number(row.qty_mutation || 0),
      sanitizeCsvCell(row.referensi || '-'),
    ],
  },

  sales: {
    headers: ['Tanggal', 'Jumlah Transaksi', 'Total Item', 'Cash', 'QRIS', 'Total Penjualan'],
    fetchPage: (supabase, q, page) =>
      supabase.rpc('get_sales_report', {
        p_start_date: q.startDate || undefined,
        p_end_date: q.endDate || undefined,
        p_category_id: q.categoryId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
        p_gudang_id: q.gudangId || undefined,
      }),
    mapRow: (row) => [
      sanitizeCsvCell(row.report_date),
      Number(row.transaction_count || 0),
      Number(row.total_items || 0),
      Number(row.total_cash || 0),
      Number(row.total_qris || 0),
      Number(row.total_sales || 0),
    ],
  },

  profit: {
    headers: ['Tanggal', 'Total Modal (HPP)', 'Total Penjualan', 'Profit', 'Margin %'],
    fetchPage: (supabase, q, page) =>
      supabase.rpc('get_profit_report', {
        p_start_date: q.startDate || undefined,
        p_end_date: q.endDate || undefined,
        p_category_id: q.categoryId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
        p_gudang_id: q.gudangId || undefined,
      }),
    mapRow: (row) => [
      sanitizeCsvCell(row.report_date),
      Number(row.total_modal || 0),
      Number(row.total_penjualan || 0),
      Number(row.total_profit || 0),
      toFixedPct(row.margin_percentage),
    ],
  },

  top_items: {
    headers: [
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
    ],
    fetchPage: (supabase, q, page) => {
      const safeSort =
        q.sortBy === 'profit' || q.sortBy === 'sales' || q.sortBy === 'qty' ? q.sortBy : 'qty';
      return supabase.rpc('get_top_selling_items_v4' as any, {
        p_start_date: q.startDate || undefined,
        p_end_date: q.endDate || undefined,
        p_category_id: q.categoryId || undefined,
        p_gudang_id: q.gudangId || undefined,
        p_sort_by: safeSort,
        p_search: q.search || undefined,
        p_stock_filter: q.stockFilter || 'all',
        p_item_type: q.itemType || 'all',
        p_page: page,
        p_limit: CHUNK_SIZE,
      }) as any;
    },
    mapRow: (row, idx) => [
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
      toFixedPct(row.margin_pct),
      toFixedPct(row.revenue_share_pct),
    ],
  },

  value: {
    headers: [
      'Barcode',
      'Nama Barang',
      'Kategori',
      'Stok',
      'Harga Beli',
      'Harga Jual',
      'Nilai Modal',
      'Potensi Omzet',
      'Potensi Laba',
    ],
    fetchPage: (supabase, q, page) => {
      const safeSort =
        q.sortBy === 'value_desc' ||
        q.sortBy === 'stok_desc' ||
        q.sortBy === 'margin_desc' ||
        q.sortBy === 'name_asc'
          ? q.sortBy
          : 'value_desc';
      return supabase.rpc('get_inventory_value_v2' as any, {
        p_gudang_id: q.gudangId || undefined,
        p_category_id: q.categoryId || undefined,
        p_search: q.search || undefined,
        p_sort_by: safeSort,
        p_page: page,
        p_limit: CHUNK_SIZE,
      }) as any;
    },
    mapRow: (row) => [
      sanitizeCsvCell(row.barcode || ''),
      sanitizeCsvCell(row.nama_barang || ''),
      sanitizeCsvCell(row.kategori || '-'),
      Number(row.stok || 0),
      Number(row.harga_beli || 0),
      Number(row.harga_jual || 0),
      Number(row.total_value || 0),
      Number(row.total_retail_value || 0),
      Number(row.potential_profit || 0),
    ],
  },

  returns: {
    headers: ['Tanggal', 'Gudang', 'Nama Barang', 'Qty', 'Harga Satuan', 'Nilai Retur', 'Alasan'],
    fetchPage: (supabase, q, page) =>
      supabase.rpc('get_returns_export_paginated', {
        p_start_date: q.startDate || undefined,
        p_end_date: q.endDate || undefined,
        p_gudang_id: q.gudangId || undefined,
        p_page: page,
        p_limit: CHUNK_SIZE,
      }),
    mapRow: (row) => [
      sanitizeCsvCell(row.tanggal),
      sanitizeCsvCell(row.gudang_nama || '-'),
      sanitizeCsvCell(row.nama_barang || ''),
      Number(row.qty || 0),
      Number(row.harga_final || 0),
      Number(row.total_value || 0),
      sanitizeCsvCell(row.reason || 'Tanpa Alasan'),
    ],
  },
};

async function buildPaginatedDataset(
  supabase: SupabaseServer,
  type: PaginatedReportType,
  query: AnalyticsQuery,
): Promise<{ dataset?: CsvDataset; error?: string }> {
  const builder = PAGINATED_REPORT_BUILDERS[type];
  const allRows: Record<string, unknown>[] = [];
  let truncated = false;

  for (let page = 1; page <= MAX_CHUNKS; page++) {
    const rpcRes = await builder.fetchPage(supabase, query, page);
    if (rpcRes.error) return { error: rpcRes.error.message };

    const batch = rpcRes.data || [];
    const hasMore = builder.usesLimitPlusOne
      ? batch.length > CHUNK_SIZE
      : batch.length === CHUNK_SIZE;
    const cleanBatch =
      builder.usesLimitPlusOne && batch.length > CHUNK_SIZE ? batch.slice(0, CHUNK_SIZE) : batch;

    allRows.push(...cleanBatch);
    if (!hasMore) break;
    if (page === MAX_CHUNKS) truncated = true;
  }

  return {
    dataset: {
      headers: builder.headers,
      rows: allRows.map(builder.mapRow),
      truncated,
    },
  };
}

function parseAnalyticsQuery(url: string) {
  const { searchParams } = new URL(url);
  return analyticsExportQuerySchema.safeParse({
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
}

export async function GET(request: Request) {
  const parsedQuery = parseAnalyticsQuery(request.url);
  if (!parsedQuery.success) {
    return new NextResponse(parsedQuery.error.issues[0]?.message || 'Parameter tidak valid', {
      status: 400,
    });
  }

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
  if (!requesterRoles.includes('admin') && !requesterRoles.includes('finance')) {
    return new NextResponse(
      'Forbidden: Anda tidak memiliki izin untuk mengunduh laporan analitik.',
      { status: 403 },
    );
  }

  const query = parsedQuery.data;
  let result: { dataset?: CsvDataset; error?: string };
  switch (query.type) {
    case 'branches':
      result = await SIMPLE_REPORT_BUILDERS.branches(supabaseAuth, query);
      break;
    case 'members':
      result = await SIMPLE_REPORT_BUILDERS.members(supabaseAuth, query);
      break;
    case 'promos':
      result = await SIMPLE_REPORT_BUILDERS.promos(supabaseAuth, query);
      break;
    case 'suppliers':
      result = await SIMPLE_REPORT_BUILDERS.suppliers(supabaseAuth, query);
      break;
    default:
      result = await buildPaginatedDataset(supabaseAuth, query.type, query);
      break;
  }

  if (result.error || !result.dataset) {
    return new NextResponse(`Gagal mengekspor data: ${result.error || 'Unknown error'}`, {
      status: 500,
    });
  }

  const csvBody = Papa.unparse(
    { fields: result.dataset.headers, data: result.dataset.rows },
    { quotes: true },
  );
  const filename = `report_${query.type}_${formatDateWIBFilename()}.csv`;

  return new NextResponse(`\uFEFF${csvBody}`, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
      'X-Truncated': result.dataset.truncated ? 'true' : 'false',
    },
  });
}
