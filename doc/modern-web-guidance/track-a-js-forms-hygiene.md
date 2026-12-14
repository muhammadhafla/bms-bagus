# Track A — JS Modern, Form Autofill/IME (`legacy-scan`), & Utility Hygiene

## Metadata Eksekusi
- **Workspace:** `c:\project\inventory`
- **Gelombang:** Gelombang 1 (dapat dijalankan paralel bersama Track B dan Track C)
- **Prasyarat:** Tidak ada (langsung mulai dari `main` terkini)

## Aturan Ketat Agen
1. **Hanya edit file dalam daftar File Ownership di bawah.** Dilarang menyentuh `app/globals.css`, `app/layout.tsx`, `next.config.ts`, `middleware.ts`, atau komponen UI lain milik Track B/C.
2. **Dilarang menyentuh `C:\project\bms-database`** atau membuat/menjalankan migrasi SQL.
3. **Jalankan retrieve Modern Web Guidance terlebih dahulu** sebelum menulis kode:
   ```powershell
   $env:DISABLE_TELEMETRY = "1"
   npx.cmd -y modern-web-guidance@latest retrieve "js,ime-safe-enter-submit,autofill-sign-up-form,privacy,optimize-image-priority"
   ```
4. Setelah selesai memodifikasi kode, jalankan verifikasi lengkap track ini (dan `graphify update .` jika bekerja langsung di workspace utama).

---

## File Ownership (Batas Edit Eksklusif Track A)
- `app/(main)/inventory/stock-opname/[id]/page.tsx` *(HANYA 4 baris `JSON.parse(JSON.stringify(...))`)*
- `app/(main)/profile/page.tsx`
- `app/(main)/users/EditUserModal.tsx`
- `app/(main)/purchasing/NewItemDialog.tsx`
- `components/promo/PromoEditor.tsx`
- `components/purchasing/PercentInput.tsx`
- `components/purchasing/PurchasingBulkActionBar.tsx`
- `components/warehouse/TransferBulkActionBar.tsx`
- `app/(main)/analytics/tabs/ProfitReportTab.tsx`
- `app/(main)/analytics/tabs/SalesReportTab.tsx`
- `app/(main)/transactions/return/_components/SupplierReturnSearch.tsx`
- `app/api/_handlers/pos/ota.ts`
- `components/analytics/CategoryPieChart.tsx`
- `components/inventory/table/InventorySlideOverModal.tsx`
- `app/(main)/transactions/return/_hooks/useReturnCart.ts`
- `lib/utils/file-share.ts`
- `components/ui/ResponsivePanel.tsx`
- `app/(auth)/login/page.tsx`
- `package.json` *(hanya bagian `browserslist`)*
- `tsconfig.json` *(hanya `compilerOptions.target`)*

---

## Langkah Kerja Detail

### 1. Ganti Deep Clone Legacy ke `structuredClone()`
Pada `app/(main)/inventory/stock-opname/[id]/page.tsx`:
- Ganti 4 pemanggilan `JSON.parse(JSON.stringify(...))` pada baris **135, 198, 280, dan 295** menjadi `structuredClone(...)`:
  - `setOriginalItems(structuredClone(itemsResult.data));` (L135 & L198)
  - `setOriginalItems(structuredClone(normalizedItems));` (L280)
  - `setItems(structuredClone(originalItems));` (L295)
- Pastikan tidak mengubah struktur/baris lain di file tersebut karena Track D akan menyentuh loop simpan di Gelombang 2.

### 2. Perbaiki Atribut Autofill Password Baru (`autoComplete="new-password"`)
- Di `app/(main)/profile/page.tsx` (sekitar baris 277–299):
  - Tambahkan `autoComplete="new-password"` pada input **Password Baru** (L277) dan **Konfirmasi Password Baru** (L292).
- Di `app/(main)/users/EditUserModal.tsx` (sekitar baris 295–303):
  - Tambahkan `autoComplete="new-password"` pada input **Ganti Password** (L295) agar browser password manager tidak salah mengisi password akun admin yang sedang login.

### 3. Tambahkan Guard IME Composition pada 7 Handler `Enter`
Tambahkan pengecekan `if (e.nativeEvent.isComposing || e.keyCode === 229) return;` sebelum memproses aksi `e.key === 'Enter'` pada 7 lokasi terverifikasi berikut:
1. `app/(main)/purchasing/NewItemDialog.tsx` (sekitar baris 148)
2. `components/promo/PromoEditor.tsx` (sekitar baris 522 dan baris 620)
3. `components/purchasing/PercentInput.tsx` (sekitar baris 95)
4. `components/purchasing/PurchasingBulkActionBar.tsx` (sekitar baris 98)
5. `components/warehouse/TransferBulkActionBar.tsx` (sekitar baris 174 dan baris 217)

> **Catatan Penting:** **JANGAN** mengubah `hooks/useHardwareBarcodeScanner.ts`. File tersebut adalah global *keyboard-wedge listener* untuk scanner barcode USB/Bluetooth (`<60ms` interval) dan sudah terverifikasi sebagai *false positive*.

