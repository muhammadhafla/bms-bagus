# Modern Web Guidance — Rencana Eksekusi Paralel (`inventory`)

Dokumen ini memetakan seluruh perbaikan hasil audit **Modern Web Guidance** (`modern-web-guidance@latest`) ke dalam **6 track independen dalam 2 gelombang paralel**, agar dapat diteruskan dan dijalankan oleh agen-agen terpisah tanpa konflik *merge* atau tumpang tindih file.

- **Workspace target:** `c:\project\inventory`
- **Database rule:** Proyek ini tidak mengubah skema database. **DILARANG** menyentuh `C:\project\bms-database` atau menjalankan migrasi SQL apa pun.

---

## Ringkasan Gelombang & Urutan Eksekusi

| Gelombang | Track Paralel | Fokus Utama | Syarat Mulai |
| :---: | :--- | :--- | :--- |
| **Gelombang 1** | [Track A](file:///c:/project/inventory/doc/modern-web-guidance/track-a-js-forms-hygiene.md), [Track B](file:///c:/project/inventory/doc/modern-web-guidance/track-b-css-dark-mode-shell.md), [Track C](file:///c:/project/inventory/doc/modern-web-guidance/track-c-ui-a11y-security-low-risk.md) | JS modern (`legacy-scan`), Forms IME/autofill, CSS & Dark Mode `color-scheme`, UI Primitives A11y, Tooltip WCAG 1.4.13, Header Keamanan Low-Risk | Dapat dijalankan **bersamaan sekarang** (branch/worktree terpisah) |
| **Gelombang 2** | [Track D](file:///c:/project/inventory/doc/modern-web-guidance/track-d-performance-inp.md), [Track E](file:///c:/project/inventory/doc/modern-web-guidance/track-e-security-hardening.md), [Track F](file:///c:/project/inventory/doc/modern-web-guidance/track-f-native-overlays.md) | Performa daftar besar (`content-visibility`, `scheduler.yield()`), Security Hardening lanjutan (CSP Report-Only, Fetch Metadata, Logout Hygiene), Migrasi Native Overlays (`<dialog>`, Popover, Anchor Positioning) | Dijalankan **bersamaan setelah Gelombang 1 di-merge & lolos Gate 1** |

---

## Matriks Kepemilikan File (Zero Overlap)

### Gelombang 1
- **Track A ([track-a-js-forms-hygiene.md](file:///c:/project/inventory/doc/modern-web-guidance/track-a-js-forms-hygiene.md)):**
  - `app/(main)/inventory/stock-opname/[id]/page.tsx` *(hanya 4 baris `JSON.parse(JSON.stringify(...))`)*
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
  - `package.json` *(hanya `browserslist`)* & `tsconfig.json` *(hanya `compilerOptions.target`)*
- **Track B ([track-b-css-dark-mode-shell.md](file:///c:/project/inventory/doc/modern-web-guidance/track-b-css-dark-mode-shell.md)):**
  - `app/globals.css`
  - `app/layout.tsx`
  - `app/global-error.tsx`
  - `components/DarkModeProvider.tsx`
  - `components/layout/MainContentWrapper.tsx`
  - *(Opsional jika expose kontrol/label tema: `app/(auth)/login/ThemeToggle.tsx`, `components/layout/Sidebar.tsx`, `app/(main)/help/components/HelpHeader.tsx`)*
- **Track C ([track-c-ui-a11y-security-low-risk.md](file:///c:/project/inventory/doc/modern-web-guidance/track-c-ui-a11y-security-low-risk.md)):**
  - `components/ui/Tooltip.tsx`
  - `components/ui/SelectInput.tsx`
  - `components/ui/TextInput.tsx`
  - `components/ui/TextareaInput.tsx`
  - `components/ui/ConfirmDialog.tsx`
  - `components/ui/DataTable/DataTable.tsx`
  - `next.config.ts`
  - Test terkait: `components/ui/DataTable.accessibility.test.tsx`, `components/ui/__tests__/Primitives.a11y.test.tsx`, serta test baru untuk `Tooltip`

### Gelombang 2
- **Track D ([track-d-performance-inp.md](file:///c:/project/inventory/doc/modern-web-guidance/track-d-performance-inp.md)):**
  - `lib/utils/yieldToMain.ts` & `lib/utils/yieldToMain.test.ts` *(file baru)*
  - `components/inventory/table/InventoryDesktopTable.tsx`
  - `components/inventory/table/InventoryMobileCards.tsx`
  - `components/transactions/TransactionHistoryTable.tsx`
  - `app/(main)/inventory/stock-opname/[id]/page.tsx` *(loop simpan/normalisasi & rendering baris)*
- **Track E ([track-e-security-hardening.md](file:///c:/project/inventory/doc/modern-web-guidance/track-e-security-hardening.md)):**
  - `middleware.ts` & `middleware.test.ts`
  - `app/api/[[...slug]]/route.ts`
  - `app/api/_handlers/security/csp-report.ts` & `app/api/_handlers/auth/logout.ts` *(file baru)*
  - `lib/auth.ts` *(hanya fungsi `signOut`)*
  - `next.config.ts` *(penambahan header pelaporan bila tidak ditaruh di middleware)*
- **Track F ([track-f-native-overlays.md](file:///c:/project/inventory/doc/modern-web-guidance/track-f-native-overlays.md)):**
  - `components/ui/ConfirmDialog.tsx`
  - `components/ui/Modal.tsx` *(cabang desktop; mobile `vaul` drawer dipertahankan)*
  - `components/ui/DropdownMenu/DropdownMenu.tsx`
  - `components/ui/DateRangePicker.tsx`
  - `components/ui/MonthPicker.tsx`
  - `components/ui/overlays.css` *(file CSS baru khusus top-layer/anchor positioning)*
  - Test terkait: `components/ui/Modal.accessibility.test.tsx`, `components/ui/DateRangePicker.accessibility.test.tsx`, `components/ui/MonthPicker.accessibility.test.tsx`

---

## Aturan Bersama untuk Setiap Agen

1. **Batas Kepemilikan File Ketat:** Dilarang mengedit file di luar daftar **File Ownership** track masing-masing. Jika menemukan masalah di file milik track lain, catat saja di laporan akhir.
2. **Wajib Retrieve Panduan Resmi Terlebih Dahulu:** Sebelum mulai mengedit, jalankan perintah `npx.cmd -y modern-web-guidance@latest retrieve "..."` yang tercantum di file track masing-masing (set `$env:DISABLE_TELEMETRY = "1"`).
3. **Database & Keamanan:** Jangan mengubah skema Supabase atau menyentuh `C:\project\bms-database`. Jangan menambahkan secret/token ke kode sumber.
4. **Update Knowledge Graph:** Setelah memodifikasi file kode, jalankan `graphify update .` di `c:\project\inventory` (jika tidak konflik antar-branch; atau jalankan sekali saat merge di main).

---

## Gate Verifikasi Antar-Gelombang

### Gate 1 (Setelah Merge Track A + B + C)
```powershell
npm run tsc
npm run build
npm run test:run
npm run test:e2e
$env:DISABLE_TELEMETRY = "1"; npx.cmd -y modern-web-guidance@latest legacy-scan "c:\project\inventory" --json
```
Target Gate 1:
- `tsc`, `build`, seluruh unit test (`test:run`), dan seluruh Playwright E2E (`test:e2e`) **lulus 100%**.
- `legacy-scan` hanya menyisakan `hooks/useHardwareBarcodeScanner.ts` (1 *false positive* keyboard-wedge scanner yang terverifikasi).

### Final Gate (Setelah Merge Track D + E + F)
```powershell
npm run tsc
npm run lint
npm run build
npm run test:run
npm run test:e2e
graphify update .
```
