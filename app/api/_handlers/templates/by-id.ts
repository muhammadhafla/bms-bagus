import { NextResponse } from 'next/server';
import { verifyAdmin, createAdminClient } from '@/lib/api/auth-guard';
import { labelTemplateBodySchema } from '@/lib/label-template/schema';
import { parseJsonBody, parseUuidParam, withApiErrorBoundary } from '../_shared';
import { toLabelTemplatePayload } from './_shared';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const idRes = await parseUuidParam(params, 'Template ID');
    if (idRes.error) return idRes.error;

    const bodyRes = await parseJsonBody(
      request,
      labelTemplateBodySchema,
      'Data template tidak valid',
    );
    if (bodyRes.error) return bodyRes.error;

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('label_templates')
      .update(toLabelTemplatePayload(bodyRes.data))
      .eq('id', idRes.data)
      .select()
      .single();

    if (error) {
      console.error('Update label template error:', error);
      return NextResponse.json({ error: 'Gagal memperbarui template' }, { status: 400 });
    }

    return NextResponse.json({ template: data });
  });
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const idRes = await parseUuidParam(params, 'Template ID');
    if (idRes.error) return idRes.error;

    const supabase = createAdminClient();
    const { count, error: countError } = await supabase
      .from('print_jobs')
      .select('*', { count: 'exact', head: true })
      .eq('template_id', idRes.data);

    if (countError) {
      console.error('Count template dependencies error:', countError);
      return NextResponse.json({ error: 'Gagal memeriksa dependensi template' }, { status: 400 });
    }

    if (count && count > 0) {
      return NextResponse.json(
        { error: 'Cannot delete template. It is being used by existing print jobs.' },
        { status: 400 },
      );
    }

    const { error } = await supabase.from('label_templates').delete().eq('id', idRes.data);

    if (error) {
      console.error('Delete label template error:', error);
      return NextResponse.json({ error: 'Gagal menghapus template' }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  });
}
