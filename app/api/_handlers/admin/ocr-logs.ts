import { NextResponse } from 'next/server';
import { createAdminClient, verifyAdmin } from '@/lib/api/auth-guard';

const ALLOWED_STATUS = new Set(['success', 'timeout', 'error']);
const ALLOWED_EVENT_TYPES = new Set(['scan', 'test_connection']);

export async function GET(request: Request): Promise<Response> {
  const { error: authError } = await verifyAdmin(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const rawLimit = Number(url.searchParams.get('limit') ?? 50);
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, Math.round(rawLimit))) : 50;
  const statusFilter = (url.searchParams.get('status') ?? 'all').trim();
  const eventTypeFilter = (url.searchParams.get('eventType') ?? 'all').trim();

  try {
    const supabase = createAdminClient();
    let query = supabase
      .from('ocr_scan_logs')
      .select(
        'id, created_at, user_id, event_type, status, mode, model_used, http_status, upstream_status, duration_ms, image_count, total_bytes, item_count, error_code, error_message, meta',
      )
      .order('created_at', { ascending: false })
      .limit(limit);

    if (ALLOWED_STATUS.has(statusFilter)) {
      query = query.eq('status', statusFilter);
    }
    if (ALLOWED_EVENT_TYPES.has(eventTypeFilter)) {
      query = query.eq('event_type', eventTypeFilter);
    }

    const { data, error } = await query;
    if (error) {
      console.error('[admin/ocr-logs] Gagal membaca ocr_scan_logs:', error);
      return NextResponse.json(
        { error: 'Gagal memuat log OCR dari database.' },
        { status: 500 },
      );
    }

    const rows = data ?? [];
    const userIds = Array.from(
      new Set(rows.map((r) => r.user_id).filter((id): id is string => Boolean(id))),
    );

    const profileMap = new Map<string, string>();
    if (userIds.length > 0) {
      try {
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, nama, username')
          .in('id', userIds);

        for (const p of profiles ?? []) {
          const label = (p.nama || p.username || '').trim();
          if (label) {
            profileMap.set(p.id, label);
          }
        }
      } catch {
        // fail-soft user enrichment
      }
    }

    let successCount = 0;
    let timeoutCount = 0;
    let errorCount = 0;
    let durationSum = 0;

    const enriched = rows.map((row) => {
      if (row.status === 'success') successCount += 1;
      else if (row.status === 'timeout') timeoutCount += 1;
      else errorCount += 1;
      durationSum += Number(row.duration_ms || 0);

      return {
        ...row,
        user_label: row.user_id ? profileMap.get(row.user_id) ?? 'Pengguna' : 'Sistem',
      };
    });

    return NextResponse.json(
      {
        data: enriched,
        summary: {
          total: rows.length,
          success: successCount,
          timeout: timeoutCount,
          error: errorCount,
          avgDurationMs: rows.length > 0 ? Math.round(durationSum / rows.length) : 0,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (err) {
    console.error('[admin/ocr-logs] Exception:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat memuat log OCR.' },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const { error: authError } = await verifyAdmin(request);
  if (authError) return authError;

  const url = new URL(request.url);
  const scope = (url.searchParams.get('scope') ?? 'older_30d').trim();

  try {
    const supabase = createAdminClient();
    let query = supabase.from('ocr_scan_logs').delete();

    if (scope === 'all') {
      // Hapus seluruh baris log dengan filter non-null id agar aman terhadap safe-delete guard
      query = query.not('id', 'is', null);
    } else {
      const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
      query = query.lt('created_at', cutoff);
    }

    const { error } = await query;
    if (error) {
      console.error('[admin/ocr-logs] Gagal menghapus log:', error);
      return NextResponse.json(
        { error: 'Gagal menghapus log OCR.' },
        { status: 500 },
      );
    }

    return NextResponse.json({
      ok: true,
      scope,
      message:
        scope === 'all'
          ? 'Seluruh log OCR berhasil dihapus.'
          : 'Log OCR lebih dari 30 hari berhasil dihapus.',
    });
  } catch (err) {
    console.error('[admin/ocr-logs] DELETE exception:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan saat menghapus log OCR.' },
      { status: 500 },
    );
  }
}
