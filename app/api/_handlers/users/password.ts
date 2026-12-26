import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient, verifyAdmin } from '@/lib/api/auth-guard';
import { parseJsonBody, parseUuidParam, withApiErrorBoundary } from '../_shared';

const resetPasswordSchema = z.object({
  password: z
    .string()
    .min(8, { message: 'Password baru minimal 8 karakter' })
    .max(128, { message: 'Password maksimal 128 karakter' }),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const idRes = await parseUuidParam(params, 'User ID');
    if (idRes.error) return idRes.error;

    const bodyRes = await parseJsonBody(request, resetPasswordSchema, 'Payload tidak valid');
    if (bodyRes.error) return bodyRes.error;

    const supabaseAdmin = createAdminClient();
    const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(idRes.data, {
      password: bodyRes.data.password,
    });

    if (updateError) {
      console.error('Reset password auth error:', updateError);
      return NextResponse.json({ error: 'Gagal mereset password user' }, { status: 400 });
    }

    return NextResponse.json({ success: true, message: 'Password berhasil direset' });
  }, 'Reset password error');
}
