# Track E — Security Hardening Lanjutan (CSP Report-Only, Fetch Metadata, Logout Hygiene)

## Metadata Eksekusi
- **Workspace:** `c:\project\inventory`
- **Gelombang:** Gelombang 2 (dapat dijalankan paralel bersama Track D dan Track F **setelah** Gelombang 1 di-merge & lolos Gate 1)
- **Prasyarat:** Track C sudah di-merge ke `main` (header dasar `frame-ancestors`, `COOP`, `CORP` di `next.config.ts` sudah terpasang)

## Aturan Ketat Agen
1. **Hanya edit file dalam daftar File Ownership di bawah.** Dilarang menyentuh file UI primitives (`Modal.tsx`, `ConfirmDialog.tsx`, `DropdownMenu.tsx`) atau file performa milik Track D/F.
2. **Dilarang menyentuh `C:\project\bms-database`** atau membuat/menjalankan migrasi SQL.
3. **Zero Hardcoded Secrets:** Jangan pernah menyimpan secret/token di kode.
4. **Jalankan retrieve Modern Web Guidance terlebih dahulu** sebelum menulis kode:
   ```powershell
   $env:DISABLE_TELEMETRY = "1"
   npx.cmd -y modern-web-guidance@latest retrieve "security,trusted-types,restrict-outbound-connections"
   ```
5. Setelah selesai memodifikasi kode, jalankan verifikasi lengkap track ini.

---

## File Ownership (Batas Edit Eksklusif Track E)
- `middleware.ts`
- `middleware.test.ts`
- `app/api/[[...slug]]/route.ts`
- **Handler baru:**
  - `app/api/_handlers/security/csp-report.ts`
  - `app/api/_handlers/auth/logout.ts`
- `lib/auth.ts` *(HANYA fungsi `signOut` sekitar baris 596+)*
- `next.config.ts` *(jika perlu menambahkan/menyelaraskan `Reporting-Endpoints` untuk aset statis)*

---

## Langkah Kerja Detail

### 1. Endpoint Pelaporan CSP (`Reporting-Endpoints` + `Content-Security-Policy-Report-Only`)
Ikuti panduan `security` Phase 2 (§2.2–§2.3):
1. **Buat handler `app/api/_handlers/security/csp-report.ts`:**
   - Terima `POST` berisi laporan CSP (`application/reports+json` atau `application/csp-report`).
   - **Data Hygiene (§2.3):** Sanitasi payload sebelum logging (`console.warn`) — strip query string pada `documentURL`/`blockedURL` dan jangan pernah log header `Cookie`/`Authorization` atau PII.
   - Kembalikan HTTP `204 No Content`.
2. **Daftarkan rute di `app/api/[[...slug]]/route.ts`:**
   - Tambahkan `'security/csp-report': { POST: cspReportPost }` ke `STATIC_ROUTES`.
3. **Izinkan di `middleware.ts`:**
   - Tambahkan `'/api/security/csp-report'` ke `PUBLIC_PATHS` agar browser yang mengirim telemetry CSP tidak diblokir auth middleware (validasi ukuran/Content-Type tetap dilakukan di handler).
4. **Kirim header Report-Only pada respons halaman di `middleware.ts`:**
   - Generate nonce acak per request menggunakan Web Crypto (`crypto.randomUUID()` atau `Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64')` — kompatibel Edge/Node runtime).
   - Pasang header pada respons navigasi halaman (non-API, non-prefetch):
     - `Reporting-Endpoints: csp-endpoint="/api/security/csp-report"`
     - `Content-Security-Policy-Report-Only`:
       `default-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'nonce-${nonce}' 'strict-dynamic' 'report-sample'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://${supabaseHost} wss://${supabaseHost} https://vitals.vercel-insights.com https://va.vercel-scripts.com; report-to csp-endpoint;`
   - **PENTING:** Jangan hapus CSP enforced lama di `next.config.ts` dalam track ini. Jalankan `Report-Only` terlebih dahulu untuk mengumpulkan data pelanggaran (termasuk inline hydration script Next.js & Vercel Analytics) sebelum suatu saat bermigrasi penuh ke enforced nonce CSP.

