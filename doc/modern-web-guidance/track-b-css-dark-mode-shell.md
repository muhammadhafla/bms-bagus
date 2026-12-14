# Track B — CSS Modern, Dark Mode (`color-scheme`), Typography & Skip Link

## Metadata Eksekusi
- **Workspace:** `c:\project\inventory`
- **Gelombang:** Gelombang 1 (dapat dijalankan paralel bersama Track A dan Track C)
- **Prasyarat:** Tidak ada (langsung mulai dari `main` terkini)

## Aturan Ketat Agen
1. **Hanya edit file dalam daftar File Ownership di bawah.** Dilarang menyentuh komponen form/tabel (`SelectInput.tsx`, `DataTable.tsx`, `Tooltip.tsx`), `next.config.ts`, atau file milik Track A/C.
2. **Dilarang menyentuh `C:\project\bms-database`** atau membuat/menjalankan migrasi SQL.
3. **Jalankan retrieve Modern Web Guidance terlebih dahulu** sebelum menulis kode:
   ```powershell
   $env:DISABLE_TELEMETRY = "1"
   npx.cmd -y modern-web-guidance@latest retrieve "dark-mode,dark-mode-toggle,color,typography,accessibility,respect-os-text-scale"
   ```
4. Setelah selesai memodifikasi kode, jalankan verifikasi lengkap track ini.

---

## File Ownership (Batas Edit Eksklusif Track B)
- `app/globals.css`
- `app/layout.tsx`
- `app/global-error.tsx`
- `components/DarkModeProvider.tsx`
- `components/layout/MainContentWrapper.tsx`
- *(Opsional jika ingin menyempurnakan label/tombol aksesibilitas toggle tema:)*
  - `app/(auth)/login/ThemeToggle.tsx`
  - `components/layout/Sidebar.tsx`
  - `app/(main)/help/components/HelpHeader.tsx`

---

## Langkah Kerja Detail

### 1. Sinkronisasi `<meta name="color-scheme">` & Dark Mode Toggle
Ikuti pola resmi dari guide `dark-mode` dan `dark-mode-toggle`:

1. **`app/layout.tsx` (baris 59–82):**
   - Hapus import `headers` yang tidak terpakai pada baris 6.
   - Tambahkan `<meta name="color-scheme" content="light dark" />` tepat sebelum inline theme `<script>` di dalam `<head>`.
   - Perbarui inline FOUC-prevention script agar:
     - Membaca `localStorage.getItem('theme')`.
     - Jika `'light'` atau `'dark'`, pasang ke `<meta name="color-scheme">` (`content = t`) dan class `<html>`.
     - Jika tidak ada override tersimpan (default sistem), biarkan `<meta name="color-scheme">` bernilai `'light dark'` dan pasang class `'dark'`/`'light'` sesuai `window.matchMedia('(prefers-color-scheme: dark)').matches`.

2. **`components/DarkModeProvider.tsx` (baris 30–65):**
   - Gunakan logika 2-state *smart system fallback*:
     - Ketika `toggleTheme()` dipanggil, tentukan target tema (kebalikan dari tema aktif saat ini).
     - Bandingkan dengan preferensi OS saat ini (`window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'`).
     - Jika target **berbeda** dari sistem: simpan literal `localStorage.setItem('theme', newTheme)` dan set `<meta name="color-scheme">` ke `newTheme`.
     - Jika target **sama** dengan sistem: hapus override `localStorage.removeItem('theme')` dan set `<meta name="color-scheme">` kembali ke `'light dark'` (sehingga pengguna bisa kembali mengikuti perubahan tema OS secara otomatis).
   - **PENTING (Aturan `dark-mode-toggle`):** **JANGAN** menghapus nilai `localStorage` di dalam event listener `matchMedia('change')` ketika OS berubah menyamai nilai tersimpan! Pengecekan sistem hanya boleh dilakukan saat pengguna menekan toggle.
   - Di `useEffect`, selalu sinkronkan `html.classList` (`.light`/`.dark`) sekaligus `meta[name="color-scheme"]`.

3. **`app/global-error.tsx` (baris 45–54 & 85):**
   - Tambahkan `<head><meta name="color-scheme" content="light dark" /></head>` di dalam JSX `<html>` (L85).
   - Pada `useEffect` sinkronisasi tema (L45–54), sinkronkan juga `document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : 'light dark')`.
   - Ini langsung menyelesaikan temuan `legacy-scan` pada `app/global-error.tsx`.

---

