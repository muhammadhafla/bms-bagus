import { NextResponse } from 'next/server';
import { verifyRoles, verifyAdmin, createAdminClient } from '@/lib/api/auth-guard';
import { labelTemplateBodySchema } from '@/lib/label-template/schema';
import { parseJsonBody, withApiErrorBoundary } from '../_shared';
import { toLabelTemplatePayload } from './_shared';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyRoles(request, [
      'admin',
      'kepala_cabang',
      'kepala_gudang',
      'staff_gudang',
      'kasir',
      'finance',
    ]);
    if (authError) return authError;

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('label_templates')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Fetch label templates error:', error);
      return NextResponse.json({ error: 'Gagal mengambil daftar template' }, { status: 400 });
    }

    return NextResponse.json({ templates: data });
  });
}

export async function POST(request: Request) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const bodyRes = await parseJsonBody(
      request,
      labelTemplateBodySchema,
      'Data template tidak valid',
    );
    if (bodyRes.error) return bodyRes.error;

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('label_templates')
      .insert(toLabelTemplatePayload(bodyRes.data))
      .select()
      .single();

    if (error) {
      console.error('Create label template error:', error);
      return NextResponse.json({ error: 'Gagal menyimpan template' }, { status: 400 });
    }

    return NextResponse.json({ template: data });
  });
}