### 4. Modernisasi Metode Array (ES2023) & Grouping (ES2024)
1. **Perbarui target compiler & browser:**
   - Di `package.json` (`browserslist`, baris 84–91), perbarui ke Baseline modern yang mendukung ES2023/ES2024:
     ```json
     "browserslist": [
       "chrome >= 117",
       "firefox >= 119",
       "safari >= 17.4",
       "edge >= 117",
       "not IE 11",
       "not dead"
     ]
     ```
   - Di `tsconfig.json` (`compilerOptions.target`, baris 20), perbarui `"ES2022"` menjadi `"ES2024"`.
   *(Jika ada kebijakan proyek yang masih mewajibkan Safari < 17.4, tahan `Object.groupBy()` pada langkah 4 di bawah dan gunakan target `"ES2023"` + Safari 16+).*
2. **Ganti `[...arr].reverse()` menjadi `arr.toReversed()`:**
   - `app/(main)/analytics/tabs/ProfitReportTab.tsx` (sekitar baris 147): `return source.toReversed();`
   - `app/(main)/analytics/tabs/SalesReportTab.tsx` (sekitar baris 106): `return source.toReversed();`
3. **Ganti `[...arr].sort(...)` menjadi `arr.toSorted(...)`:**
   - `app/(main)/transactions/return/_components/SupplierReturnSearch.tsx` (sekitar baris 96): `const sorted = filtered.toSorted(...)`
   - `app/api/_handlers/pos/ota.ts` (sekitar baris 244): `const sortedLinux = linuxAssets.toSorted(...)`
   - `components/analytics/CategoryPieChart.tsx` (sekitar baris 33): `const sorted = data.toSorted(...)`
   - `components/inventory/table/InventorySlideOverModal.tsx` (sekitar baris 223): `options={kategoriList.toSorted().map(...)}`
4. **Ganti loop grouping manual menjadi `Object.groupBy()`:**
   - `app/(main)/transactions/return/_hooks/useReturnCart.ts` (sekitar baris 123–132):
     Ganti loop `for (const item of rawList)` menjadi `const groups = Object.groupBy(rawList, (item) => item.inventory_id);`.
     Pastikan aman di TypeScript strict: `const batchList = [...(groups[invId] ?? [])];` (karena tipe return `Object.groupBy` adalah `Partial<Record<string, AvailableReturnItem[]>>`).

### 5. Utility & LCP Image Hygiene
1. **`lib/utils/file-share.ts` (baris 27–41):**
   - Hapus UA regex sniffing `/Android|webOS|iPhone.../i.test(navigator.userAgent)`.
   - Gunakan feature detection langsung (`if (typeof navigator !== 'undefined' && typeof navigator.canShare === 'function')`), lalu opsional batasi hanya untuk perangkat sentuh via `window.matchMedia('(pointer: coarse)').matches` jika UX desktop tetap diinginkan mengunduh file langsung.
2. **`components/ui/ResponsivePanel.tsx` (baris 25–34):**
   - Hapus `useState` + `window.addEventListener('resize', ...)`.
   - Gunakan `const isDesktop = useMediaQuery('(min-width: 1024px)');` dari `@/hooks/useMediaQuery` dan turunkan `direction = isDesktop ? 'right' : 'bottom'`.
3. **`app/(auth)/login/page.tsx` (baris 1 & 32–36):**
   - Hapus import `Image` dari `'next/image'` yang tidak terpakai.
   - Tambahkan atribut eksplisit `width={96} height={96} fetchPriority="high"` pada `<img src="/images/logo.svg" alt="BMS Bagus" ... />`.

---

## Pitfalls
- `Object.groupBy()` menghasilkan objek dengan `null` prototype — jangan memanggil `groups.hasOwnProperty(...)`; gunakan `Object.keys(groups)` atau `Object.entries(groups)`.
- Pada handler React `onKeyDown={(e) => ...}`, `isComposing` berada di `e.nativeEvent.isComposing` (bukan langsung di `e` SyntheticEvent pada tipe React lama/tertentu), sedangkan `e.keyCode === 229` tersedia langsung di `e`. Cek keduanya (`e.nativeEvent.isComposing || e.keyCode === 229`).
- Pastikan test `stock-opname/[id]/page.test.tsx` dan `return-flow.test.ts` di Vitest (`jsdom` + Node 20+) mendukung `structuredClone`, `toSorted`, `toReversed`, dan `Object.groupBy`.

---

## Perintah Verifikasi & Kriteria Selesai
```powershell
npm run tsc
npm run test:run -- app/(main)/inventory/stock-opname/[id]/page.test.tsx app/(main)/transactions/return/__tests__/return-flow.test.ts
$env:DISABLE_TELEMETRY = "1"
npx.cmd -y modern-web-guidance@latest legacy-scan "c:\project\inventory" --json
```
**Kriteria selesai:**
- `npm run tsc` lulus tanpa error.
- Seluruh unit test terkait lulus.
- `legacy-scan` hanya menyisakan temuan `dark-mode-toggle` (ditangani Track B) dan 1 *false positive* `hooks/useHardwareBarcodeScanner.ts`.
