# Track C — UI Primitives A11y, Tooltip WCAG 1.4.13 & Security Header Low-Risk

## Metadata Eksekusi
- **Workspace:** `c:\project\inventory`
- **Gelombang:** Gelombang 1 (dapat dijalankan paralel bersama Track A dan Track B)
- **Prasyarat:** Tidak ada (langsung mulai dari `main` terkini)

## Aturan Ketat Agen
1. **Hanya edit file dalam daftar File Ownership di bawah.** Dilarang mengedit `app/globals.css`, `app/layout.tsx`, `middleware.ts`, `Modal.tsx`, `DropdownMenu.tsx`, atau file milik Track A/B.
2. **Dilarang menyentuh `C:\project\bms-database`** atau membuat/menjalankan migrasi SQL.
3. **Jalankan retrieve Modern Web Guidance terlebih dahulu** sebelum menulis kode:
   ```powershell
   $env:DISABLE_TELEMETRY = "1"
   npx.cmd -y modern-web-guidance@latest retrieve "tooltip,responsive-table,forms,accessibility,security"
   ```
4. Setelah selesai memodifikasi kode, jalankan verifikasi lengkap track ini.

---

## File Ownership (Batas Edit Eksklusif Track C)
- `components/ui/Tooltip.tsx`
- `components/ui/SelectInput.tsx`
- `components/ui/TextInput.tsx`
- `components/ui/TextareaInput.tsx`
- `components/ui/ConfirmDialog.tsx`
- `components/ui/DataTable/DataTable.tsx`
- `next.config.ts`
- File test:
  - `components/ui/DataTable.accessibility.test.tsx`
  - `components/ui/__tests__/Primitives.a11y.test.tsx`
  - *(Boleh membuat test baru: `components/ui/Tooltip.accessibility.test.tsx`)*

---

## Langkah Kerja Detail

### 1. Refactor `components/ui/Tooltip.tsx` agar Patuh WCAG 1.4.13 & ARIA
Saat ini `Tooltip.tsx` melanggar WCAG 1.4.13 (*Content on Hover or Focus*) karena memakai `pointer-events-none`, tidak bisa ditutup dengan `Escape`, tidak memiliki `role="tooltip"`, dan tidak terhubung via `aria-describedby`.

Lakukan perbaikan berikut:
1. **ARIA Relationship (`role="tooltip"` + `aria-describedby`):**
   - Gunakan `const tooltipId = useId();`.
   - Tambahkan `id={tooltipId}` dan `role="tooltip"` pada panel tooltip (baik mode non-portal maupun portal).
   - Hubungkan `aria-describedby` ke elemen pemicu: jika `children` adalah valid React element (`React.isValidElement(children)`), clone element untuk menggabungkan `aria-describedby` (hanya saat `show === true` dan pertahankan `aria-describedby` bawaan child bila sudah ada); jika bukan single element, pasang pada wrapper/span yang sesuai.
2. **Dismissible dengan `Escape`:**
   - Daftarkan `keydown` listener saat `show === true`: bila `e.key === 'Escape'`, langsung tutup tooltip (`setShow(false)`) tanpa memindahkan fokus.
3. **Hoverable:**
   - Hapus `pointer-events-none` pada panel tooltip.
   - Tambahkan timer delay penutupan singkat (mis. `120ms`) pada `onMouseLeave` trigger, dan batalkan timer tersebut pada `onMouseEnter` panel tooltip (serta tutup saat `onMouseLeave` panel tooltip), sehingga pengguna dengan pembesar layar (*magnifier*) dapat memindahkan kursor ke atas teks tooltip tanpa membuatnya menghilang.
   - Bersihkan timeout saat unmount.
4. **Viewport-Aware Flipping (untuk `usePortal`):**
   - Pada `updateCoords()`, cek apakah panel berisiko keluar batas `window.innerWidth` / `window.innerHeight` dan balik posisi (`top` ↔ `bottom`, `left` ↔ `right`) bila perlu agar tooltip tidak terpotong di tepi layar.

### 2. Perbaiki Bug ARIA & Live Error di `components/ui/SelectInput.tsx`
1. **Pindahkan `aria-invalid` ke elemen yang terlihat/fokus:**
   - Hapus `aria-invalid={!!error}` dari `<input type="hidden">` (baris 245) karena input `hidden` diabaikan oleh assistive technology.
   - Pasang `aria-invalid={!!error}` pada trigger `<button>` utama (baris 250–266).
2. **Tambahkan `role="option"` & `aria-selected` pada Desktop Listbox (baris 411–485):**
   - Versi mobile drawer (L569–L596) sudah memiliki `role="option"` dan `aria-selected`, tetapi versi desktop belum.
   - Pada tombol opsi kosong (L419–L432) dan tombol opsi hasil filter (L442–L484) di desktop popover, tambahkan `role="option"` dan `aria-selected={!value}` / `aria-selected={isSelected}` serta `id` unik per opsi bila diperlukan untuk `aria-activedescendant`.