### 2. Pembenahan `app/globals.css`
1. **CSS `color-scheme` Mapping:**
   Tambahkan di dalam `@layer base`:
   ```css
   :root {
     color-scheme: light dark;
   }

   :root:has(> head > meta[name='color-scheme'][content='dark']),
   :root.dark {
     color-scheme: dark;
   }

   :root:has(> head > meta[name='color-scheme'][content='light']),
   :root.light {
     color-scheme: light;
   }
   ```
2. **Hormati Skala Teks OS (`respect-os-text-scale` & WCAG 1.4.4):**
   - Hapus `font-size: 16px;` dari `:root` pada baris **142** agar `rem` mengikuti preferensi ukuran font browser/OS pengguna.
   - Pada media query mobile di baris **593–597**, ganti `font-size: 16px;` pada `input, select, textarea` menjadi `font-size: max(16px, 1rem);` (tetap mencegah auto-zoom iOS di bawah 16px sambil menghormati font OS yang lebih besar dari 16px).
3. **Forced Colors Mode & High Contrast (`color` guide):**
   - Perbaiki `.focus-ring:focus-visible` (baris 421–424): ganti `outline: none;` menjadi `outline: 2px solid transparent; outline-offset: 2px;` agar indikator fokus tetap terlihat di Windows Forced Colors Mode saat `box-shadow` diabaikan sistem.
   - Tambahkan blok `@media (prefers-contrast: more)` untuk memperkuat scrollbar (`scrollbar-color: CanvasText Canvas;`) dan kontras border netral.
   - Tambahkan blok `@media (forced-colors: active)` untuk memastikan tombol, input, dan card memiliki batas yang terlihat jelas menggunakan `CanvasText` / `ButtonBorder` / `Highlight`.
4. **Syntax Tailwind v4 Native CSS Variables:**
   - Di `.skeleton-shimmer` (baris 427–445), ganti `theme('colors.neutral.200')`, `theme('colors.neutral.100')`, `theme('colors.neutral.800')`, dan `theme('colors.neutral.700')` menjadi `var(--color-neutral-200)`, `var(--color-neutral-100)`, `var(--color-neutral-800)`, dan `var(--color-neutral-700)`.
5. **Berikan Kejelasan pada Dead `::view-transition-*` (baris 482–515):**
   - *Opsi Rekomendasi (Bersih):* Hapus blok `@keyframes vt-fade-in`, `vt-fade-out`, dan `::view-transition-*` karena View Transitions API belum diaktifkan di Next.js (`startViewTransition` / `experimental.viewTransition` tidak digunakan).
   - *(Alternatif jika produk menginginkan transisi halaman native pada hard-navigation:)* Pertahankan blok tersebut dan tambahkan `@view-transition { navigation: auto; }` di luar media query.

---

### 3. Tambahkan Skip Link (`accessibility` guide)
Di `components/layout/MainContentWrapper.tsx`:
- Tambahkan skip link di elemen paling awal yang dirender komponen (secara visual tersembunyi kecuali saat fokus):
  ```tsx
  <a
    href="#main-content"
    className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[200] focus:rounded-lg focus:bg-brand-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-white"
  >
    Lewati ke konten utama
  </a>
  ```
- Tambahkan `id="main-content"` dan `tabIndex={-1}` pada kedua elemen `<main>` (baris 30 dan baris 34) agar fokus berpindah ke area konten utama saat skip link diaktifkan.

---

## Pitfalls
- **JANGAN** hapus `@custom-variant dark (&:where(.dark, .dark *));` di baris 3 `app/globals.css` — seluruh utility `dark:*` Tailwind bergantung pada baris ini.
- Pertahankan `suppressHydrationWarning` di tag `<html>` (`app/layout.tsx` L58) karena class `.dark`/`.light` disuntikkan oleh inline script sebelum hidrasi React.
- Uji kondisi saat `localStorage` diblokir (mode private/sandbox) agar tidak melempar uncaught exception.

---

## Perintah Verifikasi & Kriteria Selesai
```powershell
npm run tsc
npm run build
npm run test:run -- components/ui/UIPolishVerification.test.tsx hooks/useSidebarState.test.ts
$env:DISABLE_TELEMETRY = "1"
npx.cmd -y modern-web-guidance@latest legacy-scan "c:\project\inventory\app\global-error.tsx" --json
```
**Kriteria selesai:**
- `legacy-scan` pada `app/global-error.tsx` menghasilkan **0 findings**.
- `npm run tsc` dan `npm run build` lulus tanpa error/warning Tailwind.
- Inspeksi DevTools pada `:root` menunjukkan `color-scheme` berubah dinamis (`light dark`, `light`, `dark`) selaras dengan `<meta name="color-scheme">`.
- Tekan `Tab` di halaman dashboard menampilkan skip link "Lewati ke konten utama" yang dapat membawa fokus ke `<main id="main-content">`.
