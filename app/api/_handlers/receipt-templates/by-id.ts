import { NextResponse } from 'next/server';
import { verifyAdmin, createAdminClient } from '@/lib/api/auth-guard';
import { receiptTemplateBodySchema } from '@/lib/receipt-template/schema';
import type { Database } from '@/types/supabase';
import { parseJsonBody, parseUuidParam, withApiErrorBoundary } from '../_shared';
import { mapReceiptTemplateDbError, toReceiptTemplateUpdatePayload } from './_shared';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const idRes = await parseUuidParam(params, 'Template ID');
    if (idRes.error) return idRes.error;

    const bodyRes = await parseJsonBody(
      request,
      receiptTemplateBodySchema,
      'Data template struk tidak valid',
    );
    if (bodyRes.error) return bodyRes.error;

    const supabase = createAdminClient();
    const { data: existing, error: fetchError } = await supabase
      .from('receipt_templates')
      .select('id, type, gudang_id, schema_version, is_active')
      .eq('id', idRes.data)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: 'Template struk tidak ditemukan.' }, { status: 404 });
    }

    if (existing.schema_version !== 2) {
      return NextResponse.json(
        { error: 'Arsip legacy v1 bersifat read-only dan tidak dapat diedit.' },
        { status: 400 },
      );
    }

    if (existing.type !== bodyRes.data.type) {
      return NextResponse.json(
        { error: 'Tipe template tidak dapat diubah setelah dibuat.' },
        { status: 400 },
      );
    }

    const wantsActive = Boolean(bodyRes.data.is_active);
    const scopeChanged = (existing.gudang_id ?? null) !== (bodyRes.data.gudang_id ?? null);

    // If scope changes while active, temporarily deactivate before update so unique index never collides,
    // then re-activate atomically in the target scope via RPC.
    const updatePayload: Database['public']['Tables']['receipt_templates']['Update'] =
      toReceiptTemplateUpdatePayload(bodyRes.data);
    if (!wantsActive) {
      updatePayload.is_active = false;
    } else if (scopeChanged && existing.is_active) {
      updatePayload.is_active = false;
    }

    const { data: updated, error: updateError } = await supabase
      .from('receipt_templates')
      .update(updatePayload)
      .eq('id', idRes.data)
      .select()
      .single();

    if (updateError) {
      console.error('Update receipt template error:', updateError);
      return mapReceiptTemplateDbError(updateError, 'Gagal memperbarui template struk');
    }

    if (wantsActive && (!existing.is_active || scopeChanged)) {
      const { data: activated, error: rpcError } = await supabase.rpc(
        'set_active_receipt_template',
        { p_template_id: idRes.data },
      );
      if (rpcError) {
        console.error('Activate updated receipt template error:', rpcError);
        return mapReceiptTemplateDbError(
          rpcError,
          'Konten tersimpan namun gagal mengaktifkan template pada cakupan baru.',
        );
      }
      return NextResponse.json({ template: activated ?? updated });
    }

    return NextResponse.json({ template: updated });
  }, 'receipt-templates:PUT');
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const idRes = await parseUuidParam(params, 'Template ID');
    if (idRes.error) return idRes.error;

    const supabase = createAdminClient();
    const { data: existing, error: fetchError } = await supabase
      .from('receipt_templates')
      .select('id, is_active, schema_version')
      .eq('id', idRes.data)
      .single();

    if (fetchError || !existing) {
      return NextResponse.json({ error: 'Template struk tidak ditemukan.' }, { status: 404 });
    }

    if (existing.is_active) {
      return NextResponse.json(
        { error: 'Template yang sedang aktif tidak dapat dihapus. Aktifkan template lain terlebih dahulu.' },
        { status: 400 },
      );
    }

    if (existing.schema_version !== 2) {
      return NextResponse.json(
        { error: 'Arsip legacy v1 tidak dapat dihapus.' },
        { status: 400 },
      );
    }

    const { error } = await supabase.from('receipt_templates').delete().eq('id', idRes.data);
    if (error) {
      console.error('Delete receipt template error:', error);
      return mapReceiptTemplateDbError(error, 'Gagal menghapus template struk');
    }

    return NextResponse.json({ success: true });
  }, 'receipt-templates:DELETE');
}
