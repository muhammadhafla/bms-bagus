# Track F — Migrasi Native Overlays (`<dialog>`, Popover API & CSS Anchor Positioning)

## Metadata Eksekusi
- **Workspace:** `c:\project\inventory`
- **Gelombang:** Gelombang 2 (dapat dijalankan paralel bersama Track D dan Track E **setelah** Gelombang 1 di-merge & lolos Gate 1)
- **Prasyarat:** Track C sudah di-merge ke `main` (perbaikan ID/ARIA di `ConfirmDialog.tsx` sudah masuk)

## Aturan Ketat Agen
1. **Hanya edit file dalam daftar File Ownership di bawah.** Dilarang menyentuh `app/globals.css` (taruh CSS khusus top-layer/anchor di `components/ui/overlays.css` agar tidak bentrok dengan track lain), `middleware.ts`, `next.config.ts`, atau `Tooltip.tsx`/`SelectInput.tsx` kecuali dikoordinasikan setelahnya.
2. **Dilarang menyentuh `C:\project\bms-database`** atau membuat/menjalankan migrasi SQL.
3. **Jalankan retrieve Modern Web Guidance terlebih dahulu** sebelum menulis kode:
   ```powershell
   $env:DISABLE_TELEMETRY = "1"
   npx.cmd -y modern-web-guidance@latest retrieve "dialog,light-dismiss-a-dialog,prevent-page-scroll-under-modal-dialog,animate-to-from-top-layer,viewport-aware-dropdowns"
   ```
4. Setelah selesai memodifikasi kode, jalankan verifikasi lengkap termasuk **Playwright E2E penuh**.

---

## File Ownership (Batas Edit Eksklusif Track F)
- **File CSS baru:** `components/ui/overlays.css` *(diimpor oleh komponen di bawah)*
- `components/ui/ConfirmDialog.tsx`
- `components/ui/Modal.tsx` *(cabang desktop; mobile `vaul` `Drawer.Root` tetap dipertahankan)*
- `components/ui/DropdownMenu/DropdownMenu.tsx`
- `components/ui/DateRangePicker.tsx`
- `components/ui/MonthPicker.tsx`
- File test:
  - `components/ui/Modal.accessibility.test.tsx`
  - `components/ui/DateRangePicker.accessibility.test.tsx`
  - `components/ui/MonthPicker.accessibility.test.tsx`

---

## Langkah Kerja Detail

### 1. Siapkan `components/ui/overlays.css`
Buat stylesheet terisolasi untuk aturan top-layer `<dialog>` dan CSS Anchor Positioning sesuai panduan `dialog` dan `viewport-aware-dropdowns`:
```css
/* Scroll containment agar halaman di belakang modal tidak ikut ter-scroll */
dialog.mwg-dialog:modal {
  overscroll-behavior: contain;
}

dialog.mwg-dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background-color: rgb(0 0 0 / 0.5);
}

/* Native top-layer dropdown / popover positioning dengan @supports guard */
@supports (position-area: block-end) {
  [popover].mwg-anchored-popover {
    inset: auto;
    margin: 0;
    position-area: block-end span-inline-end;
    position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
  }

  [popover].mwg-anchored-popover[data-align='right'] {
    position-area: block-end span-inline-start;
  }
}
```
*(Sesuaikan styling animasi `@starting-style` / `transition-behavior: allow-discrete` jika ingin animasi masuk/keluar yang halus pada top-layer).*

### 2. Migrasi `ConfirmDialog.tsx` & `Modal.tsx` (Desktop) ke Native `<dialog>`
Ikuti panduan `dialog`, `light-dismiss-a-dialog`, dan `prevent-page-scroll-under-modal-dialog`:
1. **Gunakan `<dialog>` native:**
   - Ganti `<Portal>` + `<div role="dialog" aria-modal="true">` menjadi:
     ```tsx
     <dialog
       ref={dialogRef}
       aria-labelledby={title ? titleId : undefined}
       aria-describedby={descId} // pada ConfirmDialog
       {...({ closedby: 'any' } as Record<string, string>)}
       className="mwg-dialog ..."
     >
     ```
   - **JANGAN** tambahkan `role="dialog"`, `aria-modal="true"`, `useFocusTrap`, `useBodyScrollLock`, atau listener `Escape` manual pada cabang `<dialog>` native — browser sudah menanganinya secara otomatis saat `dialog.showModal()` dipanggil.
   - **PENTING:** **JANGAN** pasang class `flex` atau `block` tanpa prefix `open:` (`open:flex`) pada `<dialog>`, karena `display: flex` tanpa `open:` akan menimpa `display: none` bawaan browser saat dialog tertutup!
2. **Sinkronisasi Open/Close via `useEffect`:**
   - Saat `isOpen` menjadi `true`: jika `!dialog.open`, panggil `dialog.showModal?.()`.
   - Saat `isOpen` menjadi `false`: jika `dialog.open`, panggil `dialog.close?.()`.
   - Dengarkan event `close` dan `cancel` pada `<dialog>` untuk memanggil `onClose()` / `onCancel()` agar state React tetap sinkron saat user menekan `Esc` atau melakukan *light dismiss* klik backdrop.
3. **Fallback `closedby="any"` untuk Safari:**
   - Jika `!('closedBy' in HTMLDialogElement.prototype)`, pasang listener `pointerdown` + `pointerup` dengan pengecekan `getBoundingClientRect()` (tepat seperti pola guide `dialog`: harus press DAN release di luar kotak dialog agar drag seleksi teks yang berakhir di backdrop tidak menutup modal).
