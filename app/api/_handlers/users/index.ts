import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient, verifyAdmin } from '@/lib/api/auth-guard';
import { parseJsonBody, withApiErrorBoundary } from '../_shared';
import {
  ALLOWED_USER_ROLES,
  defaultGudangIdSchema,
  normalizeUsername,
  userNamaSchema,
} from './_shared';

const createUserSchema = z.object({
  email: z.email({ message: 'Format email tidak valid' }),
  password: z
    .string()
    .min(8, { message: 'Password minimal 8 karakter' })
    .max(128, { message: 'Password maksimal 128 karakter' }),
  nama: userNamaSchema,
  username: z.string().trim().max(50).nullable().optional(),
  roles: z.array(z.enum(ALLOWED_USER_ROLES)).min(1).optional(),
  default_gudang_id: defaultGudangIdSchema,
});

export async function POST(request: Request) {
  return withApiErrorBoundary(async () => {
    const { error: authError } = await verifyAdmin(request);
    if (authError) return authError;

    const bodyRes = await parseJsonBody(request, createUserSchema, 'Payload tidak valid');
    if (bodyRes.error) return bodyRes.error;

    const { email, password, nama, username, roles, default_gudang_id } = bodyRes.data;
    const assignedRoles: string[] = roles && roles.length > 0 ? roles : ['kasir', 'staff_gudang'];

    const requiresBranch =
      !assignedRoles.includes('admin') && assignedRoles.some((r) => r !== 'finance');
    if (requiresBranch && !default_gudang_id) {
      return NextResponse.json(
        { error: 'Cabang default wajib dipilih untuk role operasional cabang' },
        { status: 400 },
      );
    }

    const normalizedUsername = normalizeUsername(username);

    const supabaseAdmin = createAdminClient();

    if (normalizedUsername) {
      const { data: existingUsername } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('username', normalizedUsername)
        .maybeSingle();

      if (existingUsername) {
        return NextResponse.json({ error: 'Username sudah digunakan' }, { status: 400 });
      }
    }

    const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });

    if (createError || !newUser.user) {
      console.error('Create auth user error:', createError);
      const isDuplicate =
        createError?.message?.toLowerCase().includes('already') ||
        createError?.message?.toLowerCase().includes('registered');
      return NextResponse.json(
        { error: isDuplicate ? 'Email sudah terdaftar' : 'Gagal membuat akun user' },
        { status: 400 },
      );
    }

    const { error: upsertError } = await supabaseAdmin.from('profiles').upsert(
      {
        id: newUser.user.id,
        nama,
        username: normalizedUsername,
        roles: assignedRoles,
        default_gudang_id: default_gudang_id ?? null,
      },
      { onConflict: 'id' },
    );

    if (upsertError) {
      console.error('Upsert profile rollback triggered:', upsertError);
      await supabaseAdmin.auth.admin.deleteUser(newUser.user.id);
      return NextResponse.json(
        { error: 'Gagal menyimpan profil user. Pembuatan akun dibatalkan.' },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      user: { id: newUser.user.id, email: newUser.user.email },
    });
  }, 'Create user error');
}
