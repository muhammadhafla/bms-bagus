import { NextResponse } from 'next/server';
import type { ReceiptTemplateBody } from '@/lib/receipt-template/schema';
import type { Json } from '@/types/supabase';

export function toReceiptTemplateInsertPayload(
  data: ReceiptTemplateBody,
  forceInactive = false,
) {
  return {
    name: data.name,
    type: data.type,
    gudang_id: data.gudang_id ?? null,
    schema_version: 2,
    is_active: forceInactive ? false : Boolean(data.is_active),
    template: data.template as unknown as NonNullable<Json>,
  };
}

export function toReceiptTemplateUpdatePayload(data: ReceiptTemplateBody) {
  return {
    name: data.name,
    gudang_id: data.gudang_id ?? null,
    template: data.template as unknown as NonNullable<Json>,
  };
}

export function mapReceiptTemplateDbError(
  error: { code?: string; message?: string },
  fallbackMessage: string,
): NextResponse {
  if (error.code === '23505') {
    return NextResponse.json(
      { error: 'Sudah ada template aktif lain pada tipe dan cakupan cabang ini.' },
      { status: 409 },
    );
  }
  if (error.code === '42501') {
    return NextResponse.json(
      { error: 'Akses ditolak: hanya admin yang dapat mengubah template struk.' },
      { status: 403 },
    );
  }
  if (error.code === 'P0002') {
    return NextResponse.json({ error: 'Template struk tidak ditemukan.' }, { status: 404 });
  }
  if (error.code === '22023') {
    return NextResponse.json(
      { error: error.message || 'Hanya template schema_version = 2 yang dapat diaktifkan.' },
      { status: 400 },
    );
  }
  return NextResponse.json({ error: fallbackMessage }, { status: 400 });
}
