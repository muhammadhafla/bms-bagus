import { NextResponse } from 'next/server';
import { verifyAdmin, createAdminClient } from '@/lib/api/auth-guard';
import { parseUuidParam, withApiErrorBoundary } from '../_shared';
import { mapReceiptTemplateDbError } from './_shared';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(_request);
    if (authError) return authError;

    const idRes = await parseUuidParam(params, 'Template ID');
    if (idRes.error) return idRes.error;

    const supabase = createAdminClient();
    const { data, error } = await supabase.rpc('set_active_receipt_template', {
      p_template_id: idRes.data,
    });

    if (error) {
      console.error('Activate receipt template error:', error);
      return mapReceiptTemplateDbError(error, 'Gagal mengaktifkan template struk');
    }

    return NextResponse.json({ template: data });
  }, 'receipt-templates:ACTIVATE');
}
