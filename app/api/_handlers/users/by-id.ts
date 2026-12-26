import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient, verifyAdmin } from '@/lib/api/auth-guard';
import type { Database } from '@/types/supabase';
import { parseJsonBody, parseUuidParam, withApiErrorBoundary } from '../_shared';
import {
  ALLOWED_USER_ROLES,
  defaultGudangIdSchema,
  normalizeUsername,
  userNamaSchema,
} from './_shared';

const updateUserSchema = z.object({
  nama: userNamaSchema,
  roles: z.array(z.enum(ALLOWED_USER_ROLES)).min(1).optional(),
  default_gudang_id: defaultGudangIdSchema,
  password: z.string().max(128).optional().nullable(),
  username: z.string().trim().max(50).optional().nullable(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const idRes = await parseUuidParam(params, 'User ID');
    if (idRes.error) return idRes.error;
    const userId = idRes.data;

    const bodyRes = await parseJsonBody(request, updateUserSchema, 'Payload tidak valid');
    if (bodyRes.error) return bodyRes.error;

    const { nama, roles, default_gudang_id, password, username } = bodyRes.data;

    if (password && password.trim() !== '' && password.length < 8) {
      return NextResponse.json({ error: 'Password baru minimal 8 karakter' }, { status: 400 });
    }

    const updatePayload: Database['public']['Tables']['profiles']['Update'] = { nama };

    if (roles && roles.length > 0) {
      updatePayload.roles = roles;
    }

    if (default_gudang_id !== undefined) {
      updatePayload.default_gudang_id = default_gudang_id;
    }

    if (username !== undefined) {
      updatePayload.username = normalizeUsername(username);
    }

    const supabaseAdmin = createAdminClient();
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update(updatePayload)
      .eq('id', userId);

    if (profileError) {
      console.error('Update profile error:', profileError);
      return NextResponse.json({ error: 'Gagal memperbarui profil user' }, { status: 400 });
    }

    if (password && password.trim() !== '') {
      const { error: passwordError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
        password,
      });
      if (passwordError) {
        console.error('Update user password error:', passwordError);
        return NextResponse.json(
          { error: 'Profil terupdate, tetapi gagal mereset password' },
          { status: 400 },
        );
      }
    }

    return NextResponse.json({ success: true, message: 'User berhasil diperbarui' });
  }, 'Update user error');
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return withApiErrorBoundary(async () => {
    const { user, error: authError } = await verifyAdmin(request);
    if (authError || !user) return authError!;

    const idRes = await parseUuidParam(params, 'User ID');
    if (idRes.error) return idRes.error;
    const userId = idRes.data;

    if (userId === user.id) {
      return NextResponse.json(
        { error: 'Tidak dapat menghapus akun Anda sendiri' },
        { status: 400 },
      );
    }

    const supabaseAdmin = createAdminClient();
    const { error: deleteAuthError } = await supabaseAdmin.auth.admin.deleteUser(userId);

    if (deleteAuthError) {
      console.error('Delete auth user error:', deleteAuthError);
      return NextResponse.json({ error: 'Gagal menghapus user' }, { status: 400 });
    }

    await supabaseAdmin.from('profiles').delete().eq('id', userId);

    return NextResponse.json({ success: true, message: 'User berhasil dihapus' });
  }, 'Delete user error');
}
