import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin, createAdminClient } from '@/lib/api/auth-guard';
import {
  RECEIPT_TYPES,
  extractReferencedLogoNames,
  receiptTemplateBodySchema,
  type ReceiptType,
} from '@/lib/receipt-template/schema';
import { parseJsonBody, withApiErrorBoundary } from '../_shared';
import { mapReceiptTemplateDbError, toReceiptTemplateInsertPayload } from './_shared';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const url = new URL(request.url);
    const typeParam = url.searchParams.get('type')?.toUpperCase() ?? '';
    const gudangParam = url.searchParams.get('gudang_id') ?? 'all';
    const includeArchived = url.searchParams.get('include_archived') === 'true';

    const supabase = createAdminClient();

    // Always inspect ALL rows (active, inactive, branch overrides) for safe logo deletion checks.
    const [allRowsRes, gudangRes] = await Promise.all([
      supabase
        .from('receipt_templates')
        .select('id, name, type, gudang_id, schema_version, is_active, template, created_at, updated_at')
        .order('is_active', { ascending: false })
        .order('type', { ascending: true })
        .order('updated_at', { ascending: false }),
      supabase
        .from('gudang')
        .select('id, nama, kode_gudang, is_active')
        .order('nama', { ascending: true }),
    ]);

    if (allRowsRes.error) {
      console.error('Fetch receipt templates error:', allRowsRes.error);
      return NextResponse.json({ error: 'Gagal mengambil daftar template struk' }, { status: 400 });
    }

    const allRows = allRowsRes.data ?? [];
    const allLogoReferences = extractReferencedLogoNames(allRows);

    const gudangFilterValid =
      gudangParam === 'all' ||
      gudangParam === 'global' ||
      z.uuid().safeParse(gudangParam).success;

    if (!gudangFilterValid) {
      return NextResponse.json({ error: 'Filter gudang_id tidak valid' }, { status: 400 });
    }

    const typeFilter = (RECEIPT_TYPES as readonly string[]).includes(typeParam)
      ? (typeParam as ReceiptType)
      : null;

    const templates = allRows.filter((row) => {
      if (!includeArchived && row.schema_version !== 2) return false;
      if (typeFilter && row.type !== typeFilter) return false;
      if (gudangParam === 'global' && row.gudang_id !== null) return false;
      if (gudangParam !== 'all' && gudangParam !== 'global' && row.gudang_id !== gudangParam) {
        return false;
      }
      return true;
    });

    return NextResponse.json({
      templates,
      gudangList: gudangRes.data ?? [],
      allLogoReferences,
    });
  }, 'receipt-templates:GET');
}

export async function POST(request: Request) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const bodyRes = await parseJsonBody(
      request,
      receiptTemplateBodySchema,
      'Data template struk tidak valid',
    );
    if (bodyRes.error) return bodyRes.error;

    const supabase = createAdminClient();
    const shouldActivate = Boolean(bodyRes.data.is_active);

    // Insert inactive first, then swap atomically via RPC to avoid 23505 race conditions.
    const { data: created, error: insertError } = await supabase
      .from('receipt_templates')
      .insert(toReceiptTemplateInsertPayload(bodyRes.data, shouldActivate))
      .select()
      .single();

    if (insertError) {
      console.error('Create receipt template error:', insertError);
      return mapReceiptTemplateDbError(insertError, 'Gagal menyimpan template struk');
    }

    if (!shouldActivate) {
      return NextResponse.json({ template: created }, { status: 201 });
    }

    const { data: activated, error: rpcError } = await supabase.rpc(
      'set_active_receipt_template',
      { p_template_id: created.id },
    );

    if (rpcError) {
      console.error('Activate created receipt template error:', rpcError);
      return mapReceiptTemplateDbError(
        rpcError,
        'Template tersimpan namun gagal diaktifkan otomatis.',
      );
    }

    return NextResponse.json({ template: activated ?? created }, { status: 201 });
  }, 'receipt-templates:POST');
}
