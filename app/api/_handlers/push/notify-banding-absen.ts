import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sendPushNotification } from '@/lib/push';
import { createAdminClient, verifyWebhookOrAuth } from '@/lib/api/auth-guard';

const notifyBandingAbsenSchema = z.object({
  event: z.enum(['submitted', 'reviewed']),
  banding_id: z.uuid(),
  user_id: z.uuid(),
  tanggal: z.string().trim().min(1).max(20),
  jenis_banding: z.enum(['lupa_pulang', 'koreksi_masuk', 'lupa_absen']),
  status: z.enum(['pending', 'disetujui', 'ditolak', 'dibatalkan']),
  catatan_admin: z.string().trim().max(500).optional().default(''),
});

const JENIS_LABEL: Record<'lupa_pulang' | 'koreksi_masuk' | 'lupa_absen', string> = {
  lupa_pulang: 'Lupa Absen Pulang',
  koreksi_masuk: 'Koreksi Jam Masuk',
  lupa_absen: 'Lupa / Gagal Absen',
};

export async function POST(request: Request) {
  try {
    const authResult = await verifyWebhookOrAuth(request);
    if (!authResult.authorized) {
      return authResult.error;
    }

    const rawBody = await request.json().catch(() => null);
    const parsed = notifyBandingAbsenSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const { event, user_id, tanggal, jenis_banding, status, catatan_admin } = parsed.data;
    const supabase = createAdminClient();
    const jenisLabel = JENIS_LABEL[jenis_banding];

    if (event === 'submitted') {
      const { data: pemohon } = await supabase
        .from('profiles')
        .select('nama')
        .eq('id', user_id)
        .maybeSingle();

      const { data: reviewers, error: reviewersErr } = await supabase
        .from('profiles')
        .select('id')
        .overlaps('roles', ['admin', 'finance']);

      if (reviewersErr || !reviewers) {
        return NextResponse.json({ error: 'Failed to fetch reviewers' }, { status: 500 });
      }

      const recipientIds = Array.from(new Set(reviewers.map((r) => r.id)));
      const nama = pemohon?.nama || 'Karyawan';

      const payload = {
        title: 'Pengajuan Banding Absen',
        body: `${nama} mengajukan banding (${jenisLabel}) untuk tanggal ${tanggal}.`,
        url: '/admin/payroll/kehadiran?tab=banding_absen',
      };

      await Promise.all(recipientIds.map((id) => sendPushNotification(id, payload)));
      return NextResponse.json({ success: true, recipients_count: recipientIds.length });
    }

    // event === 'reviewed'
    const isApproved = status === 'disetujui';
    const catatanSuffix = catatan_admin ? ` Catatan: ${catatan_admin}` : '';
    const payload = {
      title: isApproved ? 'Banding Absen Disetujui' : 'Banding Absen Ditolak',
      body: isApproved
        ? `Pengajuan ${jenisLabel} (${tanggal}) telah disetujui dan kehadiran Anda diperbarui.${catatanSuffix}`
        : `Pengajuan ${jenisLabel} (${tanggal}) ditolak.${catatanSuffix}`,
      url: '/payroll',
    };

    await sendPushNotification(user_id, payload);
    return NextResponse.json({ success: true, recipients_count: 1 });
  } catch (error) {
    console.error('Banding absen notification error:', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
