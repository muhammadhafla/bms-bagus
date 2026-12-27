# BMS Enterprise — Inventory, Multi-Warehouse & Business Management System

[![Codacy Badge](https://app.codacy.com/project/badge/Grade/7e236d69bea44b2c83c45f772044460e)](https://app.codacy.com/gh/muhammadhafla/bms-bagus/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_grade)
![Next.js](https://img.shields.io/badge/Next.js-15.5-000000?style=flat&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-19.2-61DAFB?style=flat&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=flat&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4.2-06B6D4?style=flat&logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL_15-3FCF8E?style=flat&logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Serwist-5A0FC8?style=flat&logo=pwa&logoColor=white)
![License](https://img.shields.io/badge/License-ISC-blue.svg?style=flat)

Sistem **Enterprise Resource Planning (ERP)** dan **Business Management System (BMS)** siap produksi yang dibangun di atas **Next.js 15 (React 19)**, **Supabase (PostgreSQL 15 dengan Row Level Security & Realtime)**, dan **Serwist Progressive Web App (PWA)**.

Repositori ini berperan sebagai **aplikasi web Back-Office & ERP terpusat** untuk manajemen multi-gudang, inventaris, pembelian (*purchasing*), pembukuan finansial, penggajian (*payroll*), program loyalitas, serta panel otorisasi jarak jauh yang terintegrasi langsung dengan **Aplikasi Kasir POS multi-outlet**.

> [!NOTE]
> **Arsitektur Multi-Repositori:** Aplikasi Kasir (POS), WhatsApp Bridge, dan Skema Database dikelola pada repositori terpisah. Seluruh skema database, migrasi SQL, kebijakan RLS, fungsi RPC, dan Edge Functions terpusat di repositori [`bms-database`](https://github.com/muhammadhafla/bms-database) sebagai *Single Source of Truth* (SSoT).

---

## 📑 Daftar Isi

- [Topologi Arsitektur Sistem](#-topologi-arsitektur-sistem)
- [Fitur & Modul Utama](#-fitur--modul-utama)
- [Matriks Hak Akses (RBAC)](#-matriks-hak-akses-berbasis-peran-rbac)
- [Tech Stack](#-tech-stack--ekosistem-pustaka)
- [Struktur Direktori](#-struktur-direktori-proyek)
- [Referensi API Endpoints](#-referensi-api-endpoints-appapi)
- [Memulai (Getting Started)](#-memulai-getting-started)
- [Script & Pengujian](#-script--perintah-proyek)
- [Deployment & Production Checklist](#-deployment--production-checklist)
- [Troubleshooting](#-troubleshooting)
- [Dokumentasi Teknis](#-dokumentasi-teknis)
- [Keamanan, PWA & Ekosistem](#-keamanan--integritas-basis-data)
- [Panduan Kontribusi & Lisensi](#-panduan-kontribusi)

---

## 🌟 Topologi Arsitektur Sistem

```mermaid
flowchart TD
    subgraph PosEcosystem [Ekosistem POS Kasir - Repo Terpisah]
        POS1["POS Toko Pusat (Terminal 1..N)"]
        POS2["POS Toko Cabang (Terminal 1..N)"]
    end

    subgraph BMSApp [BMS Back-Office Web App - Repo Ini]
        subgraph Operations [Operasional & Logistik]
            WMS["Warehouse Management (Multi-Gudang & Transfer)"]
            Inv["Katalog Barang, Kategori, Varian & Stock Opname"]
            PrintEngine["Visual Label Template Designer & Bulk Printing"]
            Purchasing["Purchasing & Purchase Orders (PO) Supplier"]
            TrxHistory["Monitoring Transaksi POS & Retur Penjualan"]
        end

        subgraph Management [Manajemen & Finansial]
            Finance["Finance, General Ledger & Arus Kas"]
            Payroll["Payroll, Absensi, Denda Telat & Kasbon EWA"]
            Loyalty["Membership, Loyalty Tiers & Atomic Point Rewards"]
            Analytics["Analitik Penjualan, Laba Rugi & Margin"]
            AdminHub["Supervisor POS Remote Auth & WA Bridge Gateway"]
            RBAC["Multi-Role Access Control (Admin, Gudang, Kasir, Finance)"]
        end
    end

    subgraph ExternalServices [Layanan Eksternal & Hardware]
        PushService["Web Push (VAPID) / FCM Service"]
        WAGateway["bms-wa-bridge (Repo Terpisah)"]
        ThermalServer["Thermal Barcode & Receipt Printers"]
    end

    subgraph SupabasePlatform [Supabase Cloud - bms-database SSoT]
        DB[("PostgreSQL 15 Database")]
        RLS["Row Level Security (RLS) & Triggers"]
        RPC["Atomic Stored Procedures & Functions"]
        Realtime["Realtime Engine (Channels & Broadcast)"]
    end

    PosEcosystem -->|Transaksi Penjualan & Tutup Shift Kasir| RPC
    PosEcosystem -->|Permintaan Izin Supervisor: Void / Diskon| Realtime
    PosEcosystem -->|Tarik Data Stok Gudang Cabang Terkait| RLS

    BMSApp -->|Kelola Inventaris, Mutasi, Payroll & Akuntansi| DB
    BMSApp -->|Approval Izin POS Real-time| Realtime
    BMSApp -->|Dispatch Push Notifications ke Supervisor| PushService
    BMSApp -->|Antrekan via wa_outbox Supabase| WAGateway
    BMSApp -->|Kirim Batch Print Job ke Spooler| ThermalServer

    Realtime -.->|Push Alert Izin Kasir| BMSApp
    DB --- RLS
    RLS --- RPC
    RPC --- Realtime
```

---

## ✨ Fitur & Modul Utama

### 1. Multi-Warehouse Management System (WMS) (`/warehouse`)
- **Isolasi Stok Multi-Lokasi:** Pemisahan stok antara Gudang Pusat, Gudang Transit, Display Toko/Cabang, dan Gudang Afkir/Rusak.
- **Alur Transfer Stok Terverifikasi:** Pengiriman multi-tahap (`Draft` &rarr; `Dikirim` &rarr; `Diterima / Rekonsiliasi Selisih`) dengan validasi stok fisik pengirim secara atomik melalui stored procedure `kirim_transfer_stok`.
- **Mutasi Stok Masuk & Outbound (`/warehouse/outbound`):** Pencatatan barang masuk (pembelian supplier) serta alur barang keluar (*outbound*) beserta panel persetujuannya yang tersimpan dalam *audit trail* mutasi stok.
- **Dokumen Logistik PDF:** Pembuatan Surat Jalan resmi melalui endpoint `/api/export/warehouse/surat-jalan/[id]`.

### 2. Inventaris, Barcode & Studio Label Thermal (`/inventory`, `/master`, `/bulk-print`, `/print-history`)
- **Master Data Produk, Kategori & Promo:** Pengelolaan SKU otomatis, format barcode EAN/CODE128, hierarki kategori (`/inventory/kategori`), program promo (`/inventory/promo`), margin markup harga jual, dan batas *reorder point* minimum stok.
- **Stock Opname & Laporan Selisih:** Rekonsiliasi fisik berkala (`/inventory/stock-opname`) dengan pemindaian kamera langsung di browser menggunakan `html5-qrcode` serta laporan selisih stok (`/inventory/reports/difference`).
- **Visual Label Template Designer (`/master/label-templates`):** Perancangan etiket rak dan label harga thermal secara dinamis (posisi teks, ukuran font, ukuran QR/Barcode, dan margin kertas).
- **High-Speed Bulk Printing:** Pencetakan label barcode massal berbasis `@react-pdf/renderer` dan `bwip-js` dengan antrean print server lokal serta pemantauan riwayat cetak (`/print-history`).

### 3. Purchasing, Inquiry & OCR Faktur Supplier (`/purchasing`, `/inquiry`, `/admin/ocr-settings`)
- **Manajemen Purchase Order (PO) & Supplier:** Pengajuan, persetujuan, dan pelacakan pemesanan barang ke supplier (`/purchasing/supplier`) serta riwayat audit harga beli.
- **Permintaan Harga / Inquiry (`/inquiry`):** Pembuatan daftar *inquiry* pembelian dan ekspor dokumen PDF melalui `/api/export/purchasing/inquiry/[id]`.
- **AI OCR Faktur Supplier:** Pemindaian faktur/nota pembelian otomatis menggunakan Gemini AI (mendukung format gambar standar maupun **HEIC/HEIF** via `heic-to`), lengkap dengan panel konfigurasi dan log OCR (`/admin/ocr-settings`).
- **Verifikasi Penerimaan & HPP:** Validasi kesesuaian kuantitas barang diterima dengan faktur pembelian serta pembaruan Harga Pokok Penjualan (HPP).

### 4. Monitoring Transaksi POS & Retur Penjualan (`/transactions`)
- **Live Transaction Stream:** Pemantauan nota penjualan dari seluruh terminal kasir cabang secara *real-time*.
- **Manajemen Retur Penjualan:** Verifikasi struk transaksi asli, kalkulasi pengembalian dana, pembuatan nota retur PDF (`/api/export/inventory/return/[id]`), dan alokasi fisik barang retur (kembali ke display atau gudang afkir).

### 5. Pusat Otorisasi Kasir POS Jarak Jauh (`/admin/pos-auth`)
- **Supervisor Remote Approval:** Penyetujuan permintaan sensitif dari kasir (Void nota, Diskon manual, Ubah harga satuan, Akses pengaturan POS) tanpa kehadiran fisik supervisor di meja kasir.
- **Anti-Tabrakan Klaim:** Fungsi database atomik `claim_dispatch_pos_authorizations` memastikan setiap permintaan hanya dapat diklaim dan diproses oleh satu supervisor.
- **Push Notification Instan:** Pengiriman notifikasi berbasis Web Push (VAPID) dan Firebase Cloud Messaging (FCM) ke perangkat supervisor meskipun aplikasi berada di latar belakang.

### 6. Keuangan, Buku Besar, Z-Report & Arus Kas (`/finance`)
- **General Ledger Toko (`/finance/ledger`):** Sinkronisasi otomatis transaksi operasional (`record_shift_to_ledger`) saat kasir melakukan tutup shift, pencairan kasbon staf, biaya operasional toko (`/finance/operasional`), dan pembayaran supplier.
- **Riwayat Tutup Kasir / Z-Report (`/finance/shifts`):** Pemantauan detail Z-Report tiap shift kasir beserta rekonsiliasi langsung ke buku besar.
- **Analitik Arus Kas (`/finance/cash-flow`):** Rincian arus kas masuk dan keluar harian, mingguan, serta bulanan dengan kategorisasi pos operasional dan non-operasional.

### 7. Penggajian, Absensi & EWA (Earned Wage Access) (`/payroll`, `/admin/payroll`)
- **Portal Staf & Panel Admin Terpisah:** Staf dapat melihat gaji, slip, dan pengajuan di `/payroll`, sementara admin mengelola siklus penggajian, tutup buku, data karyawan, kasbon, kehadiran, dan lokasi kerja melalui `/admin/payroll/*`.
- **Formula Gaji Terpadu:** Perhitungan otomatis gaji pokok, tunjangan fungsional, denda keterlambatan (*grace period calculation*), denda pulang awal, dan insentif target penjualan.
- **Kasbon Mandiri & EWA:** Pengajuan kasbon staf mandiri dengan kuota proporsional terhadap hari kerja aktif, diverifikasi via OTP WhatsApp, dan dipotong otomatis pada siklus gaji berikutnya.
- **Ekspor Slip & Kehadiran:** Pembuatan slip gaji PDF (`/api/export/payroll/slip-gaji/[id]`) dan ekspor rekapitulasi kehadiran CSV (`/api/export/kehadiran/csv`).

### 8. Keanggotaan & Loyalty Rewards (`/members`, `/loyalty`)
- **Tier Pelanggan:** Level keanggotaan berjenjang (*Classic, Silver, Gold, Platinum*) dengan akumulasi belanja minimum dan bonus poin berganda.
- **Atomic Point Redemption:** Penukaran poin hadiah secara aman melalui stored procedure atomik `redeem_member_reward_atomic` dengan guardrail anggaran promosi.
- **WhatsApp Loyalty Broadcast:** Pengiriman promosi eksklusif member berdasarkan tier melalui `/api/loyalty/broadcast`.

### 9. WhatsApp Bridge Gateway (`/admin/wa-bridge`) & Analitik (`/analytics`, `/dashboard`)
- **Antrean Notifikasi Otomatis (`wa_outbox`):** Pengiriman otomatis slip gaji, pengingat jadwal kerja, verifikasi OTP kasbon, dan status operasional.
- **Session Heartbeat Monitoring:** Pemantauan kesehatan koneksi perangkat gateway WhatsApp secara *real-time*.
- **Business Intelligence:** Grafik performa penjualan, pergerakan margin kotor, tren jam ramai, dan identifikasi barang *fast-moving* vs *slow-moving* menggunakan **Recharts 3**.

---

## 👥 Matriks Hak Akses Berbasis Peran (RBAC)

Sistem menggunakan arsitektur **Multi-Role** (`roles TEXT[]` pada tabel `public.profiles`) dan **Lokasi Penugasan** (`default_gudang_id UUID`) untuk mengatur visibilitas data serta otorisasi aksi:

| Modul & Fitur | Super Admin | Kepala Gudang | Staf Gudang | Kasir | Finance |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Katalog Master & Stok Global** | ✅ Penuh | ✅ Penuh | 👁️ Stok Saja | 👁️ Stok Saja | 👁️ Stok Saja |
| **Lihat Harga Beli (HPP) & Margin** | ✅ Ya | ❌ Tidak | ❌ Tidak | ❌ Tidak | ✅ Ya |
| **Persetujuan Stock Opname** | ✅ Ya | ✅ Ya | 📝 Hanya Input | ❌ Tidak | ❌ Tidak |
| **Transfer Stok Antar Gudang** | ✅ Penuh | ✅ Buat & Terima | ✅ Terima Fisik | ❌ Tidak | ❌ Tidak |
| **Purchasing / PO Supplier** | ✅ Penuh | 📝 Ajukan PO | ❌ Tidak | ❌ Tidak | ✅ Verifikasi |
| **Riwayat Transaksi POS & Retur** | ✅ Penuh | 👁️ Pantau | ❌ Tidak | ✅ Input Retur | 👁️ Pantau |
| **Approval POS Remote (`/admin/pos-auth`)** | ✅ Ya | ❌ Tidak | ❌ Tidak | ❌ Tidak | ❌ Tidak |
| **Buku Besar & Kas Toko (`/finance`)** | ✅ Penuh | ❌ Tidak | ❌ Tidak | ❌ Tidak | ✅ Penuh |
| **Manajemen Gaji & Slip (`/payroll`)** | ✅ Penuh | ❌ Tidak | ❌ Tidak | ❌ Tidak | ✅ Penuh |
| **Manajemen User & Hak Akses (`/users`)** | ✅ Penuh | ❌ Tidak | ❌ Tidak | ❌ Tidak | ❌ Tidak |

> **Keterangan:** `✅ Penuh` = Akses baca, tulis, dan persetujuan · `📝` = Pengajuan/input terbatas · `👁️` = Hanya baca (*read-only*) · `❌` = Tidak ada akses.

---

## 🛠️ Tech Stack & Ekosistem Pustaka

| Kategori | Teknologi | Peran dalam Sistem |
| :--- | :--- | :--- |
| **Framework Web** | [Next.js 15.5](https://nextjs.org/) | App Router, React Server Components (RSC), API Route Handlers |
| **UI Library** | [React 19.2](https://react.dev/) & [TypeScript 6.0](https://www.typescriptlang.org/) | Antarmuka modern dengan *strict type-checking* |
| **Backend & Database** | [Supabase](https://supabase.com/) (`@supabase/ssr`, `supabase-js`) | PostgreSQL 15, Row Level Security (RLS), Triggers, Realtime Broadcast |
| **Styling & Icons** | [Tailwind CSS 4](https://tailwindcss.com/) & [Tabler Icons](https://tabler.io/icons) | Desain responsif berbasis token utilitas dan ikonografi konsisten |
| **State & Data Caching** | [Zustand 5](https://zustand-demo.pmnd.rs/) & [TanStack Query 5](https://tanstack.com/query/latest) | State UI client, caching data server, revalidasi latar belakang |
| **Validasi & Pencarian** | [Zod 4](https://zod.dev/) & [Fuse.js 7](https://www.fusejs.io/) | Validasi skema payload API/form dan *fuzzy search* katalog cepat |
| **PWA & Push Notification** | [@serwist/next](https://serwist.pages.dev/) & [web-push](https://github.com/web-push-libs/web-push) | Service worker caching, offline fallback (`/offline`), VAPID & FCM |
| **PDF & Barcode** | [@react-pdf/renderer](https://react-pdf.org/), [bwip-js](https://github.com/metafloor/bwip-js), [html5-qrcode](https://github.com/mebjas/html5-qrcode) | Render PDF struk/slip, generator barcode (EAN13/Code128/QR), kamera scanner |
| **Visualisasi Data** | [Recharts 3](https://recharts.org/) | Grafik interaktif omzet, margin laba, dan tren operasional |
| **Testing & Code Quality** | [Vitest 4](https://vitest.dev/), [Playwright](https://playwright.dev/), ESLint 9, Prettier | Unit/API test, pengujian E2E browser, linting, dan formatting |

---

## 📁 Struktur Direktori Proyek

```text
├── app/
│   ├── (auth)/                 # Route group autentikasi (login & proteksi sesi)
│   ├── (main)/                 # Layout utama BMS (Sidebar, Header, Command Palette)
│   │   ├── admin/              # Panel Admin (ocr-settings, payroll/*, pos-auth, wa-bridge)
│   │   ├── analytics/          # Analitik omzet, laba kotor, dan tren penjualan
│   │   ├── bulk-print/         # Antarmuka cetak label barcode massal
│   │   ├── dashboard/          # Dasbor eksekutif & ringkasan operasional harian
│   │   ├── finance/            # Buku besar (ledger), cash flow, operasional, & shifts (Z-Report)
│   │   ├── help/               # Pusat dokumentasi & editor panduan pengguna
│   │   ├── inquiry/            # Permintaan harga (inquiry) pembelian supplier
│   │   ├── inventory/          # Barang, kategori, promo, stock opname, & laporan selisih
│   │   ├── loyalty/            # Manajemen point reward, promosi, & benefit loyalty
│   │   ├── master/             # Desainer template label thermal kustom
│   │   ├── members/            # Database pelanggan terdaftar & tier keanggotaan
│   │   ├── payroll/            # Payroll staf, kasbon EWA, rekap kehadiran & absensi
│   │   ├── print-history/      # Riwayat dan log status pekerjaan cetak (print jobs)
│   │   ├── profile/            # Pengaturan profil pengguna & kata sandi
│   │   ├── purchasing/         # Purchase order (PO) supplier & penerimaan stok
│   │   ├── transactions/       # Riwayat nota penjualan POS & pengajuan retur
│   │   ├── users/              # Manajemen pengguna sistem, reset password, & multi-role
│   │   └── warehouse/          # WMS: multi-gudang, stok per lokasi, transfer barang
│   ├── api/                    # Unified Next.js Catch-All API Dispatchers:
│   │   ├── [[...slug]]/        # Dispatcher utama untuk /api/* -> _handlers/*
│   │   ├── export/[...slug]/   # Dispatcher tunggal PDF & CSV (/api/export/*)
│   │   ├── _handlers/          # Handler modular (export, loyalty, pos, print, push, templates, users, wa-bridge)
│   │   └── __tests__/          # Unit test seluruh API dispatchers & handlers
│   └── offline/                # Fallback UI saat perangkat kehilangan koneksi internet
├── components/                 # Komponen UI modular per domain fitur & primitif UI
├── doc/                        # Dokumentasi teknis arsitektur, WMS, payroll, RBAC, & ledger
├── e2e/                        # Skenario pengujian End-to-End Playwright
├── lib/                        # Service layer Supabase, custom hooks, store Zustand, & utilitas
├── supabase/                   # Referensi menuju Single Source of Truth (bms-database)
├── types/                      # Definisi tipe TypeScript & skema database Postgres (supabase.ts)
└── worker/                     # Konfigurasi Service Worker (Serwist PWA)
```

---

## 📡 Referensi API Endpoints (`/app/api`)

Seluruh endpoint API dikonsolidasikan melalui dua *catch-all dispatcher* (`app/api/[[...slug]]/route.ts` dan `app/api/export/[...slug]/route.ts`) yang mendelegasikan permintaan ke handler modular di `app/api/_handlers/*`:

<details>
<summary><strong>1. Ekspor Dokumen PDF & Laporan CSV (<code>/api/export/*</code>)</strong></summary>

| Endpoint | Method | Deskripsi |
| :--- | :---: | :--- |
| `/api/export/warehouse/surat-jalan/[id]` | `GET` | Render dan unduh dokumen PDF resmi Surat Jalan mutasi antar gudang |
| `/api/export/payroll/slip-gaji/[id]` | `GET` | Render dan unduh berkas PDF Slip Gaji karyawan |
| `/api/export/payroll/mutasi/[id]` | `GET` | Cetak laporan PDF mutasi kasbon / kas karyawan |
| `/api/export/inventory/return/[id]` | `GET` | Cetak bukti nota PDF retur barang penjualan |
| `/api/export/purchasing/inquiry/[id]` | `GET` | Render dan unduh dokumen PDF permintaan harga (*inquiry*) supplier |
| `/api/export/finance/ledger/csv` | `GET` | Ekspor data buku besar (*general ledger*) ke format CSV |
| `/api/export/analytics/csv` | `GET` | Ekspor laporan analitik penjualan & margin ke format CSV |
| `/api/export/kehadiran/csv` | `GET` | Ekspor rekapitulasi data kehadiran dan absensi ke format CSV |

</details>

<details>
<summary><strong>2. Cetak Label, Template & OTA POS</strong></summary>

| Endpoint | Method | Deskripsi |
| :--- | :---: | :--- |
| `/api/print` | `POST` | Kirim perintah cetak baru ke spooler print server lokal |
| `/api/print/jobs/pending` | `GET` | Ambil daftar antrean pencetakan label barcode yang belum selesai |
| `/api/print/jobs/[id]` | `PATCH` | Perbarui status pekerjaan cetak |
| `/api/print/history` | `GET` | Ambil riwayat log pencetakan barcode dan status printer |
| `/api/templates` & `/api/templates/[id]` | `GET, POST, PUT, DELETE` | CRUD konfigurasi master template label barcode |
| `/api/pos/ota` | `GET` | Proxy metadata rilis OTA aplikasi POS desktop/mobile |

</details>

<details>
<summary><strong>3. Push Notifications (VAPID & FCM)</strong></summary>

| Endpoint | Method | Deskripsi |
| :--- | :---: | :--- |
| `/api/push/subscribe` / `unsubscribe` | `POST` | Daftarkan atau batalkan langganan push browser (VAPID) |
| `/api/push/notify-pos-auth` | `POST` | Kirim notifikasi push saat kasir meminta otorisasi supervisor |
| `/api/push/notify-kasbon` | `POST` | Kirim notifikasi push atas pengajuan kasbon baru |
| `/api/push/notify-banding-absen` | `POST` | Kirim notifikasi push pengajuan atau review banding absen |
| `/api/push/notify-pulang-awal` | `POST` | Kirim notifikasi push pengajuan izin pulang awal |
| `/api/push/notify-reminder` | `POST` | Kirim notifikasi push pengingat operasional terjadwal |
| `/api/push/notify-wa-status` | `POST` | Kirim notifikasi push perubahan status koneksi WA Bridge |
| `/api/push/test` | `POST` | Uji coba pengiriman push notification ke browser aktif |

</details>

<details>
<summary><strong>4. Purchasing OCR, Loyalty, Manajemen User, Keamanan & WhatsApp Bridge</strong></summary>

| Endpoint | Method | Deskripsi |
| :--- | :---: | :--- |
| `/api/purchasing/ocr-invoice` | `GET, POST` | Ekstraksi data faktur supplier via Gemini OCR (mendukung HEIC/HEIF) |
| `/api/admin/ocr-config` & `/api/admin/ocr-config/test` | `GET, PUT, POST` | Pengaturan model/konfigurasi OCR dan pengujian koneksi |
| `/api/admin/ocr-logs` | `GET, DELETE` | Pemantauan dan pembersihan riwayat log pemindaian OCR |
| `/api/loyalty/broadcast` | `POST` | Kirim pesan promosi WhatsApp massal ke pelanggan berdasarkan tier |
| `/api/users`, `/api/users/[id]`, `/api/users/[id]/password` | `POST, PATCH, DELETE` | Manajemen akun pengguna, multi-role, dan reset kata sandi oleh Super Admin |
| `/api/wa-bridge/outbox` & `/api/wa-bridge/status` | `GET, PATCH, POST` | Pemantauan antrean `wa_outbox` dan pelaporan status koneksi WA Bridge |
| `/api/auth/logout` | `POST` | Mengakhiri sesi autentikasi pengguna di sisi server |
| `/api/security/csp-report` | `POST` | Penerima laporan pelanggaran Content Security Policy (CSP) browser |

</details>

---

## 🚀 Memulai (Getting Started)

### Prasyarat
- **Node.js:** Versi 24.x LTS (direkomendasikan untuk pengembangan dan produksi)
- **Package Manager:** `npm` (versi 10+)
- **Supabase:** Proyek Supabase Cloud atau instance lokal aktif

### Langkah Instalasi

1. **Clone Repositori:**
   ```bash
   git clone https://github.com/muhammadhafla/bms-bagus.git
   cd bms-bagus
   ```

2. **Instal Dependensi:**
   ```bash
   npm install
   ```

3. **Konfigurasi Environment (`.env.local`):**
   Salin berkas template `.env.example` menjadi `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   Lengkapi variabel lingkungan berikut sesuai kredensial proyek Anda:
   ```env
   # --- Supabase Configuration ---
   NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key_here
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here

   # --- Application Domain & Secrets ---
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   WEBHOOK_SECRET=your_webhook_secret_here
   WA_BRIDGE_SECRET=your_wa_bridge_secret_here
   GITHUB_UPDATE_TOKEN=your_github_pat_here

   # --- Web Push (VAPID) ---
   # Generate kunci via: npx web-push generate-vapid-keys
   NEXT_PUBLIC_VAPID_PUBLIC_KEY=your_vapid_public_key_here
   VAPID_PRIVATE_KEY=your_vapid_private_key_here
   VAPID_SUBJECT=mailto:admin@example.com

   # --- Firebase FCM Service Account ---
   FIREBASE_PROJECT_ID=your_firebase_project_id
   FIREBASE_CLIENT_EMAIL=your_service_account_email@project.iam.gserviceaccount.com
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nyour_private_key_here\n-----END PRIVATE KEY-----\n"

   # --- Gemini API (Opsional - OCR) ---
   GEMINI_API_KEY=your_gemini_api_key_here
   ```
   > Untuk menjalankan skenario E2E Playwright yang memerlukan autentikasi, tambahkan kredensial uji pada berkas `.env.test.local` (`E2E_TEST_EMAIL`, `E2E_TEST_PASSWORD`, serta opsional `E2E_PURCHASING_EMAIL`, `E2E_PURCHASING_PASSWORD`).

4. **Jalankan Server Development:**
   ```bash
   npm run dev
   ```
   Buka peramban dan akses [http://localhost:3000](http://localhost:3000).

---

## 🧪 Script & Perintah Proyek

| Perintah | Deskripsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan Next.js pada port `3000` |
| `npm run build` | Melakukan kompilasi build produksi aplikasi |
| `npm run start` | Menjalankan server aplikasi hasil build produksi pada port `3000` |
| `npm run tsc` | Menjalankan *type-checking* TypeScript tanpa emit (`tsc --noEmit`) |
| `npm run lint` | Menjalankan ESLint untuk memeriksa standar dan kualitas kode |
| `npm run format` | Memformat seluruh kode sumber menggunakan Prettier |
| `npm run test` | Menjalankan runner Vitest dalam mode *watch* interaktif |
| `npm run test:run` | Menjalankan seluruh suite pengujian unit & API Vitest sekali jalan |
| `npm run test:coverage` | Menjalankan suite Vitest beserta laporan cakupan kode (*coverage*) |
| `npm run test:e2e` | Menjalankan suite pengujian End-to-End Playwright |
| `npm run test:e2e:ui` | Menjalankan runner Playwright dalam mode UI interaktif |

---

## 📚 Dokumentasi Teknis

Panduan implementasi dan arsitektur mendalam tersedia pada direktori [`doc/`](doc/):

- [Matriks RBAC & Hak Akses](doc/ROLE_DAN_HAK_AKSES.md)
- [Panduan Implementasi General Ledger](doc/ledger_implementation_guide.md)
- [Panduan Otorisasi PIN & Remote Approval POS](doc/pos_pin_authorization_guide.md)
- [Panduan Gudang & Payroll](doc/)
- [Referensi Single Source of Truth Database](supabase/README.md)

---

## 🛡️ Keamanan & Integritas Basis Data

1. **Zero Hardcoded Secrets:** Seluruh kredensial rahasia (RSA private key, Supabase Service Role Key, API token) dikelola secara ketat melalui environment variable lokal (`.env.local`) yang dikecualikan dari git.
2. **Postgres Row Level Security (RLS):** Seluruh tabel publik dilindungi oleh kebijakan RLS berbasis UUID pengguna dan array role yang terverifikasi.
3. **Atomic Stored Procedures & Triggers:** Operasi kritikal (mutasi stok, penukaran poin loyalty, tutup shift kasir, klaim otorisasi supervisor) dieksekusi secara atomik di tingkat database untuk mencegah *race condition*.
4. **Audit Trail Permanen:** Setiap perubahan stok dan transaksi kas selalu mencatat referensi ID, aktor penanggung jawab, timestamp, dan keterangan tujuan.

---

## 📱 Dukungan Progressive Web App (PWA)

Didukung oleh `@serwist/next` untuk pengalaman aplikasi web yang cepat dan andal:
- **App Shell Caching:** Aset statis, ikon, dan stylesheet di-cache di sisi klien untuk waktu muat yang instan.
- **Offline Fallback UI (`/offline`):** Menampilkan halaman panduan informatif saat koneksi jaringan terputus tanpa *blank page*.
- **Installable App:** Dapat diinstal sebagai aplikasi mandiri (*standalone*) pada Windows, macOS, Android, dan iOS.

---

## 🔗 Ekosistem Repositori BMS

| Komponen | Deskripsi | Repositori |
| :--- | :--- | :--- |
| **Database & Edge Functions (SSoT)** | Skema PostgreSQL, migrasi SQL, RLS, RPC, & Edge Functions | [muhammadhafla/bms-database](https://github.com/muhammadhafla/bms-database) |
| **Native POS** | Aplikasi kasir multi-platform (Windows, Linux, Android) | [muhammadhafla/bms-native-pos](https://github.com/muhammadhafla/bms-native-pos) |
| **WhatsApp Bridge Worker** | Worker Node.js untuk antrean `wa_outbox` & heartbeat | [muhammadhafla/bms-wa-bridge](https://github.com/muhammadhafla/bms-wa-bridge) |
| **Kawan Bagus** | Aplikasi mobile pelanggan & loyalty (Flutter) | [muhammadhafla/kawan-bagus](https://github.com/muhammadhafla/kawan-bagus) |

---

## 🚢 Deployment & Production Checklist

Aplikasi dapat di-deploy menggunakan platform hosting Next.js (seperti Vercel) maupun server Node.js mandiri:

```bash
npm ci
npm run build
npm run start
```

Sebelum melakukan rilis ke produksi, pastikan daftar periksa berikut terpenuhi:

1. **Sinkronisasi Database (`bms-database`):** Pastikan seluruh migrasi SQL dan Edge Functions terbaru sudah diterapkan ke proyek Supabase produksi sebelum men-deploy perubahan UI/API yang bergantung padanya.
2. **Environment Variables Produksi:** Pastikan seluruh variabel dari `.env.example` telah dikonfigurasi di platform hosting, termasuk `NEXT_PUBLIC_APP_URL` yang mengarah ke domain produksi.
3. **Supabase Auth Redirects:** Daftarkan domain produksi pada pengaturan **Site URL** dan **Redirect URLs** di dashboard Supabase Authentication.
4. **Kredensial Push & Webhook:** Pastikan `WEBHOOK_SECRET`, `WA_BRIDGE_SECRET`, pasangan kunci `VAPID_*`, dan kredensial `FIREBASE_*` aktif dan sesuai dengan konfigurasi di `bms-database` / `bms-wa-bridge`.

---

## 🔧 Troubleshooting

<details>
<summary><strong>Web Push / Notifikasi VAPID gagal dikirim</strong></summary>

- Pastikan `NEXT_PUBLIC_VAPID_PUBLIC_KEY` dan `VAPID_PRIVATE_KEY` merupakan pasangan kunci valid yang dibuat melalui `npx web-push generate-vapid-keys`.
- Pastikan `VAPID_SUBJECT` menggunakan format `mailto:email@domain.com` atau URL `https://` yang valid.

</details>

<details>
<summary><strong>Error parsing <code>FIREBASE_PRIVATE_KEY</code> pada FCM</strong></summary>

- Simpan private key RSA sebagai satu baris di dalam tanda kutip ganda dengan `\n` yang di-escape, misalnya:
  `FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"`

</details>

<details>
<summary><strong>Playwright E2E gagal pada skenario terautentikasi</strong></summary>

- Pastikan berkas `.env.test.local` sudah dibuat dan diisi `E2E_TEST_EMAIL` serta `E2E_TEST_PASSWORD` (dan opsional `E2E_PURCHASING_EMAIL` / `E2E_PURCHASING_PASSWORD` untuk skenario hak akses purchasing).

</details>

<details>
<summary><strong>Perlu menambah tabel, kolom, atau fungsi RPC Supabase</strong></summary>

- Jangan membuat atau menjalankan migrasi SQL dari repositori ini. Lakukan perubahan skema melalui repositori [`bms-database`](https://github.com/muhammadhafla/bms-database) dan sinkronkan kembali `types/supabase.ts`.

</details>

---

## 🤝 Panduan Kontribusi

1. **Conventional Commits:** Gunakan prefiks pesan commit yang konsisten (`feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:`).
2. **Quality Gate Sebelum Merge:** Pastikan perubahan lolos pemeriksaan tipe, linter, dan pengujian:
   ```bash
   npm run tsc && npm run lint && npm run test:run
   ```
3. **Keamanan Kredensial:** Jangan pernah melakukan *commit* pada berkas `.env`, `.env.local`, `.env.test.local`, atau token rahasia ke dalam repositori.

---

## 📄 Lisensi

Proyek ini didistribusikan di bawah lisensi **ISC** sebagaimana tercantum pada [package.json](package.json).
