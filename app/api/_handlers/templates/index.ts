import { NextResponse } from 'next/server';
import { verifyRoles, verifyAdmin, createAdminClient } from '@/lib/api/auth-guard';
import { labelTemplateBodySchema } from '@/lib/label-template/schema';
import type { Json } from '@/types/supabase';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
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
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const rawBody = await request.json().catch(() => null);
    const parsed = labelTemplateBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Data template tidak valid' },
        { status: 400 },
      );
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('label_templates')
      .insert({
        name: parsed.data.name,
        language: parsed.data.language,
        content_json: parsed.data.content_json as unknown as NonNullable<Json>,
        active: parsed.data.active,
      })
      .select()
      .single();

    if (error) {
      console.error('Create label template error:', error);
      return NextResponse.json({ error: 'Gagal menyimpan template' }, { status: 400 });
    }

    return NextResponse.json({ template: data });
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
