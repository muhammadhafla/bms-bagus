# Track D — Performa Daftar Besar (`content-visibility` & `scheduler.yield()`)

## Metadata Eksekusi
- **Workspace:** `c:\project\inventory`
- **Gelombang:** Gelombang 2 (dapat dijalankan paralel bersama Track E dan Track F **setelah** Gelombang 1 di-merge & lolos Gate 1)
- **Prasyarat:** Track A sudah di-merge ke `main` (karena `app/(main)/inventory/stock-opname/[id]/page.tsx` dimodifikasi Track A di Gelombang 1)

## Aturan Ketat Agen
1. **Hanya edit file dalam daftar File Ownership di bawah.** Dilarang menyentuh `middleware.ts`, `next.config.ts`, `Modal.tsx`, `ConfirmDialog.tsx`, `DropdownMenu.tsx`, atau file milik Track E/F.
2. **Dilarang menyentuh `C:\project\bms-database`** atau membuat/menjalankan migrasi SQL.
3. **Jalankan retrieve Modern Web Guidance terlebih dahulu** sebelum menulis kode:
   ```powershell
   $env:DISABLE_TELEMETRY = "1"
   npx.cmd -y modern-web-guidance@latest retrieve "performance,defer-rendering-heavy-content,break-up-long-tasks,interactions-in-complex-layouts"
   ```
4. Setelah selesai memodifikasi kode, jalankan verifikasi lengkap track ini.

---

## File Ownership (Batas Edit Eksklusif Track D)
- **File baru:**
  - `lib/utils/yieldToMain.ts`
  - `lib/utils/yieldToMain.test.ts`
- **File yang dimodifikasi:**
  - `components/inventory/table/InventoryDesktopTable.tsx`
  - `components/inventory/table/InventoryMobileCards.tsx`
  - `components/transactions/TransactionHistoryTable.tsx`
  - `app/(main)/inventory/stock-opname/[id]/page.tsx` *(loop pemrosesan/simpan batch & rendering baris panjang)*

---

## Langkah Kerja Detail

### 1. Buat Utility `lib/utils/yieldToMain.ts` (+ Unit Test)
Ikuti panduan `break-up-long-tasks`:
- Ekspor fungsi `yieldToMain(): Promise<void>`:
  - Jika `typeof globalThis !== 'undefined' && 'scheduler' in globalThis && typeof (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler?.yield === 'function'`, panggil `return (globalThis as unknown as { scheduler: { yield: () => Promise<void> } }).scheduler.yield();`.
  - Fallback ke `return new Promise((resolve) => setTimeout(resolve, 0));`.
- Ekspor juga helper `processInChunks<T, R>(items: readonly T[], mapper: (item: T, index: number) => R, options?: { chunkSize?: number; timeBudgetMs?: number }): Promise<R[]>` yang melakukan iterasi bertahap dan memanggil `await yieldToMain()` setiap `chunkSize` (default `50`) atau setiap melebihi `timeBudgetMs` (default `16` ms via `performance.now()`).
- Buat `lib/utils/yieldToMain.test.ts` yang menguji kedua jalur:
  1. Ketika `globalThis.scheduler.yield` tersedia, fungsi memanggilnya.
  2. Ketika `scheduler` tidak tersedia, fungsi fallback ke `setTimeout(..., 0)` dan tetap menyelesaikan semua item secara berurutan.

### 2. Terapkan `content-visibility: auto` pada Daftar Below-the-Fold
Ikuti aturan panduan `defer-rendering-heavy-content` dan `performance`:
- **Aturan Wajib:**
  - **SELALU** pasangkan `content-visibility: auto` dengan `contain-intrinsic-size` / `contain-intrinsic-block-size` menggunakan keyword `auto` dan satuan relatif konten (`rem`/`lh`), mis. `[content-visibility:auto] [contain-intrinsic-block-size:auto_7.5rem]`.
  - **JANGAN** terapkan pada **10–15 item pertama** (*above-the-fold*) karena memberi overhead containment pada elemen yang langsung terlihat.
  - **JANGAN** terapkan pada baris/kartu yang memiliki menu dropdown `position: absolute` yang keluar dari batas baris (containment akan memotong overflow).

Terapkan pada:
1. **`components/inventory/table/InventoryMobileCards.tsx` (baris 26–37):**
   - Pada item dengan `index >= 12`, tambahkan class `[content-visibility:auto] [contain-intrinsic-block-size:auto_7.5rem]`.
2. **`components/inventory/table/InventoryDesktopTable.tsx` (baris 30–91):**
   - Tambahkan `tabIndex={0}`, `role="region"`, `aria-label="Tabel daftar inventory"` pada wrapper scroll `.overflow-auto` (L30), dan `scope="col"` pada semua `<th>` (L34–L76).
   - Cek apakah baris `<tr>` memiliki popover/dropdown `position: absolute` di dalamnya; jika aman (aksi membuka slide-over via klik), terapkan `[content-visibility:auto] [contain-intrinsic-block-size:auto_3.5rem]` untuk baris dengan `index >= 15`.
3. **`components/transactions/TransactionHistoryTable.tsx`:**
   - Periksa isi komponen terlebih dahulu; terapkan pola `content-visibility: auto` + `contain-intrinsic-block-size` yang sama untuk baris/kartu di luar viewport awal (`index >= 15`) pada elemen yang tidak memotong menu absolut.

### 3. Pecah Long Task pada `app/(main)/inventory/stock-opname/[id]/page.tsx`
- Periksa fungsi penyimpanan massal / normalisasi item opname (sekitar baris 270–350 serta loop pemrosesan item hasil filter/import jika ada).
- Gunakan `await yieldToMain()` di antara batch pembaruan / normalisasi item besar (atau per `50` item jika memproses array ratusan–ribuan item di main thread) agar indikator progres (`Menyimpan (current/total)...`) dan tombol batal/interaksi user tidak membeku (memperbaiki INP).

---

## Pitfalls
- Jika `<tr>` dengan `content-visibility: auto` merender `display: table-row`, dukungan `content-visibility` pada `table-row` di sebagian browser berbeda dengan blok/flex/grid — verifikasi perilaku di Chromium & pastikan layout tabel (`<table>`) tidak pecah atau kolom bergeser (*column alignment mismatch*); jika `<tr>` bermasalah di browser target, fokuskan `content-visibility: auto` pada mobile cards (`div`/`button`) dan container grup/section.
- Jangan mengganggu `structuredClone(...)` yang sudah dikerjakan oleh Track A di `stock-opname/[id]/page.tsx`.

---

## Perintah Verifikasi & Kriteria Selesai
```powershell
npm run tsc
npm run test:run -- lib/utils/yieldToMain.test.ts app/(main)/inventory/stock-opname/[id]/page.test.tsx
npm run build
```
**Kriteria selesai:**
- `yieldToMain.test.ts` dan `stock-opname/[id]/page.test.tsx` lulus 100%.
- `npm run tsc` dan `npm run build` lulus.
- Pengujian manual di daftar inventory/riwayat transaksi besar menunjukkan tabel tetap rapi (kolom tidak bergeser) dan scrolling/filtering tetap responsif.
