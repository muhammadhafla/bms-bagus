# BMS Enterprise — Inventory, Multi-Warehouse & Business Management System

[![Codacy Badge](https://app.codacy.com/project/badge/Grade/7e236d69bea44b2c83c45f772044460e)](https://app.codacy.com/gh/muhammadhafla/bms-bagus/dashboard?utm_source=gh&utm_medium=referral&utm_content=&utm_campaign=Badge_grade)

A production-grade Enterprise Resource Planning (ERP) & Business Management System (BMS) built on **Next.js 15 (React 19)**, **Supabase (PostgreSQL 15 with Row Level Security & Realtime)**, and **Serwist Progressive Web App (PWA)**.

Repositori ini bertindak sebagai **pusat data operasional, manajemen multi-gudang, pembukuan finansial, penggajian, loyalty program, dan panel otorisasi back-office** yang terhubung langsung dengan **Aplikasi Kasir POS eksternal multi-outlet**.

> [!NOTE]
> **Aplikasi Kasir (POS), WA Bridge, dan Skema Database berada pada repositori terpisah**. Repositori ini berfungsi sebagai aplikasi web Backoffice & ERP yang terhubung ke proyek Supabase bersama ([`bms-database`](https://github.com/muhammadhafla/bms-database)), serta menyediakan server API routes (`/api/*`) untuk portal manajemen operasional, ekspor PDF/CSV, Web Push, dan relay WA Bridge.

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
            Finance["Finance, General Ledger & Arus Kas (Cash Flow)"]
            Payroll["Payroll, Absensi, Denda Telat & Kasbon EWA"]
            Loyalty["Membership, Loyalty Tiers & Atomic Point Rewards"]
            Analytics["Analitik Penjualan, Laba Rugi & Margins"]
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

## ✨ Fitur & Modul Utama (Core Modules)

### 1. Multi-Warehouse Management System (WMS) (`/warehouse`)
- **Multi-Lokasi Gudang & Cabang:** Isolasi stok antara Gudang Pusat, Gudang Transit, Display Toko/Cabang, dan Gudang Afkir/Rusak.
- **Alur Transfer Stok Terverifikasi:** Surat jalan pengiriman multi-tahap (`Draft` &rarr; `Dikirim` &rarr; `Diterima / Rekonsiliasi Selisih`) dengan validasi otomatis stok fisik pengirim via stored procedure atomic `kirim_transfer_stok`.
- **Mutasi Stok Masuk & Keluar:** Pencatatan komprehensif barang masuk (pembelian supplier) dan barang keluar (kerusakan/kadaluarsa/operasional) yang tercatat di audit trail mutasi stok.
- **Ekspor Dokumen Logistik:** Pembuatan Surat Jalan resmi dalam format PDF via endpoint `/api/export/warehouse/surat-jalan/[id]`.

### 2. Inventaris, Barcode & Studio Label Thermal (`/inventory`, `/master`, `/bulk-print`, `/print-history`)
- **Master Data Produk & Varian:** SKU otomatis, barcode format EAN/CODE128, hierarki kategori, margin markup harga jual, dan batas *reorder point* minimum stok.
- **Stock Opname Digital:** Rekonsiliasi fisik berkala terintegrasi scanner kamera langsung via `html5-qrcode` untuk pencocokan cepat tanpa peralatan khusus.
- **Visual Label Template Designer (`/master/label-templates`):** Desain etiket rak dan label harga thermal secara dinamis (posisi teks, font size, QR/Barcode size, margin kertas).
- **High-Speed Bulk Printing:** Pencetakan label barcode massal berbasis `@react-pdf/renderer` dan `bwip-js` dengan antrean print server lokal dan pemantauan riwayat cetak (`/print-history`).

### 3. Monitoring Transaksi POS & Retur Penjualan (`/transactions`)
- **Real-time Live Transaction Stream:** Pemantauan nota penjualan yang masuk dari seluruh terminal kasir cabang secara real-time.
- **Manajemen Retur Penjualan:** Verifikasi struk transaksi asli, kalkulasi pengembalian dana, pembuatan nota retur PDF (`/api/export/inventory/return/[id]`), dan penentuan alokasi fisik barang retur (kembali ke display atau gudang afkir).

### 4. Pusat Otorisasi Kasir POS Jarak Jauh (`/admin/pos-auth`)
- **Supervisor Remote Approval:** Menerima permintaan izin sensitif dari kasir (Void nota, Diskon manual, Ubah harga satuan, Akses setting POS) tanpa perlu supervisor hadir fisik di kasir.
- **Mekanisme Klaim & Dispatch Anti-Tabrakan:** Fungsi database atomic `claim_dispatch_pos_authorizations` memastikan satu permintaan hanya bisa disetujui/ditolak oleh satu supervisor.
- **Web Push (VAPID) & FCM:** Notifikasi instan langsung ke layar smartphone atau laptop supervisor bahkan ketika browser sedang di latar belakang.

### 5. Keuangan, Buku Besar & Arus Kas (`/finance`)
- **General Ledger Toko (Buku Besar):** Sinkronisasi otomatis transaksi operasional (`record_shift_to_ledger`) saat kasir melakukan tutup shift, pencairan kasbon staf, biaya operasional toko, dan pembelian supplier.
- **Cash Flow Analytics:** Breakdown komprehensif arus kas masuk vs keluar harian, mingguan, dan bulanan dengan categorisasi pos operasional dan non-operasional.

### 6. Penggajian, Absensi & EWA (Earned Wage Access) (`/payroll`, `/admin/payroll`)
- **Formula Gaji Terpadu:** Kalkulasi otomatis gaji pokok, tunjangan fungsional, denda keterlambatan (*grace period calculation*), denda pulang awal, dan insentif target penjualan.
- **Kasbon Mandiri & EWA:** Pengajuan kasbon staf mandiri dengan batas kuota proporsional terhadap akumulasi hari kerja aktif, diverifikasi via OTP dan dipotong otomatis pada siklus gaji berikutnya.
- **Ekspor Dokumen & Laporan:** Pembuatan slip gaji digital PDF (`/api/export/payroll/slip-gaji/[id]`) dan ekspor rekapitulasi kehadiran CSV (`/api/export/kehadiran/csv`).

### 7. Keanggotaan & Loyalty Rewards (`/members`, `/loyalty`)
- **Tier Pelanggan:** Level membership berjenjang (*Classic, Silver, Gold, Platinum*) dengan ketentuan akumulasi belanja minimum dan bonus poin berganda (*double points*).
- **Atomic Point Redemption:** Penukaran poin hadiah secara instan dan aman melalui stored procedure atomic `redeem_member_reward_atomic` dengan perlindungan guardrail anggaran promosi.
- **WhatsApp Loyalty Broadcast:** Pengiriman promosi eksklusif member melalui `/api/loyalty/broadcast`.

### 8. WhatsApp Bridge Gateway (`/admin/wa-bridge`)
- **Antrean Notifikasi Otomatis (`wa_outbox`):** Notifikasi otomatis untuk slip gaji, pengingat jadwal kerja, verifikasi OTP kasbon, dan status operasional sistem.
- **Session Heartbeat Monitoring:** Pemantauan real-time terhadap kesehatan koneksi perangkat gateway WhatsApp langsung dari panel admin.

### 9. Analitik Bisnis & Business Intelligence (`/analytics`, `/dashboard`)
- **Visualisasi Dinamis:** Grafik performa penjualan, pergerakan margin kotor, tren jam ramai transaksi, dan analitik barang *fast-moving* vs *slow-moving* ditenagai oleh **Recharts 3**.
- **Dashboard Ringkas Eksekutif:** Kartu metrik utama pendapatan hari ini, omzet bulanan, estimasi laba kotor, dan peringatan stok menipis.

---

## 👥 Matriks Hak Akses Berbasis Peran (RBAC)

Sistem menggunakan arsitektur **Multi-Role** (`roles TEXT[]` pada tabel `public.profiles`) dan **Lokasi Penugasan** (`default_gudang_id UUID`) untuk mengontrol visibilitas data dan wewenang aksi:

| Modul & Fitur | Super Admin | Kepala Gudang | Staf Gudang | Kasir | Finance |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Katalog Master & Stok Global** | ✅ Full | ✅ Full | 👁️ Stok Saja | 👁️ Stok Saja | 👁️ Stok Saja |
| **Lihat Harga Beli (HPP) & Margin** | ✅ Ya | ❌ Tidak | ❌ Tidak | ❌ Tidak | ✅ Ya |
| **Persetujuan Stock Opname** | ✅ Ya | ✅ Ya | ❌ Hanya Input | ❌ Tidak | ❌ Tidak |
| **Transfer Stok Antar Gudang** | ✅ Full | ✅ Buat & Terima | ✅ Terima Fisik | ❌ Tidak | ❌ Tidak |
| **Purchasing / PO Supplier** | ✅ Ya | ✅ Ajukan PO | ❌ Tidak | ❌ Tidak | ✅ Verifikasi |
| **Riwayat Transaksi POS & Retur** | ✅ Full | 👁️ Pantau | ❌ Tidak | ✅ Input Retur | 👁️ Pantau |
| **Approval POS Remote (`/pos-auth`)** | ✅ Ya | ❌ Tidak | ❌ Tidak | ❌ Tidak | ❌ Tidak |
| **Buku Besar & Kas Toko (`/finance`)** | ✅ Full | ❌ Tidak | ❌ Tidak | ❌ Tidak | ✅ Full |
| **Manajemen Gaji & Slip (`/payroll`)** | ✅ Full | ❌ Tidak | ❌ Tidak | ❌ Tidak | ✅ Full |
| **Manajemen User & Hak Akses** | ✅ Full | ❌ Tidak | ❌ Tidak | ❌ Tidak | ❌ Tidak |

---

## 🛠️ Tech Stack & Ekosistem Pustaka

| Kategori | Teknologi | Deskripsi / Peran |
| :--- | :--- | :--- |
| **Framework Web** | [Next.js 15.5](https://nextjs.org/) | App Router, Server Components (RSC), Server Actions, API Route Handlers |
| **UI Library** | [React 19.2](https://react.dev/) | React modern dengan hooks terbaru dan form status |
| **Backend & Database** | [Supabase](https://supabase.com/) | PostgreSQL 15, Row Level Security (RLS), Triggers, Realtime Broadcast, Supabase SSR |
| **Styling & Icons** | [Tailwind CSS 4](https://tailwindcss.com/) + [Tabler Icons](https://tabler.io/icons) | Desain responsif, clean token-based design, tipografi modern |
| **State Management** | [Zustand 5](https://zustand-demo.pmnd.rs/) | Penyimpanan state client (auth session, active filters, UI drawer) |
| **Server State Caching** | [TanStack React Query 5](https://tanstack.com/query/latest) | Prefetching, background revalidation, optimistic updates |
| **PWA & Offline UI** | [@serwist/next](https://serwist.pages.dev/) & Serwist Worker | Caching asset, offline fallback screen (`/offline`), service worker caching |
| **Notifikasi Push** | [web-push](https://github.com/web-push-libs/web-push) | Push notifications berbasis standar VAPID & integrasi trigger FCM |
| **Cetak Barcode & PDF** | [@react-pdf/renderer](https://react-pdf.org/) + [bwip-js](https://github.com/metafloor/bwip-js) | Render dokumen PDF berkualitas tinggi dan barcode generator (EAN13, Code128, QR) |
| **Scanner Barcode** | [html5-qrcode](https://github.com/mebjas/html5-qrcode) | Pemindaian barcode kamera langsung di browser untuk Stock Opname |
| **Visualisasi Data** | [Recharts 3](https://recharts.org/) | Grafik interaktif pendapatan, profitabilitas, dan analitik penjualan |
| **Testing & QA** | [Vitest 4](https://vitest.dev/) + React Testing Library | Unit testing, integrasi API, dan verifikasi Accessibility (A11y) |

---

## 📁 Struktur Direktori Proyek

```text
├── app/
│   ├── (auth)/                 # Route group autentikasi (login, proteksi route)
│   ├── (main)/                 # Layout utama BMS (Sidebar, Header, Command Palette)
│   │   ├── admin/              # Panel Supervisor & Admin:
│   │   │   ├── pos-auth/       # Pusat persetujuan otorisasi POS kasir remote
│   │   │   └── wa-bridge/      # WhatsApp Gateway heartbeat & outbox monitoring
│   │   ├── analytics/          # Analitik omzet, laba kotor, dan tren penjualan
│   │   ├── bulk-print/         # Antarmuka cetak label barcode massal
│   │   ├── dashboard/          # Dasbor eksekutif & ringkasan operasional harian
│   │   ├── finance/            # Buku besar (ledger), cash flow, & operasional kas
│   │   ├── help/               # Pusat dokumentasi & panduan teknis pengguna
│   │   ├── inventory/          # Manajemen barang, kategori, promosi, stock opname
│   │   ├── loyalty/            # Manajemen point reward, promosi, & benefit loyalty
│   │   ├── master/             # Builder desainer template label thermal kustom
│   │   ├── members/            # Database pelanggan terdaftar & tier keanggotaan
│   │   ├── payroll/            # Payroll staf, kasbon EWA, rekap kehadiran & absensi
│   │   ├── print-history/      # Riwayat dan log status pekerjaan cetak (print jobs)
│   │   ├── profile/            # Pengaturan profil pengguna dan password
│   │   ├── purchasing/         # Purchase order (PO) supplier & pencatatan stok masuk
│   │   ├── transactions/       # Riwayat nota penjualan POS & pengajuan retur
│   │   ├── users/              # Manajemen pengguna sistem, reset password, & multi-role
│   │   └── warehouse/          # WMS: multi-gudang, stok per lokasi, transfer barang
│   ├── api/                    # Unified Next.js Catch-All API Dispatchers:
│   │   ├── [[...slug]]/        # Dispatcher utama untuk /api/* -> _handlers/*
│   │   ├── export/[...slug]/   # Dispatcher tunggal PDF & CSV (/api/export/*)
│   │   ├── _handlers/          # Handler modular (export, loyalty, pos, print, push, templates, users, wa-bridge)
│   │   └── __tests__/          # Unit test seluruh API dispatchers & handlers
│   └── offline/                # Fallback UI ketika perangkat kehilangan koneksi internet
├── components/                 # Komponen UI modular:
│   ├── admin/                  # Komponen panel admin & WhatsApp bridge
│   ├── analytics/              # Komponen grafik & tabel analitik
│   ├── dashboard/              # Widget metrik dasbor utama
│   ├── inventory/              # Form barang, tabel stok, scanner barcode modal
│   ├── layout/                 # Sidebar navigasi, Header, Bottom nav bar
│   ├── loyalty/                # Modal reward loyalty & konfigurasi tier
│   ├── payroll/                # Form penggajian, rincian kasbon, rincian denda
│   ├── purchasing/             # Form PO & validasi penerimaan barang
│   ├── role/                   # Role badge & pembatas hak akses UI
│   ├── transactions/           # Tabel transaksi real-time & modal detail nota
│   ├── ui/                     # Primitif UI (Button, Modal, Card, Input, Drawer)
│   └── warehouse/              # Form transfer stok, penerimaan surat jalan, tabel multi-gudang
├── doc/                        # Dokumentasi teknis arsitektur:
│   ├── gudang/                 # Rencana arsitektur dan audit modul WMS
│   ├── payroll/                # Perhitungan formula gaji, denda telat, dan EWA
│   ├── ROLE_DAN_HAK_AKSES.md   # Matriks RBAC mendalam
│   ├── ledger_implementation_guide.md # Panduan sinkronisasi buku besar
│   └── pos_pin_authorization_guide.md # Alur otorisasi PIN & remote approval POS
├── lib/                        # Utilitas & logika aplikasi inti:
│   ├── analytics/              # Helper formatter & threshold analitik
│   ├── api/                    # Service layer pemanggilan Supabase & guard API
│   ├── constants/              # Konstanta input styles & navigasi
│   ├── hooks/                  # Custom React hooks (useRealtimeQuery, useWaBridge, dll.)
│   ├── store/                  # Store client Zustand (useTransferStore)
│   ├── utils/                  # Helper barcode, error recovery, diskon, file share
│   ├── supabase.ts             # Supabase browser client (@supabase/ssr)
│   └── supabase-server.ts      # Supabase server client (@supabase/ssr)
├── supabase/
│   ├── README.md               # Penunjuk ke Single Source of Truth (bms-database)
│   └── docs/                   # Dokumentasi referensi void & re-deployment DB
├── types/                      # Definisi tipe TypeScript & skema database Postgres (supabase.ts)
└── worker/                     # Konfigurasi Service Worker (Serwist PWA)
```

---

## 📡 Referensi API Endpoints (`/app/api`)

Seluruh endpoint API kini dikonsolidasikan melalui dua catch-all dispatcher (`app/api/[[...slug]]/route.ts` dan `app/api/export/[...slug]/route.ts`) yang mendelegasikan ke `app/api/_handlers/*`:

| Endpoint | Method | Fungsi & Deskripsi |
| :--- | :---: | :--- |
| `/api/export/warehouse/surat-jalan/[id]` | `GET` | Render dan unduh dokumen PDF resmi Surat Jalan mutasi antar gudang |
| `/api/export/payroll/slip-gaji/[id]` | `GET` | Render dan unduh berkas PDF Slip Gaji karyawan |
| `/api/export/payroll/mutasi/[id]` | `GET` | Cetak laporan PDF mutasi kasbon / kas karyawan |
| `/api/export/inventory/return/[id]` | `GET` | Cetak bukti nota PDF retur barang penjualan |
| `/api/export/finance/ledger/csv` | `GET` | Ekspor data buku besar (general ledger) ke format CSV |
| `/api/export/analytics/csv` | `GET` | Ekspor laporan analitik penjualan & margin ke format CSV |
| `/api/export/kehadiran/csv` | `GET` | Ekspor rekapitulasi data kehadiran dan absensi dalam format CSV |
| `/api/loyalty/broadcast` | `POST` | Kirim pesan promosi WhatsApp massal ke pelanggan berdasarkan tier |
| `/api/pos/ota` | `GET` | Proxy metadata rilis OTA aplikasi POS desktop/mobile |
| `/api/print` | `POST` | Kirim perintah cetak baru ke spooler print server lokal |
| `/api/print/jobs/pending` | `GET` | Ambil daftar antrean pencetakan label barcode yang belum selesai |
| `/api/print/jobs/[id]` | `PATCH` | Perbarui status pekerjaan cetak |
| `/api/print/history` | `GET` | Ambil riwayat log pencetakan barcode dan status printer |
| `/api/push/subscribe` / `unsubscribe` | `POST` | Daftarkan atau batalkan langganan push browser (VAPID) |
| `/api/push/notify-pos-auth` | `POST` | Kirim notifikasi push saat ada kasir meminta otorisasi |
| `/api/push/notify-kasbon` | `POST` | Kirim notifikasi push atas pengajuan kasbon baru |
| `/api/push/notify-banding-absen` | `POST` | Kirim notifikasi push pengajuan/review banding absen |
| `/api/push/notify-pulang-awal` | `POST` | Kirim notifikasi push pengajuan izin pulang awal |
| `/api/push/notify-reminder` | `POST` | Kirim notifikasi push pengingat operasional terjadwal |
| `/api/push/notify-wa-status` | `POST` | Kirim notifikasi push perubahan status koneksi WA Bridge |
| `/api/push/test` | `POST` | Uji coba pengiriman push notification ke browser aktif |
| `/api/templates` & `/api/templates/[id]` | `GET, POST, PUT, DELETE` | CRUD konfigurasi master template label barcode |
| `/api/users`, `/api/users/[id]`, `/api/users/[id]/password` | `POST, PATCH, DELETE` | Manajemen akun pengguna, multi-role, dan reset kata sandi oleh Super Admin |
| `/api/wa-bridge/outbox` & `/api/wa-bridge/status` | `GET, PATCH, POST` | Pemantauan antrean `wa_outbox` dan pelaporan status koneksi WA Bridge |

---

## 🚀 Memulai (Getting Started)

### Prasyarat
- **Node.js:** Versi 24.x LTS (direkomendasikan untuk dev dan prod)
- **Package Manager:** npm (versi 10+)
- **Supabase:** Proyek Supabase Cloud atau instance Supabase lokal aktif

### Langkah Instalasi

1. **Clone Repositori:**
   ```bash
   git clone https://github.com/muhammadhafla/bms-bagus.git
   cd inventory
   ```

2. **Instal Seluruh Dependensi:**
   ```bash
   npm install
   ```

3. **Konfigurasi Environment (`.env.local`):**
   Salin berkas template lingkungan:
   ```bash
   cp .env.example .env.local
   ```
   Lengkapi nilai konfigurasi:
   ```env
   # --- Supabase Configuration ---
   NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key_here
   SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here

   # --- Application Domain & Webhook ---
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   WEBHOOK_SECRET=your_webhook_secret_here
   WA_BRIDGE_SECRET=your_wa_bridge_secret_here
   GITHUB_UPDATE_TOKEN=your_github_pat_here

   # --- Web Push (VAPID) ---
   # Dapat digenerate menggunakan: npx web-push generate-vapid-keys
   NEXT_PUBLIC_VAPID_PUBLIC_KEY=your_vapid_public_key_here
   VAPID_PRIVATE_KEY=your_vapid_private_key_here
   VAPID_SUBJECT=mailto:admin@example.com

   # --- Firebase FCM Service Account ---
   FIREBASE_PROJECT_ID=your_firebase_project_id
   FIREBASE_CLIENT_EMAIL=your_service_account_email@project.iam.gserviceaccount.com
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nyour_private_key_here\n-----END PRIVATE KEY-----\n"
   ```

4. **Jalankan Server Development:**
   ```bash
   npm run dev
   ```
   Buka peramban pada [http://localhost:3000](http://localhost:3000).

---

## 🧪 Script & Perintah Proyek

| Perintah | Deskripsi Tindakan |
| :--- | :--- |
| `npm run dev` | Menjalankan server pengembangan Next.js pada port default (3000) |
| `npm run build` | Melakukan kompilasi produksi aplikasi secara komprehensif |
| `npm run start` | Menjalankan server aplikasi hasil build produksi |
| `npm run tsc` | Menjalankan type-checking TypeScript tanpa emit file (`tsc --noEmit`) |
| `npm run lint` | Menjalankan ESLint untuk mengecek standar dan kualitas kode |
| `npm run format` | Memformat seluruh berkas kode secara konsisten dengan Prettier |
| `npm run test` | Menjalankan runner pengujian Vitest dalam mode watch interaktif |
| `npm run test:run` | Menjalankan seluruh test suite Vitest sekali jalan (Unit & API) |
| `npm run test:coverage` | Menjalankan test suite Vitest sekaligus menghasilkan laporan coverage |
| `npm run test:e2e` | Menjalankan suite end-to-end Playwright |
| `npm run test:e2e:ui` | Menjalankan runner Playwright dalam mode UI interaktif |

---

## 🔗 Ekosistem Repositori BMS

- **Database & Edge Functions (SSoT)**: [muhammadhafla/bms-database](https://github.com/muhammadhafla/bms-database)
- **Native POS (Windows, Linux, Android)**: [muhammadhafla/bms-native-pos](https://github.com/muhammadhafla/bms-native-pos)
- **WhatsApp Bridge Worker (Node.js)**: [muhammadhafla/bms-wa-bridge](https://github.com/muhammadhafla/bms-wa-bridge)
- **Aplikasi Member Kawan Bagus (Flutter)**: [muhammadhafla/kawan-bagus](https://github.com/muhammadhafla/kawan-bagus)

---

## 🛡️ Keamanan & Integritas Basis Data

1. **Zero Hardcoded Secrets:** Seluruh credential (RSA private keys, Supabase Service Role Key, API token) dikelola secara ketat melalui environment variable lokal (`.env.local`) yang tidak terdaftar di git.
2. **Postgres Row Level Security (RLS):** Seluruh tabel publik dilindungi oleh policy RLS ketat berbasis UUID pengguna dan array role yang valid.
3. **Atomic Stored Procedures & Triggers:** Transaksi berisiko tinggi (pemindahan stok, penukaran poin loyalty, tutup shift kasir, klaim otorisasi supervisor) wajib dieksekusi melalui fungsi database atomik untuk mencegah *race condition* dan inkonsistensi stok fisik.
4. **Audit Trail Mutasi Kas & Stok:** Setiap perubahan stok atau uang kas selalu merekam referensi ID, aktor penanggung jawab, timestamp, dan catatan tujuan secara permanen.

---

## 📱 Dukungan Progressive Web App (PWA)

Aplikasi dilengkapi modul PWA modern ditenagai oleh `@serwist/next`:
- **App Shell Caching:** Aset statis, ikon, dan styling dicache secara cerdas di sisi peramban klien untuk waktu muat halaman yang instan.
- **Offline Fallback UI (`/offline`):** Saat koneksi jaringan terputus tiba-tiba, antarmuka menyediakan layar panduan informatif tanpa menimbulkan galat *blank page*.
- **Installable Desktop/Mobile App:** Dapat diinstal langsung sebagai aplikasi mandiri (*standalone window*) pada Windows, macOS, Android, dan iOS.