4. **Pertahankan Mobile Bottom Sheet (`Modal.tsx`):**
   - Di `Modal.tsx`, pertahankan cabang `if (mounted && isBottomSheetOnMobile && !isDesktop)` yang menggunakan `vaul` `Drawer.Root` agar gestur swipe bottom-sheet mobile tetap identik.
   - Di `Modal.tsx` cabang desktop, ketika `isOpen === false` boleh tetap merender `<dialog ref={dialogRef}>` (atau kondisional aman) selama `showModal()` dipanggil hanya saat `isOpen` menjadi `true`.
5. **Compatibilitas `jsdom` pada Vitest:**
   - `jsdom` tidak menyediakan implementasi native `showModal()`/`close()` penuh pada `HTMLDialogElement`. Tambahkan helper/polyfill ringan di test setup atau guard dalam test accessibility (`Modal.accessibility.test.tsx`) jika `HTMLDialogElement.prototype.showModal` undefined di environment test, dengan tetap memastikan komponen memanggil API standar di browser nyata.

### 3. Migrasi `DropdownMenu.tsx`, `DateRangePicker.tsx`, dan `MonthPicker.tsx` (Popover + Anchor Positioning)
Ikuti panduan `viewport-aware-dropdowns`:
1. **Top-Layer dengan Popover API:**
   - Promosikan panel overlay ke *top-layer* dengan atribut `popover="auto"` (`popover={isOpen ? ... }` dikontrol via `panelRef.current?.showPopover()` / `hidePopover()` dan event `toggle` untuk sinkronisasi light-dismiss/Escape ke state React `setIsOpen`).
   - Pastikan fallback untuk environment yang belum memiliki `showPopover` (seperti jsdom test atau browser lawas): `if (typeof HTMLElement !== 'undefined' && 'showPopover' in HTMLElement.prototype)` atau muat `@oddbird/popover-polyfill` secara kondisional (`if (!Object.hasOwn(HTMLElement.prototype, 'popover')) import('@oddbird/popover-polyfill')`).
2. **Tethering dengan CSS Anchor Positioning:**
   - Gunakan `useId()` untuk membuat nama anchor unik per instance (mis. `const anchorName = '--anchor-' + rawId.replace(/[^a-zA-Z0-9_-]/g, '');`).
   - Pasang `style={{ anchorName } as React.CSSProperties}` pada trigger `<button>`, dan `style={{ positionAnchor: anchorName } as React.CSSProperties}` + class `mwg-anchored-popover` pada panel `[popover]`.
   - Untuk browser yang **belum** mendukung `CSS.supports('position-area: block-end')` (Firefox versi lama): sediakan fallback posisi JS `getBoundingClientRect()` ringan **hanya saat `!supportsAnchor`** (atau tampilkan centered / bottom-sheet via CSS `@supports not (position-area: block-end)`).
3. **Pertahankan Kontrak Aksesibilitas:**
   - `DropdownMenu.tsx`: pertahankan `role="menu"`, `role="menuitem"`, navigasi `ArrowUp`/`ArrowDown`, dan kembalikan fokus ke `triggerRef` saat tutup.
   - `DateRangePicker.tsx` & `MonthPicker.tsx`: pertahankan cabang bottom-sheet mobile dan semua `aria-label` / `aria-expanded` / `aria-controls` yang diuji di test a11y.

---

## Pitfalls
- **Nested Modals (`ConfirmDialog` di atas `Modal`):** Native top-layer menumpuk berdasarkan urutan pemanggilan `showModal()`. Pastikan dialog anak tidak menutup atau memanggil `showModal()` sebelum dialog induk terbuka, dan pastikan saat `ConfirmDialog` ditutup fokus kembali ke dialog induk (browser native menangani stack top-layer secara otomatis!).
- **NEVER `display: flex` unconditional pada `<dialog>`:** Selalu gunakan `open:flex` (Tailwind `open:` modifier) agar dialog tertutup tetap `display: none`.
- **NEVER `inset: auto; margin: 0;` di luar `@supports (position-area: block-end)`** pada elemen `[popover]`, karena di browser tanpa Anchor Positioning popover akan nyangkut di pojok kiri atas `(0, 0)`.
- **React TypeScript untuk atribut baru (`closedby`):** Cast atau spread `{...({ closedby: 'any' } as any)}` sesuai pedoman skill `modern-web-guidance`.

---

## Perintah Verifikasi & Kriteria Selesai
```powershell
npm run tsc
npm run test:run -- components/ui/Modal.accessibility.test.tsx components/ui/DateRangePicker.accessibility.test.tsx components/ui/MonthPicker.accessibility.test.tsx
npm run test:e2e
npm run build
```
**Kriteria selesai:**
- `tsc`, `build`, seluruh test a11y komponen overlay, dan seluruh suite E2E Playwright (`e2e/app-flows.spec.ts`, `e2e/auth-and-guards.spec.ts`) lulus 100%.
- Uji visual manual:
  1. Modal tidak lagi bergeser lebar saat scrollbar hilang (`useBodyScrollLock` tidak memodifikasi `body.style.overflow`).
  2. Klik backdrop & `Escape` menutup modal (dan nested `ConfirmDialog` di atas `Modal` tampil di lapisan paling atas).
  3. `DropdownMenu` & `DateRangePicker` yang dibuka dekat tepi kanan/bawah layar atau di dalam tabel ber-`overflow-hidden` tetap tampil utuh di top-layer dan otomatis *flip* arah.
