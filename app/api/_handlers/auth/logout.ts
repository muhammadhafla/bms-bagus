import { NextResponse } from 'next/server';

const API_VARY_HEADER = 'Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site';
const ALLOWED_FETCH_SITES = new Set(['same-origin', 'none']);

/**
 * Endpoint logout untuk membersihkan cookies dan HTTP cache browser melalui header
 * `Clear-Site-Data` saat dipanggil sebagai subresource (`fetch`), sambil tetap
 * mempertahankan preferensi UI lokal (tema/sidebar); token sesi di Web Storage
 * dibersihkan secara eksplisit oleh `signOut()` di `lib/auth.ts`.
 */
export async function POST(request: Request): Promise<Response> {
  const secFetchSite = request.headers.get('sec-fetch-site')?.toLowerCase();
  if (secFetchSite && !ALLOWED_FETCH_SITES.has(secFetchSite)) {
    return NextResponse.json(
      { error: 'Forbidden' },
      { status: 403, headers: { Vary: API_VARY_HEADER } },
    );
  }

  return NextResponse.json(
    { ok: true },
    {
      status: 200,
      headers: {
        'Clear-Site-Data': '"cookies", "cache"',
        'Cache-Control': 'no-store',
        Vary: API_VARY_HEADER,
      },
    },
  );
}