3. **Live Announcement untuk Error:**
   - Pada `<p id={`${inputId}-error`}>` (baris 649), tambahkan `role="alert"` (atau `aria-live="polite" aria-atomic="true"`).

### 3. Live Error Announcement pada `TextInput.tsx` & `TextareaInput.tsx`
- Di `components/ui/TextInput.tsx` (baris 81–88): tambahkan `role="alert"` pada elemen `<p id={`${inputId}-error`}>`.
- Di `components/ui/TextareaInput.tsx` (baris 66–73): tambahkan `role="alert"` pada elemen `<p id={`${inputId}-error`}>`.

### 4. Hapus Duplikat ID di `components/ui/ConfirmDialog.tsx`
- Import `useId` dari `'react'`.
- Buat `const titleId = useId();` dan `const descId = useId();`.
- Ganti hardcoded `aria-labelledby="dialog-title"` (baris 62) dan `id="dialog-title"` (baris 98) menggunakan `titleId`.
- Tambahkan `aria-describedby={descId}` pada container `role="dialog"` (baris 60–63) dan pasang `id={descId}` pada `<p>` pesan (baris 103).
- *(Catatan: Track F akan memigrasi komponen ini ke native `<dialog>` di Gelombang 2; di Gelombang 1 cukup bereskan ID & ARIA terlebih dahulu).*

### 5. Tingkatkan Aksesibilitas `components/ui/DataTable/DataTable.tsx`
1. Tambahkan prop opsional `caption?: string;` dan `ariaLabel?: string;` di `DataTableProps<T>`.
2. Pada wrapper scroll `.overflow-x-auto` (baris 137–139):
   - Tambahkan `tabIndex={0}`, `role="region"`, dan `aria-label={ariaLabel || caption || 'Tabel data'}` agar pengguna keyboard-only dapat menggulir tabel secara horizontal.
   - Jika `caption` diisi, render `<caption className="sr-only">{caption}</caption>` di dalam `<table>`.
3. Tambahkan `scope="col"` pada setiap `<th>` di `<thead>` (baris 144).

### 6. Security Header Low-Risk di `next.config.ts`
Pada fungsi `headers()` di `next.config.ts` (baris 40–81):
1. Tambahkan direktif berikut ke `cspHeader`:
   - `frame-ancestors 'none';` (berpasangan dengan `X-Frame-Options: DENY` yang sudah ada)
   - `form-action 'self';`
2. Tambahkan dua header isolasi *low-risk* pada `source: '/:path*'`:
   ```ts
   {
     key: 'Cross-Origin-Opener-Policy',
     value: 'same-origin-allow-popups',
   },
   {
     key: 'Cross-Origin-Resource-Policy',
     value: 'same-origin',
   },
   ```
3. **JANGAN** mengubah `script-src`, menambahkan `COEP`, atau memblokir domain Supabase/Vercel yang sudah dikonfigurasi (CSP nonce + reporting akan ditangani Track E di Gelombang 2).

---

## Pitfalls
- Di `Tooltip.tsx`, berhati-hati bila `children` berisi string/fragment/komponen yang tidak meneruskan props DOM; cek `React.isValidElement(children)` dan tangani gracefully (bisa bungkus atau teruskan `aria-describedby` pada wrapper focusable jika child bukan element valid).
- Pastikan seluruh test aksesibilitas `SelectInput`, `DataTable`, dan `Primitives` yang sudah ada tidak patah oleh perubahan role/atribut.
- Pada `next.config.ts`, pastikan `Cross-Origin-Resource-Policy: same-origin` hanya diterapkan pada route app ini (tidak memblokir gambar dari `*.supabase.co` yang dimuat sebagai subresource oleh halaman ini).

---

## Perintah Verifikasi & Kriteria Selesai
```powershell
npm run tsc
npm run test:run -- components/ui/DataTable.accessibility.test.tsx components/ui/__tests__/Primitives.a11y.test.tsx components/ui/Tooltip.accessibility.test.tsx
npm run build
```
**Kriteria selesai:**
- `npm run tsc` dan `npm run build` lulus.
- Semua unit test & accessibility test hijau (termasuk test baru untuk `Tooltip` yang memverifikasi: `role="tooltip"`, `aria-describedby`, penutupan via `Escape`, dan tetap terbuka saat pointer berpindah ke panel tooltip).
- Response header dari build lokal memuat `frame-ancestors 'none'`, `form-action 'self'`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, dan `Cross-Origin-Resource-Policy: same-origin`.