### 2. Fetch Metadata (`Sec-Fetch-*`) Resource Isolation di `middleware.ts`
Ikuti panduan `security` §3.7 dengan pengecualian ketat untuk ekosistem BMS:
- Pada blok `if (pathname.startsWith('/api/'))` di `middleware.ts` (baris 77–86):
  1. Selalu set `Vary: Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site` pada respons API (tambahkan helper agar respons 401/403/next membawanya).
  2. Baca `const secFetchSite = request.headers.get('sec-fetch-site');`.
  3. **Klien non-browser (POS Desktop/Android, `pg_net` Supabase webhook, WA Bridge, cron/curl):** Jika `!secFetchSite`, **lanjutkan** ke pemeriksaan header/cookie normal (jangan memblokir klien tanpa header `Sec-Fetch-*`).
  4. **Permintaan lintas-situs dari browser (`secFetchSite === 'cross-site'`):** Tolak dengan `NextResponse.json({ error: 'Forbidden' }, { status: 403 })` **sebelum** pengecekan auth/cookie (kecuali endpoint publik yang memang menerima cross-site, mis. jika ada).
  5. Izinkan `same-origin`, `same-site`, `none`. *(Catatan keamanan §3.7: jika tidak ada subdomain lain yang tidak tepercaya, `same-origin` dan `none` lebih ketat daripada menyertakan `same-site` — evaluasi apakah semua pemanggil browser berasal dari origin yang sama; untuk aplikasi single-origin ini, izinkan `['same-origin', 'none']`).*

### 3. `Clear-Site-Data` saat Logout
Ikuti panduan `security` §3 (Clear-Site-Data) dan `privacy` §2:
1. **Buat handler `app/api/_handlers/auth/logout.ts`:**
   - Daftarkan di `app/api/[[...slug]]/route.ts` sebagai `'auth/logout': { POST: authLogoutPost }`.
   - Note: `/api/auth` sudah ada di `PUBLIC_PATHS` `middleware.ts` (L20) sehingga endpoint ini tetap bisa dipanggil meski sesi client sudah kedaluwarsa.
   - Kembalikan response JSON `{ ok: true }` dengan header:
     `Clear-Site-Data: "cookies", "storage"` *(hindari `"cache"` jika ingin menghindari pemblokiran navigasi di perangkat lambat, atau sertakan `"cookies", "storage", "cache"` sesuai kebutuhan karena dipanggil via `fetch` subresource, bukan navigasi dokumen)*.
   - **Catatan UX:** Mengirim `"storage"` akan menghapus `localStorage` termasuk preferensi `theme` atau `sidebar`. Jika ingin mempertahankan preferensi UI lokal, gunakan `"cookies", "cache"` saja dan bersihkan key auth spesifik secara manual; jika prioritas keamanan penuh, gunakan `"cookies", "storage", "cache"` dan catat di laporan.
2. **Panggil di `lib/auth.ts` (`signOut`, baris 596+):**
   - Panggil `await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});` di dalam `signOut()` sebelum/bersamaan dengan pembersihan sesi Supabase dan state store.

---

## Pitfalls
- **JANGAN** memblokir request API yang tidak memiliki header `Sec-Fetch-Site`: `bms-wa-bridge`, `native pos`, dan Supabase `pg_net` tidak mengirim header `Sec-Fetch-*`.
- Pastikan `app/api/[[...slug]]/route.ts` hanya memiliki handler `GET`, `POST`, `PUT`, `PATCH`, `DELETE` yang sudah diekspor (cek apakah `POST` sudah diekspor — jika belum/sudah ada, ikuti pola file tersebut).
- Di `middleware.test.ts`, pastikan seluruh test lama tetap hijau setelah penambahan header `Vary`, `Sec-Fetch-Site`, dan `Content-Security-Policy-Report-Only`.

---

## Perintah Verifikasi & Kriteria Selesai
```powershell
npm run tsc
npm run test:run -- middleware.test.ts lib/__tests__/auth.test.ts
npm run build
```
**Kriteria selesai:**
- `middleware.test.ts` memiliki test kasus untuk:
  - `POST /api/users` dengan `Sec-Fetch-Site: cross-site` → HTTP `403`.
  - `POST /api/users` dengan `Sec-Fetch-Site: same-origin` → lolos ke auth check.
  - Webhook `/api/push/notify-kasbon` tanpa `Sec-Fetch-Site` + `x-webhook-secret` → lolos.
  - Halaman `/dashboard` membawa `Reporting-Endpoints` dan `Content-Security-Policy-Report-Only`.
- `POST /api/auth/logout` mengembalikan header `Clear-Site-Data`.
- `POST /api/security/csp-report` merespons `204` tanpa membocorkan query/PII ke log.
