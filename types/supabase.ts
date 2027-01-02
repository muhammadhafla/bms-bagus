export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      banding_absen: {
        Row: {
          alasan: string
          bukti_path: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          jenis_banding: string
          kehadiran_id: string | null
          lokasi_id_diajukan: string | null
          lokasi_id_disetujui: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          status_hadir_sebelum: string | null
          tanggal: string
          updated_at: string
          user_id: string
          waktu_masuk_diajukan: string | null
          waktu_masuk_disetujui: string | null
          waktu_masuk_sebelum: string | null
          waktu_pulang_diajukan: string | null
          waktu_pulang_disetujui: string | null
          waktu_pulang_sebelum: string | null
        }
        ComputedFields: never
        Insert: {
          alasan: string
          bukti_path?: string | null
          catatan_admin?: string | null
          created_at?: string
          id?: string
          jenis_banding: string
          kehadiran_id?: string | null
          lokasi_id_diajukan?: string | null
          lokasi_id_disetujui?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          status_hadir_sebelum?: string | null
          tanggal: string
          updated_at?: string
          user_id: string
          waktu_masuk_diajukan?: string | null
          waktu_masuk_disetujui?: string | null
          waktu_masuk_sebelum?: string | null
          waktu_pulang_diajukan?: string | null
          waktu_pulang_disetujui?: string | null
          waktu_pulang_sebelum?: string | null
        }
        Update: {
          alasan?: string
          bukti_path?: string | null
          catatan_admin?: string | null
          created_at?: string
          id?: string
          jenis_banding?: string
          kehadiran_id?: string | null
          lokasi_id_diajukan?: string | null
          lokasi_id_disetujui?: string | null
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string
          status_hadir_sebelum?: string | null
          tanggal?: string
          updated_at?: string
          user_id?: string
          waktu_masuk_diajukan?: string | null
          waktu_masuk_disetujui?: string | null
          waktu_masuk_sebelum?: string | null
          waktu_pulang_diajukan?: string | null
          waktu_pulang_disetujui?: string | null
          waktu_pulang_sebelum?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "banding_absen_kehadiran_id_fkey"
            columns: ["kehadiran_id"]
            isOneToOne: false
            referencedRelation: "kehadiran"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banding_absen_lokasi_diajukan_fkey"
            columns: ["lokasi_id_diajukan"]
            isOneToOne: false
            referencedRelation: "lokasi_kerja"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banding_absen_lokasi_disetujui_fkey"
            columns: ["lokasi_id_disetujui"]
            isOneToOne: false
            referencedRelation: "lokasi_kerja"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banding_absen_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banding_absen_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "banding_absen_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "banding_absen_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
        ]
      }
      buku_besar: {
        Row: {
          created_at: string | null
          created_by: string | null
          gudang_id: string | null
          id: string
          keterangan: string
          nominal: number
          referensi_id: string | null
          sumber: Database["public"]["Enums"]["ledger_sumber"]
          tanggal: string
          tipe_transaksi: Database["public"]["Enums"]["ledger_tipe"]
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          keterangan: string
          nominal: number
          referensi_id?: string | null
          sumber: Database["public"]["Enums"]["ledger_sumber"]
          tanggal?: string
          tipe_transaksi: Database["public"]["Enums"]["ledger_tipe"]
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          keterangan?: string
          nominal?: number
          referensi_id?: string | null
          sumber?: Database["public"]["Enums"]["ledger_sumber"]
          tanggal?: string
          tipe_transaksi?: Database["public"]["Enums"]["ledger_tipe"]
        }
        Relationships: [
          {
            foreignKeyName: "buku_besar_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "buku_besar_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "buku_besar_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      crm_campaigns: {
        Row: {
          campaign_name: string
          created_at: string | null
          id: string
          sent_count: number | null
        }
        ComputedFields: never
        Insert: {
          campaign_name: string
          created_at?: string | null
          id?: string
          sent_count?: number | null
        }
        Update: {
          campaign_name?: string
          created_at?: string | null
          id?: string
          sent_count?: number | null
        }
        Relationships: []
      }
      crm_templates: {
        Row: {
          content: string
          created_at: string | null
          description: string | null
          id: string
          name: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string | null
          description?: string | null
          id?: string
          name: string
          updated_at?: string | null
        }
        Update: {
          content?: string
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      gudang: {
        Row: {
          alamat: string | null
          created_at: string
          id: string
          is_active: boolean
          is_default: boolean
          kode_gudang: string
          kontak_pj: string | null
          lokasi_kerja_id: string | null
          nama: string
          penanggung_jawab: string | null
          qrisly_is_sandbox: boolean | null
          qrisly_provider: string | null
          qrisly_qris_id: string | null
          qrisly_unique_amount: boolean | null
          tipe: Database["public"]["Enums"]["tipe_gudang"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alamat?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          kode_gudang: string
          kontak_pj?: string | null
          lokasi_kerja_id?: string | null
          nama: string
          penanggung_jawab?: string | null
          qrisly_is_sandbox?: boolean | null
          qrisly_provider?: string | null
          qrisly_qris_id?: string | null
          qrisly_unique_amount?: boolean | null
          tipe?: Database["public"]["Enums"]["tipe_gudang"]
          updated_at?: string
        }
        Update: {
          alamat?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          is_default?: boolean
          kode_gudang?: string
          kontak_pj?: string | null
          lokasi_kerja_id?: string | null
          nama?: string
          penanggung_jawab?: string | null
          qrisly_is_sandbox?: boolean | null
          qrisly_provider?: string | null
          qrisly_qris_id?: string | null
          qrisly_unique_amount?: boolean | null
          tipe?: Database["public"]["Enums"]["tipe_gudang"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gudang_lokasi_kerja_id_fkey"
            columns: ["lokasi_kerja_id"]
            isOneToOne: false
            referencedRelation: "lokasi_kerja"
            referencedColumns: ["id"]
          },
        ]
      }
      help_articles: {
        Row: {
          category: string
          content_md: string
          created_at: string | null
          created_by: string | null
          icon_name: string | null
          id: string
          is_published: boolean | null
          order_index: number | null
          slug: string
          storage_path: string | null
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category?: string
          content_md: string
          created_at?: string | null
          created_by?: string | null
          icon_name?: string | null
          id?: string
          is_published?: boolean | null
          order_index?: number | null
          slug: string
          storage_path?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          category?: string
          content_md?: string
          created_at?: string | null
          created_by?: string | null
          icon_name?: string | null
          id?: string
          is_published?: boolean | null
          order_index?: number | null
          slug?: string
          storage_path?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      inventory: {
        Row: {
          created_at: string | null
          created_by: string | null
          discontinued_at: string | null
          discontinued_by: string | null
          diskon: number | null
          harga_beli_terakhir: number | null
          harga_jual: number
          has_complimentary_items: boolean
          id: string
          id_kategori: string | null
          is_discontinued: boolean | null
          kode_barcode: string
          minimum_stock: number | null
          nama_barang: string
          slug: string | null
          snoozed_until: string | null
          stok: number | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          discontinued_at?: string | null
          discontinued_by?: string | null
          diskon?: number | null
          harga_beli_terakhir?: number | null
          harga_jual: number
          has_complimentary_items?: boolean
          id?: string
          id_kategori?: string | null
          is_discontinued?: boolean | null
          kode_barcode: string
          minimum_stock?: number | null
          nama_barang: string
          slug?: never
          snoozed_until?: string | null
          stok?: number | null
          unit?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          discontinued_at?: string | null
          discontinued_by?: string | null
          diskon?: number | null
          harga_beli_terakhir?: number | null
          harga_jual?: number
          has_complimentary_items?: boolean
          id?: string
          id_kategori?: string | null
          is_discontinued?: boolean | null
          kode_barcode?: string
          minimum_stock?: number | null
          nama_barang?: string
          slug?: never
          snoozed_until?: string | null
          stok?: number | null
          unit?: string | null
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "inventory_discontinued_by_fkey"
            columns: ["discontinued_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_discontinued_by_fkey"
            columns: ["discontinued_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "inventory_id_kategori_fkey"
            columns: ["id_kategori"]
            isOneToOne: false
            referencedRelation: "kategori"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_barcodes: {
        Row: {
          barcode: string
          created_at: string | null
          id: string
          inventory_id: string | null
          is_primary: boolean | null
        }
        ComputedFields: never
        Insert: {
          barcode: string
          created_at?: string | null
          id?: string
          inventory_id?: string | null
          is_primary?: boolean | null
        }
        Update: {
          barcode?: string
          created_at?: string | null
          id?: string
          inventory_id?: string | null
          is_primary?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_barcodes_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_barcodes_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_complimentary_items: {
        Row: {
          child_inventory_id: string
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          parent_inventory_id: string
          qty: number
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          child_inventory_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          parent_inventory_id: string
          qty: number
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          child_inventory_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          parent_inventory_id?: string
          qty?: number
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_complimentary_items_child_inventory_id_fkey"
            columns: ["child_inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_complimentary_items_child_inventory_id_fkey"
            columns: ["child_inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_complimentary_items_parent_inventory_id_fkey"
            columns: ["parent_inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_complimentary_items_parent_inventory_id_fkey"
            columns: ["parent_inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_stocks: {
        Row: {
          created_at: string
          gudang_id: string
          id: string
          inventory_id: string
          max_stok: number | null
          min_stok: number | null
          rak_lokasi: string | null
          stok: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          gudang_id: string
          id?: string
          inventory_id: string
          max_stok?: number | null
          min_stok?: number | null
          rak_lokasi?: string | null
          stok?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          gudang_id?: string
          id?: string
          inventory_id?: string
          max_stok?: number | null
          min_stok?: number | null
          rak_lokasi?: string | null
          stok?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "inventory_stocks_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stocks_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_stocks_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
        ]
      }
      karyawan: {
        Row: {
          created_at: string
          denda_telat_per_jam: number
          gaji_bulanan: number
          gaji_harian: number
          id: string
          jam_masuk: string
          jam_pulang: string
          jatah_libur_bulanan: number
          lembur_per_jam: number
          nama_bank: string | null
          no_rekening: string | null
          status_karyawan: string
          tipe_gaji: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          denda_telat_per_jam?: number
          gaji_bulanan?: number
          gaji_harian?: number
          id?: string
          jam_masuk?: string
          jam_pulang?: string
          jatah_libur_bulanan?: number
          lembur_per_jam?: number
          nama_bank?: string | null
          no_rekening?: string | null
          status_karyawan?: string
          tipe_gaji?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          denda_telat_per_jam?: number
          gaji_bulanan?: number
          gaji_harian?: number
          id?: string
          jam_masuk?: string
          jam_pulang?: string
          jatah_libur_bulanan?: number
          lembur_per_jam?: number
          nama_bank?: string | null
          no_rekening?: string | null
          status_karyawan?: string
          tipe_gaji?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "karyawan_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "karyawan_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
        ]
      }
      kas_log: {
        Row: {
          catatan: string | null
          created_at: string | null
          created_by: string | null
          gudang_id: string | null
          id: string
          jumlah: number
          kategori: string | null
          payment_method: string | null
          referensi_id: string | null
          shift_id: string | null
          tipe: string
        }
        ComputedFields: never
        Insert: {
          catatan?: string | null
          created_at?: string | null
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          jumlah: number
          kategori?: string | null
          payment_method?: string | null
          referensi_id?: string | null
          shift_id?: string | null
          tipe: string
        }
        Update: {
          catatan?: string | null
          created_at?: string | null
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          jumlah?: number
          kategori?: string | null
          payment_method?: string | null
          referensi_id?: string | null
          shift_id?: string | null
          tipe?: string
        }
        Relationships: [
          {
            foreignKeyName: "kas_log_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kas_log_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "kas_log_created_by_profiles_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kas_log_created_by_profiles_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "kas_log_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kas_log_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shift_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      kategori: {
        Row: {
          created_at: string | null
          id: string
          is_default: boolean
          nama: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_default?: boolean
          nama: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_default?: boolean
          nama?: string
        }
        Relationships: []
      }
      kehadiran: {
        Row: {
          accuracy_masuk: number | null
          accuracy_pulang: number | null
          alasan_pulang_awal: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          lat_masuk: number | null
          lat_pulang: number | null
          lng_masuk: number | null
          lng_pulang: number | null
          lokasi_masuk_id: string | null
          lokasi_pulang_id: string | null
          menit_kerja: number | null
          menit_lembur_aktual: number | null
          menit_lembur_disetujui: number | null
          menit_pulang_awal: number | null
          menit_telat: number | null
          status_hadir: string
          status_lembur: string
          status_pulang_awal: string
          tanggal: string
          user_id: string
          waktu_masuk: string | null
          waktu_pulang: string | null
          waktu_pulang_aktual: string | null
        }
        ComputedFields: never
        Insert: {
          accuracy_masuk?: number | null
          accuracy_pulang?: number | null
          alasan_pulang_awal?: string | null
          catatan_admin?: string | null
          created_at?: string
          id?: string
          lat_masuk?: number | null
          lat_pulang?: number | null
          lng_masuk?: number | null
          lng_pulang?: number | null
          lokasi_masuk_id?: string | null
          lokasi_pulang_id?: string | null
          menit_kerja?: number | null
          menit_lembur_aktual?: number | null
          menit_lembur_disetujui?: number | null
          menit_pulang_awal?: number | null
          menit_telat?: number | null
          status_hadir?: string
          status_lembur?: string
          status_pulang_awal?: string
          tanggal?: string
          user_id: string
          waktu_masuk?: string | null
          waktu_pulang?: string | null
          waktu_pulang_aktual?: string | null
        }
        Update: {
          accuracy_masuk?: number | null
          accuracy_pulang?: number | null
          alasan_pulang_awal?: string | null
          catatan_admin?: string | null
          created_at?: string
          id?: string
          lat_masuk?: number | null
          lat_pulang?: number | null
          lng_masuk?: number | null
          lng_pulang?: number | null
          lokasi_masuk_id?: string | null
          lokasi_pulang_id?: string | null
          menit_kerja?: number | null
          menit_lembur_aktual?: number | null
          menit_lembur_disetujui?: number | null
          menit_pulang_awal?: number | null
          menit_telat?: number | null
          status_hadir?: string
          status_lembur?: string
          status_pulang_awal?: string
          tanggal?: string
          user_id?: string
          waktu_masuk?: string | null
          waktu_pulang?: string | null
          waktu_pulang_aktual?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "kehadiran_lokasi_masuk_id_fkey"
            columns: ["lokasi_masuk_id"]
            isOneToOne: false
            referencedRelation: "lokasi_kerja"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kehadiran_lokasi_pulang_id_fkey"
            columns: ["lokasi_pulang_id"]
            isOneToOne: false
            referencedRelation: "lokasi_kerja"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kehadiran_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kehadiran_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
        ]
      }
      label_templates: {
        Row: {
          active: boolean | null
          content_json: NonNullable<Json>
          created_at: string | null
          id: string
          language: string
          name: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean | null
          content_json: NonNullable<Json>
          created_at?: string | null
          id?: string
          language: string
          name: string
        }
        Update: {
          active?: boolean | null
          content_json?: NonNullable<Json>
          created_at?: string | null
          id?: string
          language?: string
          name?: string
        }
        Relationships: []
      }
      lokasi_kerja: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          latitude: number
          longitude: number
          nama: string
          radius_meter: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          latitude: number
          longitude: number
          nama: string
          radius_meter?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          latitude?: number
          longitude?: number
          nama?: string
          radius_meter?: number
          updated_at?: string
        }
        Relationships: []
      }
      loyalty_settings: {
        Row: {
          created_at: string | null
          double_points_active: boolean | null
          double_points_days: number[] | null
          double_points_multiplier: number | null
          id: string
          is_redemption_locked: boolean
          max_active_vouchers_per_member: number
          monthly_budget_cap: number
          point_to_idr_ratio: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          double_points_active?: boolean | null
          double_points_days?: number[] | null
          double_points_multiplier?: number | null
          id?: string
          is_redemption_locked?: boolean
          max_active_vouchers_per_member?: number
          monthly_budget_cap?: number
          point_to_idr_ratio?: number
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          double_points_active?: boolean | null
          double_points_days?: number[] | null
          double_points_multiplier?: number | null
          id?: string
          is_redemption_locked?: boolean
          max_active_vouchers_per_member?: number
          monthly_budget_cap?: number
          point_to_idr_ratio?: number
          updated_at?: string | null
        }
        Relationships: []
      }
      member_fcm_tokens: {
        Row: {
          created_at: string | null
          device_info: Json | null
          fcm_token: string
          id: string
          member_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          device_info?: Json | null
          fcm_token: string
          id?: string
          member_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          device_info?: Json | null
          fcm_token?: string
          id?: string
          member_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "member_fcm_tokens_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_fcm_tokens_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "vw_customer_stats"
            referencedColumns: ["id"]
          },
        ]
      }
      member_otp_sessions: {
        Row: {
          attempts: number | null
          created_at: string | null
          expires_at: string
          id: string
          otp_code: string
          phone: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number | null
          created_at?: string | null
          expires_at: string
          id?: string
          otp_code: string
          phone: string
        }
        Update: {
          attempts?: number | null
          created_at?: string | null
          expires_at?: string
          id?: string
          otp_code?: string
          phone?: string
        }
        Relationships: []
      }
      member_tiers: {
        Row: {
          benefits: Json | null
          created_at: string | null
          discount_percentage: number | null
          id: string
          min_points_required: number | null
          min_purchase_amount: number | null
          name: string
          point_multiplier: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          benefits?: Json | null
          created_at?: string | null
          discount_percentage?: number | null
          id?: string
          min_points_required?: number | null
          min_purchase_amount?: number | null
          name: string
          point_multiplier?: number | null
          updated_at?: string | null
        }
        Update: {
          benefits?: Json | null
          created_at?: string | null
          discount_percentage?: number | null
          id?: string
          min_points_required?: number | null
          min_purchase_amount?: number | null
          name?: string
          point_multiplier?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      member_vouchers: {
        Row: {
          created_at: string | null
          discount_nominal: number | null
          expires_at: string
          id: string
          id_member: string
          id_reward: string | null
          min_purchase_amount: number | null
          status: string | null
          title: string
          used_at: string | null
          voucher_code: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          discount_nominal?: number | null
          expires_at: string
          id?: string
          id_member: string
          id_reward?: string | null
          min_purchase_amount?: number | null
          status?: string | null
          title: string
          used_at?: string | null
          voucher_code: string
        }
        Update: {
          created_at?: string | null
          discount_nominal?: number | null
          expires_at?: string
          id?: string
          id_member?: string
          id_reward?: string | null
          min_purchase_amount?: number | null
          status?: string | null
          title?: string
          used_at?: string | null
          voucher_code?: string
        }
        Relationships: [
          {
            foreignKeyName: "member_vouchers_id_member_fkey"
            columns: ["id_member"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_vouchers_id_member_fkey"
            columns: ["id_member"]
            isOneToOne: false
            referencedRelation: "vw_customer_stats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "member_vouchers_id_reward_fkey"
            columns: ["id_reward"]
            isOneToOne: false
            referencedRelation: "point_rewards"
            referencedColumns: ["id"]
          },
        ]
      }
      members: {
        Row: {
          created_at: string | null
          id: string
          name: string
          points: number | null
          prefer_digital_receipt: boolean | null
          tier_id: string | null
          tier_points: number | null
          total_spent: number | null
          updated_at: string | null
          visit_count: number | null
          whatsapp_number: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          name: string
          points?: number | null
          prefer_digital_receipt?: boolean | null
          tier_id?: string | null
          tier_points?: number | null
          total_spent?: number | null
          updated_at?: string | null
          visit_count?: number | null
          whatsapp_number: string
        }
        Update: {
          created_at?: string | null
          id?: string
          name?: string
          points?: number | null
          prefer_digital_receipt?: boolean | null
          tier_id?: string | null
          tier_points?: number | null
          total_spent?: number | null
          updated_at?: string | null
          visit_count?: number | null
          whatsapp_number?: string
        }
        Relationships: [
          {
            foreignKeyName: "members_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "member_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      ocr_scan_logs: {
        Row: {
          created_at: string
          duration_ms: number
          error_code: string | null
          error_message: string | null
          event_type: string
          http_status: number | null
          id: string
          image_count: number | null
          item_count: number | null
          meta: NonNullable<Json>
          mode: string | null
          model_used: string
          status: string
          total_bytes: number | null
          upstream_status: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number
          error_code?: string | null
          error_message?: string | null
          event_type: string
          http_status?: number | null
          id?: string
          image_count?: number | null
          item_count?: number | null
          meta?: NonNullable<Json>
          mode?: string | null
          model_used: string
          status: string
          total_bytes?: number | null
          upstream_status?: number | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          duration_ms?: number
          error_code?: string | null
          error_message?: string | null
          event_type?: string
          http_status?: number | null
          id?: string
          image_count?: number | null
          item_count?: number | null
          meta?: NonNullable<Json>
          mode?: string | null
          model_used?: string
          status?: string
          total_bytes?: number | null
          upstream_status?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      payroll_mutasi: {
        Row: {
          created_at: string
          id: string
          jenis: Database["public"]["Enums"]["payroll_mutasi_jenis"]
          kategori: Database["public"]["Enums"]["payroll_mutasi_kategori"]
          keterangan: string | null
          nominal: number
          referensi_id: string | null
          status: Database["public"]["Enums"]["payroll_mutasi_status"]
          tanggal: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          jenis: Database["public"]["Enums"]["payroll_mutasi_jenis"]
          kategori: Database["public"]["Enums"]["payroll_mutasi_kategori"]
          keterangan?: string | null
          nominal: number
          referensi_id?: string | null
          status?: Database["public"]["Enums"]["payroll_mutasi_status"]
          tanggal?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          jenis?: Database["public"]["Enums"]["payroll_mutasi_jenis"]
          kategori?: Database["public"]["Enums"]["payroll_mutasi_kategori"]
          keterangan?: string | null
          nominal?: number
          referensi_id?: string | null
          status?: Database["public"]["Enums"]["payroll_mutasi_status"]
          tanggal?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payroll_mutasi_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payroll_mutasi_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
        ]
      }
      pembelian: {
        Row: {
          created_at: string | null
          created_by: string | null
          diskon_nominal: number | null
          diskon_persen: number | null
          gudang_id: string | null
          id: string
          idempotency_key: string | null
          nomor_nota: string | null
          note: string | null
          potongan_retur: number
          subtotal_sebelum_diskon: number | null
          supplier_id: string | null
          supplier_nama: string | null
          tanggal: string
          total_diskon_item: number | null
          total_sistem: number | null
          total_supplier: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          diskon_nominal?: number | null
          diskon_persen?: number | null
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          nomor_nota?: string | null
          note?: string | null
          potongan_retur?: number
          subtotal_sebelum_diskon?: number | null
          supplier_id?: string | null
          supplier_nama?: string | null
          tanggal: string
          total_diskon_item?: number | null
          total_sistem?: number | null
          total_supplier?: number | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          diskon_nominal?: number | null
          diskon_persen?: number | null
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          nomor_nota?: string | null
          note?: string | null
          potongan_retur?: number
          subtotal_sebelum_diskon?: number | null
          supplier_id?: string | null
          supplier_nama?: string | null
          tanggal?: string
          total_diskon_item?: number | null
          total_sistem?: number | null
          total_supplier?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "pembelian_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pembelian_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "pembelian_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pembelian_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier"
            referencedColumns: ["id"]
          },
        ]
      }
      pembelian_items: {
        Row: {
          diskon: number | null
          diskon_persen: number | null
          harga_beli: number
          harga_final: number
          id: string
          inventory_id: string
          nama_barang: string
          pembelian_id: string
          qty: number
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          diskon?: number | null
          diskon_persen?: number | null
          harga_beli: number
          harga_final: number
          id?: string
          inventory_id: string
          nama_barang: string
          pembelian_id: string
          qty: number
          sort_order?: number
        }
        Update: {
          diskon?: number | null
          diskon_persen?: number | null
          harga_beli?: number
          harga_final?: number
          id?: string
          inventory_id?: string
          nama_barang?: string
          pembelian_id?: string
          qty?: number
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "pembelian_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pembelian_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pembelian_items_pembelian_id_fkey"
            columns: ["pembelian_id"]
            isOneToOne: false
            referencedRelation: "pembelian"
            referencedColumns: ["id"]
          },
        ]
      }
      pembelian_return: {
        Row: {
          created_at: string
          created_by: string
          gudang_id: string | null
          id: string
          idempotency_key: string | null
          metode_kompensasi: string
          nominal_kompensasi: number
          nominal_terpakai: number
          note: string | null
          pembelian_id: string | null
          rejected_at: string | null
          rejected_by: string | null
          rejection_note: string | null
          settled_at: string | null
          settled_by: string | null
          settled_tanggal: string | null
          status_kompensasi: string
          supplier_id: string
          supplier_nama: string
          tanggal: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          metode_kompensasi?: string
          nominal_kompensasi?: number
          nominal_terpakai?: number
          note?: string | null
          pembelian_id?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_note?: string | null
          settled_at?: string | null
          settled_by?: string | null
          settled_tanggal?: string | null
          status_kompensasi?: string
          supplier_id: string
          supplier_nama: string
          tanggal: string
        }
        Update: {
          created_at?: string
          created_by?: string
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          metode_kompensasi?: string
          nominal_kompensasi?: number
          nominal_terpakai?: number
          note?: string | null
          pembelian_id?: string | null
          rejected_at?: string | null
          rejected_by?: string | null
          rejection_note?: string | null
          settled_at?: string | null
          settled_by?: string | null
          settled_tanggal?: string | null
          status_kompensasi?: string
          supplier_id?: string
          supplier_nama?: string
          tanggal?: string
        }
        Relationships: [
          {
            foreignKeyName: "pembelian_return_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pembelian_return_pembelian_id_fkey"
            columns: ["pembelian_id"]
            isOneToOne: false
            referencedRelation: "pembelian"
            referencedColumns: ["id"]
          },
        ]
      }
      pembelian_return_allocations: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          nominal: number
          pembelian_id: string
          pembelian_return_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          nominal: number
          pembelian_id: string
          pembelian_return_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          nominal?: number
          pembelian_id?: string
          pembelian_return_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "pembelian_return_allocations_pembelian_id_fkey"
            columns: ["pembelian_id"]
            isOneToOne: false
            referencedRelation: "pembelian"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pembelian_return_allocations_pembelian_return_id_fkey"
            columns: ["pembelian_return_id"]
            isOneToOne: false
            referencedRelation: "pembelian_return"
            referencedColumns: ["id"]
          },
        ]
      }
      pembelian_return_items: {
        Row: {
          diskon: number
          harga_beli: number
          harga_final: number
          id: string
          inventory_id: string
          nama_barang: string
          pembelian_item_id: string | null
          pembelian_return_id: string
          qty: number
          qty_ditolak_restock: number
          qty_ditolak_writeoff: number
          rejection_reason: string | null
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          diskon?: number
          harga_beli: number
          harga_final: number
          id?: string
          inventory_id: string
          nama_barang: string
          pembelian_item_id?: string | null
          pembelian_return_id: string
          qty: number
          qty_ditolak_restock?: number
          qty_ditolak_writeoff?: number
          rejection_reason?: string | null
          voided_at?: string | null
        }
        Update: {
          diskon?: number
          harga_beli?: number
          harga_final?: number
          id?: string
          inventory_id?: string
          nama_barang?: string
          pembelian_item_id?: string | null
          pembelian_return_id?: string
          qty?: number
          qty_ditolak_restock?: number
          qty_ditolak_writeoff?: number
          rejection_reason?: string | null
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pembelian_return_items_pembelian_item_id_fkey"
            columns: ["pembelian_item_id"]
            isOneToOne: false
            referencedRelation: "pembelian_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pembelian_return_items_pembelian_return_id_fkey"
            columns: ["pembelian_return_id"]
            isOneToOne: false
            referencedRelation: "pembelian_return"
            referencedColumns: ["id"]
          },
        ]
      }
      pengeluaran_gudang: {
        Row: {
          approved_at: string | null
          approved_by: string | null
          catatan: string | null
          created_at: string
          created_by: string | null
          gudang_id: string
          id: string
          nomor_dokumen: string
          rejected_note: string | null
          status: string
          tanggal: string
          tipe: Database["public"]["Enums"]["tipe_pengeluaran_gudang"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_at?: string | null
          approved_by?: string | null
          catatan?: string | null
          created_at?: string
          created_by?: string | null
          gudang_id: string
          id?: string
          nomor_dokumen: string
          rejected_note?: string | null
          status?: string
          tanggal?: string
          tipe: Database["public"]["Enums"]["tipe_pengeluaran_gudang"]
          updated_at?: string
        }
        Update: {
          approved_at?: string | null
          approved_by?: string | null
          catatan?: string | null
          created_at?: string
          created_by?: string | null
          gudang_id?: string
          id?: string
          nomor_dokumen?: string
          rejected_note?: string | null
          status?: string
          tanggal?: string
          tipe?: Database["public"]["Enums"]["tipe_pengeluaran_gudang"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "pengeluaran_gudang_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pengeluaran_gudang_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "pengeluaran_gudang_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pengeluaran_gudang_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "pengeluaran_gudang_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      pengeluaran_gudang_items: {
        Row: {
          alasan: string | null
          created_at: string
          harga_pokok: number
          id: string
          inventory_id: string
          pengeluaran_id: string
          qty: number
        }
        ComputedFields: never
        Insert: {
          alasan?: string | null
          created_at?: string
          harga_pokok?: number
          id?: string
          inventory_id: string
          pengeluaran_id: string
          qty: number
        }
        Update: {
          alasan?: string | null
          created_at?: string
          harga_pokok?: number
          id?: string
          inventory_id?: string
          pengeluaran_id?: string
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "pengeluaran_gudang_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pengeluaran_gudang_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pengeluaran_gudang_items_pengeluaran_id_fkey"
            columns: ["pengeluaran_id"]
            isOneToOne: false
            referencedRelation: "pengeluaran_gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      pengeluaran_operasional: {
        Row: {
          created_at: string | null
          created_by: string | null
          gudang_id: string | null
          id: string
          kategori: string
          keterangan: string | null
          metode_pembayaran: string | null
          nominal: number
          tanggal: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          kategori: string
          keterangan?: string | null
          metode_pembayaran?: string | null
          nominal: number
          tanggal?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          kategori?: string
          keterangan?: string | null
          metode_pembayaran?: string | null
          nominal?: number
          tanggal?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pengeluaran_operasional_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pengeluaran_operasional_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "pengeluaran_operasional_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      penjualan: {
        Row: {
          cash_amount: number | null
          created_at: string | null
          created_by: string | null
          discount_member_amount: number | null
          diskon_nominal: number | null
          diskon_persen: number | null
          gudang_id: string | null
          id: string
          idempotency_key: string | null
          kembalian: number | null
          member_id: string | null
          nomor_struk: string | null
          paid_at: string | null
          payment_method: string | null
          points_earned: number | null
          points_redeemed: number | null
          qris_amount: number | null
          qris_history_id: number | null
          qris_unique_code: number | null
          receipt_sent_via_wa: boolean | null
          refunded_at: string | null
          shift_id: string | null
          status: string
          subtotal_sebelum_diskon: number | null
          tanggal: string
          total: number
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          cash_amount?: number | null
          created_at?: string | null
          created_by?: string | null
          discount_member_amount?: number | null
          diskon_nominal?: number | null
          diskon_persen?: number | null
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          kembalian?: number | null
          member_id?: string | null
          nomor_struk?: string | null
          paid_at?: string | null
          payment_method?: string | null
          points_earned?: number | null
          points_redeemed?: number | null
          qris_amount?: number | null
          qris_history_id?: number | null
          qris_unique_code?: number | null
          receipt_sent_via_wa?: boolean | null
          refunded_at?: string | null
          shift_id?: string | null
          status?: string
          subtotal_sebelum_diskon?: number | null
          tanggal: string
          total?: number
          voided_at?: string | null
        }
        Update: {
          cash_amount?: number | null
          created_at?: string | null
          created_by?: string | null
          discount_member_amount?: number | null
          diskon_nominal?: number | null
          diskon_persen?: number | null
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          kembalian?: number | null
          member_id?: string | null
          nomor_struk?: string | null
          paid_at?: string | null
          payment_method?: string | null
          points_earned?: number | null
          points_redeemed?: number | null
          qris_amount?: number | null
          qris_history_id?: number | null
          qris_unique_code?: number | null
          receipt_sent_via_wa?: boolean | null
          refunded_at?: string | null
          shift_id?: string | null
          status?: string
          subtotal_sebelum_diskon?: number | null
          tanggal?: string
          total?: number
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "penjualan_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "penjualan_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "members"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_member_id_fkey"
            columns: ["member_id"]
            isOneToOne: false
            referencedRelation: "vw_customer_stats"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shift_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      penjualan_items: {
        Row: {
          cost_at_sale: number
          created_at: string
          diskon: number
          harga_final: number
          harga_jual: number
          id: string
          inventory_id: string
          is_complimentary: boolean
          nama_barang: string
          penjualan_id: string
          qty: number
        }
        ComputedFields: never
        Insert: {
          cost_at_sale: number
          created_at?: string
          diskon?: number
          harga_final: number
          harga_jual: number
          id?: string
          inventory_id: string
          is_complimentary?: boolean
          nama_barang: string
          penjualan_id: string
          qty: number
        }
        Update: {
          cost_at_sale?: number
          created_at?: string
          diskon?: number
          harga_final?: number
          harga_jual?: number
          id?: string
          inventory_id?: string
          is_complimentary?: boolean
          nama_barang?: string
          penjualan_id?: string
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "penjualan_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_items_penjualan_id_fkey"
            columns: ["penjualan_id"]
            isOneToOne: false
            referencedRelation: "penjualan"
            referencedColumns: ["id"]
          },
        ]
      }
      penjualan_return: {
        Row: {
          created_at: string
          created_by: string
          gudang_id: string | null
          id: string
          idempotency_key: string | null
          note: string | null
          penjualan_id: string
          tanggal: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          note?: string | null
          penjualan_id: string
          tanggal: string
        }
        Update: {
          created_at?: string
          created_by?: string
          gudang_id?: string | null
          id?: string
          idempotency_key?: string | null
          note?: string | null
          penjualan_id?: string
          tanggal?: string
        }
        Relationships: [
          {
            foreignKeyName: "penjualan_return_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_return_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "penjualan_return_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_return_penjualan_id_fkey"
            columns: ["penjualan_id"]
            isOneToOne: false
            referencedRelation: "penjualan"
            referencedColumns: ["id"]
          },
        ]
      }
      penjualan_return_items: {
        Row: {
          cost_at_sale: number
          created_at: string
          diskon: number
          harga_final: number
          harga_jual: number
          id: string
          inventory_id: string
          is_complimentary: boolean
          nama_barang: string
          penjualan_item_id: string | null
          penjualan_return_id: string
          qty: number
        }
        ComputedFields: never
        Insert: {
          cost_at_sale: number
          created_at?: string
          diskon?: number
          harga_final: number
          harga_jual: number
          id?: string
          inventory_id: string
          is_complimentary?: boolean
          nama_barang: string
          penjualan_item_id?: string | null
          penjualan_return_id: string
          qty: number
        }
        Update: {
          cost_at_sale?: number
          created_at?: string
          diskon?: number
          harga_final?: number
          harga_jual?: number
          id?: string
          inventory_id?: string
          is_complimentary?: boolean
          nama_barang?: string
          penjualan_item_id?: string | null
          penjualan_return_id?: string
          qty?: number
        }
        Relationships: [
          {
            foreignKeyName: "penjualan_return_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_return_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_return_items_penjualan_item_id_fkey"
            columns: ["penjualan_item_id"]
            isOneToOne: false
            referencedRelation: "penjualan_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "penjualan_return_items_penjualan_return_id_fkey"
            columns: ["penjualan_return_id"]
            isOneToOne: false
            referencedRelation: "penjualan_return"
            referencedColumns: ["id"]
          },
        ]
      }
      point_rewards: {
        Row: {
          created_at: string | null
          description: string | null
          discount_nominal: number | null
          id: string
          image_url: string | null
          is_active: boolean | null
          max_claims_per_member: number | null
          min_purchase_amount: number | null
          points_required: number
          reward_type: string | null
          stock: number | null
          title: string
          updated_at: string | null
          valid_days: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          discount_nominal?: number | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          max_claims_per_member?: number | null
          min_purchase_amount?: number | null
          points_required: number
          reward_type?: string | null
          stock?: number | null
          title: string
          updated_at?: string | null
          valid_days?: number | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          discount_nominal?: number | null
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          max_claims_per_member?: number | null
          min_purchase_amount?: number | null
          points_required?: number
          reward_type?: string | null
          stock?: number | null
          title?: string
          updated_at?: string | null
          valid_days?: number | null
        }
        Relationships: []
      }
      pos_authorizations: {
        Row: {
          action_metadata: Json | null
          action_type: string
          attempt_count: number
          cashier_id: string
          cashier_name: string
          claimed_at: string | null
          claimed_by_id: string | null
          claimed_by_name: string | null
          consumed_by_penjualan_id: string | null
          created_at: string
          device_name: string | null
          expires_at: string
          gudang_id: string | null
          gudang_name: string | null
          id: string
          max_attempts: number
          pin_code: string
          rejected_by_id: string | null
          rejected_by_name: string | null
          status: string
          updated_at: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          action_metadata?: Json | null
          action_type?: string
          attempt_count?: number
          cashier_id: string
          cashier_name: string
          claimed_at?: string | null
          claimed_by_id?: string | null
          claimed_by_name?: string | null
          consumed_by_penjualan_id?: string | null
          created_at?: string
          device_name?: string | null
          expires_at: string
          gudang_id?: string | null
          gudang_name?: string | null
          id?: string
          max_attempts?: number
          pin_code: string
          rejected_by_id?: string | null
          rejected_by_name?: string | null
          status?: string
          updated_at?: string
          used_at?: string | null
        }
        Update: {
          action_metadata?: Json | null
          action_type?: string
          attempt_count?: number
          cashier_id?: string
          cashier_name?: string
          claimed_at?: string | null
          claimed_by_id?: string | null
          claimed_by_name?: string | null
          consumed_by_penjualan_id?: string | null
          created_at?: string
          device_name?: string | null
          expires_at?: string
          gudang_id?: string | null
          gudang_name?: string | null
          id?: string
          max_attempts?: number
          pin_code?: string
          rejected_by_id?: string | null
          rejected_by_name?: string | null
          status?: string
          updated_at?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pos_authorizations_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      print_jobs: {
        Row: {
          claimed_at: string | null
          created_at: string | null
          device_name: string | null
          error_message: string | null
          gudang_id: string
          id: string
          payload_json: NonNullable<Json>
          printed_at: string | null
          status: string
          template_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string | null
          created_at?: string | null
          device_name?: string | null
          error_message?: string | null
          gudang_id: string
          id?: string
          payload_json: NonNullable<Json>
          printed_at?: string | null
          status?: string
          template_id: string
        }
        Update: {
          claimed_at?: string | null
          created_at?: string | null
          device_name?: string | null
          error_message?: string | null
          gudang_id?: string
          id?: string
          payload_json?: NonNullable<Json>
          printed_at?: string | null
          status?: string
          template_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "print_jobs_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "print_jobs_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "label_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string | null
          default_gudang_id: string | null
          email: string | null
          id: string
          last_sign_in_at: string | null
          nama: string | null
          roles: string[] | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string | null
          default_gudang_id?: string | null
          email?: string | null
          id: string
          last_sign_in_at?: string | null
          nama?: string | null
          roles?: string[] | null
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string | null
          default_gudang_id?: string | null
          email?: string | null
          id?: string
          last_sign_in_at?: string | null
          nama?: string | null
          roles?: string[] | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_default_gudang_id_fkey"
            columns: ["default_gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      promosi: {
        Row: {
          created_at: string | null
          created_by: string | null
          id: string
          is_member_only: boolean
          nama: string
          status: string
          tanggal_mulai: string
          tanggal_selesai: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_member_only?: boolean
          nama: string
          status?: string
          tanggal_mulai: string
          tanggal_selesai: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          id?: string
          is_member_only?: boolean
          nama?: string
          status?: string
          tanggal_mulai?: string
          tanggal_selesai?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      promosi_items: {
        Row: {
          created_at: string | null
          diskon_nominal: number
          id: string
          inventory_id: string
          promosi_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          diskon_nominal?: number
          id?: string
          inventory_id: string
          promosi_id: string
        }
        Update: {
          created_at?: string | null
          diskon_nominal?: number
          id?: string
          inventory_id?: string
          promosi_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "promosi_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promosi_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "promosi_items_promosi_id_fkey"
            columns: ["promosi_id"]
            isOneToOne: false
            referencedRelation: "promosi"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth_key: string
          created_at: string | null
          endpoint: string
          id: string
          p256dh_key: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth_key: string
          created_at?: string | null
          endpoint: string
          id?: string
          p256dh_key: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          auth_key?: string
          created_at?: string | null
          endpoint?: string
          id?: string
          p256dh_key?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      receipt_templates: {
        Row: {
          created_at: string | null
          gudang_id: string | null
          id: string
          is_active: boolean | null
          name: string
          schema_version: number
          template: NonNullable<Json>
          type: Database["public"]["Enums"]["receipt_type"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          gudang_id?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          schema_version?: number
          template: NonNullable<Json>
          type: Database["public"]["Enums"]["receipt_type"]
          updated_at?: string
        }
        Update: {
          created_at?: string | null
          gudang_id?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          schema_version?: number
          template?: NonNullable<Json>
          type?: Database["public"]["Enums"]["receipt_type"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receipt_templates_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      shift_sessions: {
        Row: {
          actual_cash: number | null
          cash_difference: number | null
          close_reason: string | null
          closing_cash: number | null
          created_at: string | null
          device_name: string | null
          end_time: string | null
          expected_cash: number | null
          gudang_id: string | null
          gudang_name: string | null
          id: string
          kasir_id: string
          kasir_name: string
          opening_cash: number
          platform: string | null
          report_snapshot: Json | null
          retained_cash: number | null
          start_time: string
          status: string
          total_cash_in: number | null
          total_cash_out: number | null
          total_cash_sales: number | null
          total_non_cash_sales: number | null
          total_returns: number | null
          total_transactions: number | null
        }
        ComputedFields: never
        Insert: {
          actual_cash?: number | null
          cash_difference?: number | null
          close_reason?: string | null
          closing_cash?: number | null
          created_at?: string | null
          device_name?: string | null
          end_time?: string | null
          expected_cash?: number | null
          gudang_id?: string | null
          gudang_name?: string | null
          id: string
          kasir_id: string
          kasir_name: string
          opening_cash?: number
          platform?: string | null
          report_snapshot?: Json | null
          retained_cash?: number | null
          start_time: string
          status?: string
          total_cash_in?: number | null
          total_cash_out?: number | null
          total_cash_sales?: number | null
          total_non_cash_sales?: number | null
          total_returns?: number | null
          total_transactions?: number | null
        }
        Update: {
          actual_cash?: number | null
          cash_difference?: number | null
          close_reason?: string | null
          closing_cash?: number | null
          created_at?: string | null
          device_name?: string | null
          end_time?: string | null
          expected_cash?: number | null
          gudang_id?: string | null
          gudang_name?: string | null
          id?: string
          kasir_id?: string
          kasir_name?: string
          opening_cash?: number
          platform?: string | null
          report_snapshot?: Json | null
          retained_cash?: number | null
          start_time?: string
          status?: string
          total_cash_in?: number | null
          total_cash_out?: number | null
          total_cash_sales?: number | null
          total_non_cash_sales?: number | null
          total_returns?: number | null
          total_transactions?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "shift_sessions_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      slip_gaji: {
        Row: {
          created_at: string
          dibayar_pada: string | null
          gaji_bersih: number
          gaji_bulanan: number
          id: string
          periode_bulan: string
          saldo_awal: number | null
          sisa_saldo_akhir: number | null
          status_pembayaran: string
          tipe_gaji: string
          total_bonus: number
          total_denda_telat: number
          total_gaji_harian: number
          total_gaji_lembur: number
          total_hari_hadir: number
          total_hari_libur: number
          total_jam_lembur: number
          total_jam_telat: number
          total_penarikan: number | null
          total_pendapatan_bersih: number | null
          total_potongan_kasbon: number
          total_potongan_lain: number
          total_potongan_libur: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dibayar_pada?: string | null
          gaji_bersih?: number
          gaji_bulanan?: number
          id?: string
          periode_bulan: string
          saldo_awal?: number | null
          sisa_saldo_akhir?: number | null
          status_pembayaran?: string
          tipe_gaji?: string
          total_bonus?: number
          total_denda_telat?: number
          total_gaji_harian?: number
          total_gaji_lembur?: number
          total_hari_hadir?: number
          total_hari_libur?: number
          total_jam_lembur?: number
          total_jam_telat?: number
          total_penarikan?: number | null
          total_pendapatan_bersih?: number | null
          total_potongan_kasbon?: number
          total_potongan_lain?: number
          total_potongan_libur?: number
          user_id: string
        }
        Update: {
          created_at?: string
          dibayar_pada?: string | null
          gaji_bersih?: number
          gaji_bulanan?: number
          id?: string
          periode_bulan?: string
          saldo_awal?: number | null
          sisa_saldo_akhir?: number | null
          status_pembayaran?: string
          tipe_gaji?: string
          total_bonus?: number
          total_denda_telat?: number
          total_gaji_harian?: number
          total_gaji_lembur?: number
          total_hari_hadir?: number
          total_hari_libur?: number
          total_jam_lembur?: number
          total_jam_telat?: number
          total_penarikan?: number | null
          total_pendapatan_bersih?: number | null
          total_potongan_kasbon?: number
          total_potongan_lain?: number
          total_potongan_libur?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "slip_gaji_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slip_gaji_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
        ]
      }
      stock_adjustments: {
        Row: {
          adjustment_qty: number
          adjustment_type: string
          created_at: string | null
          created_by: string
          id: string
          inventory_id: string
          note: string | null
          reason: string
          stock_opname_item_id: string | null
        }
        ComputedFields: never
        Insert: {
          adjustment_qty: number
          adjustment_type: string
          created_at?: string | null
          created_by: string
          id?: string
          inventory_id: string
          note?: string | null
          reason: string
          stock_opname_item_id?: string | null
        }
        Update: {
          adjustment_qty?: number
          adjustment_type?: string
          created_at?: string | null
          created_by?: string
          id?: string
          inventory_id?: string
          note?: string | null
          reason?: string
          stock_opname_item_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "stock_adjustments_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_adjustments_stock_opname_item_id_fkey"
            columns: ["stock_opname_item_id"]
            isOneToOne: false
            referencedRelation: "stock_opname_items"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          created_at: string | null
          gudang_id: string | null
          gudang_tujuan_id: string | null
          id: string
          inventory_id: string
          qty: number | null
          referensi: string | null
          tipe: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          gudang_id?: string | null
          gudang_tujuan_id?: string | null
          id?: string
          inventory_id: string
          qty?: number | null
          referensi?: string | null
          tipe: string
        }
        Update: {
          created_at?: string | null
          gudang_id?: string | null
          gudang_tujuan_id?: string | null
          id?: string
          inventory_id?: string
          qty?: number | null
          referensi?: string | null
          tipe?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_gudang_tujuan_id_fkey"
            columns: ["gudang_tujuan_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_opname: {
        Row: {
          approved_by: string | null
          created_at: string | null
          created_by: string
          gudang_id: string | null
          id: string
          note: string | null
          opname_date: string
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string | null
          created_by: string
          gudang_id?: string | null
          id?: string
          note?: string | null
          opname_date: string
          status?: string
          updated_at?: string | null
        }
        Update: {
          approved_by?: string | null
          created_at?: string | null
          created_by?: string
          gudang_id?: string | null
          id?: string
          note?: string | null
          opname_date?: string
          status?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_opname_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_opname_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "stock_opname_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_opname_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "stock_opname_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_opname_items: {
        Row: {
          adjusted: boolean | null
          created_at: string | null
          difference: number
          id: string
          inventory_id: string
          note: string | null
          physical_stock: number
          reason: string | null
          stock_opname_id: string
          system_stock: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          adjusted?: boolean | null
          created_at?: string | null
          difference: number
          id?: string
          inventory_id: string
          note?: string | null
          physical_stock: number
          reason?: string | null
          stock_opname_id: string
          system_stock: number
          updated_at?: string | null
        }
        Update: {
          adjusted?: boolean | null
          created_at?: string | null
          difference?: number
          id?: string
          inventory_id?: string
          note?: string | null
          physical_stock?: number
          reason?: string | null
          stock_opname_id?: string
          system_stock?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stock_opname_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_opname_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_opname_items_stock_opname_id_fkey"
            columns: ["stock_opname_id"]
            isOneToOne: false
            referencedRelation: "stock_opname"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier: {
        Row: {
          alamat: string | null
          created_at: string | null
          id: string
          is_active: boolean
          kontak: string | null
          nama: string
          ocr_custom_note: string | null
        }
        ComputedFields: never
        Insert: {
          alamat?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean
          kontak?: string | null
          nama: string
          ocr_custom_note?: string | null
        }
        Update: {
          alamat?: string | null
          created_at?: string | null
          id?: string
          is_active?: boolean
          kontak?: string | null
          nama?: string
          ocr_custom_note?: string | null
        }
        Relationships: []
      }
      supplier_inquiries: {
        Row: {
          catatan: string | null
          converted_at: string | null
          created_at: string
          created_by: string | null
          gudang_id: string | null
          id: string
          inquiry_group_id: string | null
          nomor_inquiry: string
          quoted_at: string | null
          sent_at: string | null
          status: string
          supplier_id: string | null
          tanggal: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          catatan?: string | null
          converted_at?: string | null
          created_at?: string
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          inquiry_group_id?: string | null
          nomor_inquiry: string
          quoted_at?: string | null
          sent_at?: string | null
          status?: string
          supplier_id?: string | null
          tanggal?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          catatan?: string | null
          converted_at?: string | null
          created_at?: string
          created_by?: string | null
          gudang_id?: string | null
          id?: string
          inquiry_group_id?: string | null
          nomor_inquiry?: string
          quoted_at?: string | null
          sent_at?: string | null
          status?: string
          supplier_id?: string | null
          tanggal?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "supplier_inquiries_gudang_id_fkey"
            columns: ["gudang_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_inquiries_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_inquiry_items: {
        Row: {
          catatan_item: string | null
          converted_pembelian_id: string | null
          created_at: string
          harga_penawaran: number | null
          harga_referensi: number | null
          id: string
          inquiry_id: string
          inventory_id: string | null
          item_status: string
          kode_barcode: string | null
          nama_barang: string
          qty_minta: number
          qty_tersedia: number | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          catatan_item?: string | null
          converted_pembelian_id?: string | null
          created_at?: string
          harga_penawaran?: number | null
          harga_referensi?: number | null
          id?: string
          inquiry_id: string
          inventory_id?: string | null
          item_status?: string
          kode_barcode?: string | null
          nama_barang: string
          qty_minta: number
          qty_tersedia?: number | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          catatan_item?: string | null
          converted_pembelian_id?: string | null
          created_at?: string
          harga_penawaran?: number | null
          harga_referensi?: number | null
          id?: string
          inquiry_id?: string
          inventory_id?: string | null
          item_status?: string
          kode_barcode?: string | null
          nama_barang?: string
          qty_minta?: number
          qty_tersedia?: number | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "supplier_inquiry_items_converted_pembelian_id_fkey"
            columns: ["converted_pembelian_id"]
            isOneToOne: false
            referencedRelation: "pembelian"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_inquiry_items_inquiry_id_fkey"
            columns: ["inquiry_id"]
            isOneToOne: false
            referencedRelation: "supplier_inquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_inquiry_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_inquiry_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
        ]
      }
      supplier_ocr_aliases: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          inventory_id: string
          normalized_alias: string
          raw_alias: string
          supplier_id: string
          updated_at: string
          usage_count: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          inventory_id: string
          normalized_alias: string
          raw_alias: string
          supplier_id: string
          updated_at?: string
          usage_count?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          inventory_id?: string
          normalized_alias?: string
          raw_alias?: string
          supplier_id?: string
          updated_at?: string
          usage_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "supplier_ocr_aliases_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_ocr_aliases_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "supplier_ocr_aliases_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "supplier"
            referencedColumns: ["id"]
          },
        ]
      }
      system_config: {
        Row: {
          created_at: string | null
          description: string | null
          key: string
          updated_at: string | null
          value: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          key: string
          updated_at?: string | null
          value: string
        }
        Update: {
          created_at?: string | null
          description?: string | null
          key?: string
          updated_at?: string | null
          value?: string
        }
        Relationships: []
      }
      transfer_stok: {
        Row: {
          approved_by: string | null
          catatan: string | null
          created_at: string
          created_by: string | null
          gudang_asal_id: string
          gudang_tujuan_id: string
          id: string
          kurir_pengirim: string | null
          nomor_transfer: string
          pembelian_id: string | null
          received_by: string | null
          status: Database["public"]["Enums"]["status_transfer"]
          tanggal_kirim: string | null
          tanggal_terima: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          catatan?: string | null
          created_at?: string
          created_by?: string | null
          gudang_asal_id: string
          gudang_tujuan_id: string
          id?: string
          kurir_pengirim?: string | null
          nomor_transfer: string
          pembelian_id?: string | null
          received_by?: string | null
          status?: Database["public"]["Enums"]["status_transfer"]
          tanggal_kirim?: string | null
          tanggal_terima?: string | null
          updated_at?: string
        }
        Update: {
          approved_by?: string | null
          catatan?: string | null
          created_at?: string
          created_by?: string | null
          gudang_asal_id?: string
          gudang_tujuan_id?: string
          id?: string
          kurir_pengirim?: string | null
          nomor_transfer?: string
          pembelian_id?: string | null
          received_by?: string | null
          status?: Database["public"]["Enums"]["status_transfer"]
          tanggal_kirim?: string | null
          tanggal_terima?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_stok_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "transfer_stok_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
          {
            foreignKeyName: "transfer_stok_gudang_asal_id_fkey"
            columns: ["gudang_asal_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_gudang_tujuan_id_fkey"
            columns: ["gudang_tujuan_id"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_pembelian_id_fkey"
            columns: ["pembelian_id"]
            isOneToOne: false
            referencedRelation: "pembelian"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_received_by_fkey"
            columns: ["received_by"]
            isOneToOne: false
            referencedRelation: "vw_payroll_saldo"
            referencedColumns: ["user_id"]
          },
        ]
      }
      transfer_stok_items: {
        Row: {
          catatan: string | null
          created_at: string
          id: string
          inventory_id: string
          qty_kirim: number
          qty_terima: number | null
          transfer_id: string
        }
        ComputedFields: never
        Insert: {
          catatan?: string | null
          created_at?: string
          id?: string
          inventory_id: string
          qty_kirim: number
          qty_terima?: number | null
          transfer_id: string
        }
        Update: {
          catatan?: string | null
          created_at?: string
          id?: string
          inventory_id?: string
          qty_kirim?: number
          qty_terima?: number | null
          transfer_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_stok_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "inventory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_items_inventory_id_fkey"
            columns: ["inventory_id"]
            isOneToOne: false
            referencedRelation: "vw_katalog_publik"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_stok_items_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "transfer_stok"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_bridge_status: {
        Row: {
          connected: boolean
          id: string
          id_gudang: string | null
          is_session_corrupted: boolean
          name: string | null
          phone: string | null
          qr_base64: string | null
          qr_expires_at: string | null
          queue_stats: Json | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          connected?: boolean
          id?: string
          id_gudang?: string | null
          is_session_corrupted?: boolean
          name?: string | null
          phone?: string | null
          qr_base64?: string | null
          qr_expires_at?: string | null
          queue_stats?: Json | null
          updated_at?: string | null
        }
        Update: {
          connected?: boolean
          id?: string
          id_gudang?: string | null
          is_session_corrupted?: boolean
          name?: string | null
          phone?: string | null
          qr_base64?: string | null
          qr_expires_at?: string | null
          queue_stats?: Json | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "wa_bridge_status_id_gudang_fkey"
            columns: ["id_gudang"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_outbox: {
        Row: {
          created_at: string | null
          error_message: string | null
          id: string
          id_gudang: string | null
          message: string | null
          phone: string
          read_at: string | null
          reference_id: string | null
          source: string
          status: string
          type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          error_message?: string | null
          id?: string
          id_gudang?: string | null
          message?: string | null
          phone: string
          read_at?: string | null
          reference_id?: string | null
          source: string
          status?: string
          type: string
        }
        Update: {
          created_at?: string | null
          error_message?: string | null
          id?: string
          id_gudang?: string | null
          message?: string | null
          phone?: string
          read_at?: string | null
          reference_id?: string | null
          source?: string
          status?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "wa_outbox_id_gudang_fkey"
            columns: ["id_gudang"]
            isOneToOne: false
            referencedRelation: "gudang"
            referencedColumns: ["id"]
          },
        ]
      }
      wa_settings: {
        Row: {
          created_at: string | null
          enable_inactivity_reminder: boolean
          id: string
          inactivity_reminder_interval_days: number
          inactivity_reminder_phone: string | null
          last_phone_active_date: string | null
          updated_at: string | null
          wa_receipt_promo_footer: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          enable_inactivity_reminder?: boolean
          id?: string
          inactivity_reminder_interval_days?: number
          inactivity_reminder_phone?: string | null
          last_phone_active_date?: string | null
          updated_at?: string | null
          wa_receipt_promo_footer?: string | null
        }
        Update: {
          created_at?: string | null
          enable_inactivity_reminder?: boolean
          id?: string
          inactivity_reminder_interval_days?: number
          inactivity_reminder_phone?: string | null
          last_phone_active_date?: string | null
          updated_at?: string | null
          wa_receipt_promo_footer?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      v_recent_transactions: {
        Row: {
          created_at: string | null
          id: string | null
          tanggal: string | null
          total: number | null
          type: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      vw_customer_stats: {
        Row: {
          created_at: string | null
          id: string | null
          last_visit: string | null
          name: string | null
          points: number | null
          tier_id: string | null
          total_spent: number | null
          total_transactions: number | null
          whatsapp_number: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "members_tier_id_fkey"
            columns: ["tier_id"]
            isOneToOne: false
            referencedRelation: "member_tiers"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_katalog_publik: {
        Row: {
          diskon: number | null
          harga_jual: number | null
          id: string | null
          id_kategori: string | null
          is_discontinued: boolean | null
          kode_barcode: string | null
          nama_barang: string | null
          slug: string | null
          stok: number | null
          unit: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          diskon?: number | null
          harga_jual?: number | null
          id?: string | null
          id_kategori?: string | null
          is_discontinued?: boolean | null
          kode_barcode?: string | null
          nama_barang?: string | null
          slug?: string | null
          stok?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          diskon?: number | null
          harga_jual?: number | null
          id?: string | null
          id_kategori?: string | null
          is_discontinued?: boolean | null
          kode_barcode?: string | null
          nama_barang?: string | null
          slug?: string | null
          stok?: number | null
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "inventory_id_kategori_fkey"
            columns: ["id_kategori"]
            isOneToOne: false
            referencedRelation: "kategori"
            referencedColumns: ["id"]
          },
        ]
      }
      vw_payroll_saldo: {
        Row: {
          total_saldo: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      absen_masuk_with_gps: {
        Args: {
          p_accuracy?: number
          p_lat: number
          p_lng: number
          p_status_hadir?: string
        }
        Returns: {
          accuracy_masuk: number | null
          accuracy_pulang: number | null
          alasan_pulang_awal: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          lat_masuk: number | null
          lat_pulang: number | null
          lng_masuk: number | null
          lng_pulang: number | null
          lokasi_masuk_id: string | null
          lokasi_pulang_id: string | null
          menit_kerja: number | null
          menit_lembur_aktual: number | null
          menit_lembur_disetujui: number | null
          menit_pulang_awal: number | null
          menit_telat: number | null
          status_hadir: string
          status_lembur: string
          status_pulang_awal: string
          tanggal: string
          user_id: string
          waktu_masuk: string | null
          waktu_pulang: string | null
          waktu_pulang_aktual: string | null
        }
        SetofOptions: {
          from: "*"
          to: "kehadiran"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      absen_pulang_with_gps: {
        Args: {
          p_accuracy?: number
          p_alasan_pulang_awal?: string
          p_kehadiran_id: string
          p_lat: number
          p_lng: number
        }
        Returns: {
          accuracy_masuk: number | null
          accuracy_pulang: number | null
          alasan_pulang_awal: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          lat_masuk: number | null
          lat_pulang: number | null
          lng_masuk: number | null
          lng_pulang: number | null
          lokasi_masuk_id: string | null
          lokasi_pulang_id: string | null
          menit_kerja: number | null
          menit_lembur_aktual: number | null
          menit_lembur_disetujui: number | null
          menit_pulang_awal: number | null
          menit_telat: number | null
          status_hadir: string
          status_lembur: string
          status_pulang_awal: string
          tanggal: string
          user_id: string
          waktu_masuk: string | null
          waktu_pulang: string | null
          waktu_pulang_aktual: string | null
        }
        SetofOptions: {
          from: "*"
          to: "kehadiran"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      add_kas_log: {
        Args: {
          p_catatan: string
          p_created_by: string
          p_jumlah: number
          p_tipe: string
        }
        Returns: string
      }
      add_penjualan_items: {
        Args: { p_items: Json; p_penjualan_id: string }
        Returns: undefined
      }
      ajukan_banding_absen: {
        Args: {
          p_alasan?: string
          p_bukti_path?: string
          p_jam_masuk?: string
          p_jam_pulang?: string
          p_jenis_banding: string
          p_lokasi_id?: string
          p_tanggal: string
        }
        Returns: {
          alasan: string
          bukti_path: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          jenis_banding: string
          kehadiran_id: string | null
          lokasi_id_diajukan: string | null
          lokasi_id_disetujui: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          status_hadir_sebelum: string | null
          tanggal: string
          updated_at: string
          user_id: string
          waktu_masuk_diajukan: string | null
          waktu_masuk_disetujui: string | null
          waktu_masuk_sebelum: string | null
          waktu_pulang_diajukan: string | null
          waktu_pulang_disetujui: string | null
          waktu_pulang_sebelum: string | null
        }
        SetofOptions: {
          from: "*"
          to: "banding_absen"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      approve_and_process_opname: {
        Args: { p_opname_id: string }
        Returns: Json
      }
      approve_pengeluaran_gudang: {
        Args: { p_pengeluaran_id: string; p_user: string }
        Returns: Json
      }
      batalkan_banding_absen: {
        Args: { p_banding_id: string }
        Returns: {
          alasan: string
          bukti_path: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          jenis_banding: string
          kehadiran_id: string | null
          lokasi_id_diajukan: string | null
          lokasi_id_disetujui: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          status_hadir_sebelum: string | null
          tanggal: string
          updated_at: string
          user_id: string
          waktu_masuk_diajukan: string | null
          waktu_masuk_disetujui: string | null
          waktu_masuk_sebelum: string | null
          waktu_pulang_diajukan: string | null
          waktu_pulang_disetujui: string | null
          waktu_pulang_sebelum: string | null
        }
        SetofOptions: {
          from: "*"
          to: "banding_absen"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      bulk_add_opname_items: {
        Args: {
          p_inventory_ids: string[]
          p_mode?: string
          p_note?: string
          p_opname_id: string
          p_reason?: string
        }
        Returns: Json
      }
      bulk_approve_lembur: { Args: { p_ids: string[] }; Returns: number }
      bulk_review_pulang_awal: {
        Args: { p_ids: string[]; p_keputusan: string }
        Returns: number
      }
      bulk_set_complimentary_items: {
        Args: { p_items?: Json; p_mode: string; p_parent_ids: string[] }
        Returns: Json
      }
      bulk_update_opname_items: {
        Args: { p_items: Json; p_opname_id: string }
        Returns: Json
      }
      bulk_update_supplier_inquiry_replies: {
        Args: { p_updates: Json }
        Returns: boolean
      }
      calculate_distance: {
        Args: { lat1: number; lat2: number; lon1: number; lon2: number }
        Returns: number
      }
      calculate_member_transaction_benefit: {
        Args: { p_member_id: string; p_subtotal: number }
        Returns: Json
      }
      check_and_notify_absensi: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      check_inventory_batch_can_delete: {
        Args: { p_ids: string[] }
        Returns: Json
      }
      check_inventory_can_delete: { Args: { p_id: string }; Returns: Json }
      check_supplier_can_delete: { Args: { p_id: string }; Returns: Json }
      claim_pos_authorization: { Args: { p_id: string }; Returns: Json }
      convert_inquiry_items_to_pembelian: {
        Args: {
          p_inquiry_id: string
          p_inquiry_item_ids: string[]
          p_pembelian_id: string
        }
        Returns: Json
      }
      create_penjualan: { Args: { p_user: string }; Returns: string }
      create_penjualan_return: {
        Args: {
          p_created_by: string
          p_gudang_id?: string
          p_idempotency_key?: string
          p_items: Json
          p_note: string
          p_penjualan_id: string
          p_shift_id?: string
          p_tanggal: string
        }
        Returns: string
      }
      create_transfer_stok_batch: {
        Args: {
          p_auto_kirim?: boolean
          p_catatan?: string
          p_gudang_asal_id: string
          p_gudang_tujuan_id: string
          p_items?: Json
          p_kurir_pengirim?: string
          p_user?: string
        }
        Returns: Json
      }
      create_transfer_stok_batch_v2: {
        Args: {
          p_auto_kirim?: boolean
          p_catatan?: string
          p_gudang_asal_id: string
          p_gudang_tujuan_id: string
          p_items?: Json
          p_kurir_pengirim?: string
          p_pembelian_id?: string
          p_user?: string
        }
        Returns: Json
      }
      delete_inventory_batch: { Args: { p_ids: string[] }; Returns: Json }
      delete_inventory_item: { Args: { p_id: string }; Returns: Json }
      disburse_payroll_via_cashier: {
        Args: { p_gudang_id?: string; p_mutasi_id: string; p_shift_id: string }
        Returns: Json
      }
      execute_pengeluaran_gudang: {
        Args: {
          p_auto_approve?: boolean
          p_catatan: string
          p_gudang_id: string
          p_items: Json
          p_tipe: Database["public"]["Enums"]["tipe_pengeluaran_gudang"]
          p_user: string
        }
        Returns: string
      }
      export_profit_report: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_start_date?: string
        }
        Returns: {
          margin_percentage: number
          report_date: string
          total_modal: number
          total_penjualan: number
          total_profit: number
        }[]
      }
      export_sales_report: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_start_date?: string
        }
        Returns: {
          report_date: string
          total_cash: number
          total_items: number
          total_qris: number
          total_sales: number
          transaction_count: number
        }[]
      }
      finalize_penjualan: { Args: { p_penjualan_id: string }; Returns: string }
      find_suppliers_for_return_by_barcode: {
        Args: { p_barcode: string }
        Returns: {
          supplier_id: string
          supplier_nama: string
          total_qty_remaining: number
        }[]
      }
      generate_monthly_slips: {
        Args: { p_periode: string }
        Returns: undefined
      }
      generate_nomor_inquiry: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_nomor_pengeluaran_gudang: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      generate_nomor_transfer: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_7day_trend_v2: {
        Args: { p_start_date?: string }
        Returns: {
          pembelian: number
          penjualan: number
          profit: number
          trend_date: string
        }[]
      }
      get_active_inquiry_inventory_ids: {
        Args: { p_gudang_id?: string }
        Returns: {
          active_count: number
          inventory_id: string
          nomor_inquiries: string[]
        }[]
      }
      get_active_shifts: {
        Args: { p_gudang_id?: string }
        Returns: {
          gudang_id: string
          gudang_name: string
          id: string
          kasir_id: string
          kasir_name: string
          opening_cash: number
          start_time: string
        }[]
      }
      get_analytics_atv: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          avg_transaction_value: number
          items_per_ticket: number
        }[]
      }
      get_analytics_branches_v1: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: Json
      }
      get_analytics_busiest_hours: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          hour_of_day: number
          total_revenue: number
          transaction_count: number
        }[]
      }
      get_analytics_categories: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          category_name: string
          total_items: number
          total_revenue: number
        }[]
      }
      get_analytics_dashboard_v2: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_analytics_heatmap_v1: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_analytics_members_v1: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_analytics_payment_methods: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          total_cash: number
          total_qris: number
          transaction_count: number
        }[]
      }
      get_analytics_profitability: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          inventory_id: string
          nama_barang: string
          profit_margin: number
          total_profit: number
          total_sold: number
        }[]
      }
      get_analytics_promos_v1: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_analytics_returns: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: Json
      }
      get_analytics_returns_v2: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_analytics_sales_trend: {
        Args: {
          p_end_date?: string
          p_group_by?: string
          p_start_date?: string
        }
        Returns: {
          label_waktu: string
          total_revenue: number
          transaction_count: number
        }[]
      }
      get_analytics_sales_trend_v2: {
        Args: {
          p_end_date?: string
          p_group_by?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: {
          label_waktu: string
          total_revenue: number
          transaction_count: number
        }[]
      }
      get_analytics_stock_velocity: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: {
          current_stock: number
          inventory_id: string
          nama_barang: string
          sales_velocity: number
          total_sold: number
        }[]
      }
      get_analytics_suppliers_v1: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_auth_user_default_gudang: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      get_available_return_credits: {
        Args: {
          p_exclude_pembelian_id?: string
          p_gudang_id?: string
          p_supplier_id: string
        }
        Returns: {
          allocated_in_current: number
          created_at: string
          gudang_id: string
          gudang_nama: string
          nominal_kompensasi: number
          nominal_terpakai: number
          note: string
          return_id: string
          sisa_nominal: number
          tanggal: string
        }[]
      }
      get_available_return_items: {
        Args: { p_supplier_id: string }
        Returns: {
          barcode: string
          diskon: number
          harga_beli: number
          inventory_id: string
          nama_barang: string
          nomor_nota: string
          pembelian_id: string
          pembelian_item_id: string
          qty_original: number
          qty_remaining: number
          qty_returned: number
          tanggal_pembelian: string
        }[]
      }
      get_complimentary_rules_delta: {
        Args: { p_limit?: number; p_offset?: number; p_since?: string }
        Returns: {
          child_inventory_id: string
          id: string
          is_active: boolean
          parent_inventory_id: string
          qty: number
          updated_at: string
        }[]
      }
      get_current_shift_balance: { Args: { p_user_id?: string }; Returns: Json }
      get_dashboard_stats: {
        Args: Record<PropertyKey, never>
        Returns: {
          low_stock_items: number
          total_inventory_value: number
          total_items: number
        }[]
      }
      get_dashboard_summary: {
        Args: { p_end_date?: string; p_start_date?: string }
        Returns: Json
      }
      get_gudang_inventory_delta: {
        Args: {
          p_gudang_id: string
          p_limit?: number
          p_offset?: number
          p_since?: string
        }
        Returns: {
          diskon: number
          harga_beli_terakhir: number
          harga_jual: number
          id: string
          is_discontinued: boolean
          kode_barcode: string
          minimum_stock: number
          nama_barang: string
          stok: number
          unit: string
          updated_at: string
        }[]
      }
      get_inventory_paginated: {
        Args: {
          p_category_id?: string
          p_limit?: number
          p_low_stock_only?: boolean
          p_offset?: number
          p_search?: string
        }
        Returns: {
          created_at: string | null
          created_by: string | null
          discontinued_at: string | null
          discontinued_by: string | null
          diskon: number | null
          harga_beli_terakhir: number | null
          harga_jual: number
          has_complimentary_items: boolean
          id: string
          id_kategori: string | null
          is_discontinued: boolean | null
          kode_barcode: string
          minimum_stock: number | null
          nama_barang: string
          slug: string | null
          snoozed_until: string | null
          stok: number | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inventory"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_inventory_summary: {
        Args: { p_gudang_id?: string }
        Returns: {
          total_items: number
          total_stok: number
          total_value: number
        }[]
      }
      get_inventory_valuation_summary_v2: {
        Args: { p_category_id?: string; p_gudang_id?: string }
        Returns: Json
      }
      get_inventory_value_paginated: {
        Args: { p_gudang_id?: string; p_limit?: number; p_page?: number }
        Returns: {
          barcode: string
          harga_beli: number
          harga_jual: number
          id: string
          kategori: string
          nama_barang: string
          stok: number
          total_value: number
        }[]
      }
      get_inventory_value_v2: {
        Args: {
          p_category_id?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_search?: string
          p_sort_by?: string
        }
        Returns: {
          barcode: string
          harga_beli: number
          harga_jual: number
          has_zero_cost: boolean
          id: string
          kategori: string
          nama_barang: string
          potential_profit: number
          stok: number
          total_count: number
          total_retail_value: number
          total_value: number
        }[]
      }
      get_item_supplier_history: {
        Args: { p_days?: number; p_inventory_ids: string[] }
        Returns: {
          has_global_discount: boolean
          inventory_id: string
          is_recommended: boolean
          is_within_window: boolean
          last_harga_beli: number
          last_harga_final: number
          last_qty: number
          last_tanggal: string
          purchase_count: number
          supplier_id: string
          supplier_kontak: string
          supplier_nama: string
        }[]
      }
      get_kas_summary: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
          p_user_id?: string
        }
        Returns: Json
      }
      get_ledger_opening_balance: {
        Args: { p_gudang_id?: string; p_start_date: string }
        Returns: number
      }
      get_ledger_paginated: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_search?: string
          p_start_date?: string
          p_sumber?: string
          p_tipe?: string
        }
        Returns: Json
      }
      get_ledger_with_balance: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_search?: string
          p_start_date?: string
          p_sumber?: string
          p_tipe?: string
        }
        Returns: {
          created_at: string
          created_by: string
          gudang: Json
          gudang_id: string
          id: string
          keterangan: string
          nominal: number
          profiles: Json
          referensi_id: string
          saldo_berjalan: number
          sumber: string
          tanggal: string
          tipe_transaksi: string
        }[]
      }
      get_low_stock_items: {
        Args: { p_search?: string }
        Returns: {
          created_at: string | null
          created_by: string | null
          discontinued_at: string | null
          discontinued_by: string | null
          diskon: number | null
          harga_beli_terakhir: number | null
          harga_jual: number
          has_complimentary_items: boolean
          id: string
          id_kategori: string | null
          is_discontinued: boolean | null
          kode_barcode: string
          minimum_stock: number | null
          nama_barang: string
          slug: string | null
          snoozed_until: string | null
          stok: number | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inventory"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_loyalty_dashboard_metrics: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_payroll_balances_dashboard: {
        Args: {
          p_filter?: string
          p_limit?: number
          p_page?: number
          p_search?: string
          p_sort?: string
        }
        Returns: Json
      }
      get_penjualan_returned_items: {
        Args: { p_penjualan_id: string }
        Returns: {
          inventory_id: string
          penjualan_item_id: string
          returned_qty: number
        }[]
      }
      get_previous_purchase_prices: {
        Args: {
          p_before_created_at?: string
          p_before_tanggal: string
          p_exclude_pembelian_id?: string
          p_inventory_ids: string[]
        }
        Returns: {
          inventory_id: string
          last_created_at: string
          last_harga_final: number
          last_nomor_nota: string
          last_pembelian_id: string
          last_qty: number
          last_supplier_nama: string
          last_tanggal: string
          max_harga_final: number
          min_harga_final: number
          purchase_count: number
        }[]
      }
      get_profit_reconciliation_v1: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_gudang_id?: string
          p_start_date?: string
        }
        Returns: Json
      }
      get_profit_report: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_start_date?: string
        }
        Returns: {
          grand_total_modal: number
          grand_total_penjualan: number
          grand_total_profit: number
          margin_percentage: number
          report_date: string
          total_count: number
          total_modal: number
          total_penjualan: number
          total_profit: number
        }[]
      }
      get_recent_transactions: {
        Args: { p_limit?: number }
        Returns: {
          created_at: string
          id: string
          tanggal: string
          total: number
          type: string
        }[]
      }
      get_returns_export_paginated: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_start_date?: string
        }
        Returns: {
          created_at: string
          gudang_nama: string
          harga_final: number
          nama_barang: string
          qty: number
          reason: string
          return_id: string
          tanggal: string
          total_value: number
        }[]
      }
      get_sales_report: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_start_date?: string
        }
        Returns: {
          grand_total_cash: number
          grand_total_qris: number
          grand_total_sales: number
          report_date: string
          total_cash: number
          total_count: number
          total_items: number
          total_qris: number
          total_sales: number
          transaction_count: number
        }[]
      }
      get_shift_history_summary: {
        Args: {
          p_close_reason?: string
          p_discrepancy?: string
          p_end_date?: string
          p_gudang_id?: string
          p_kasir_id?: string
          p_platform?: string
          p_start_date?: string
          p_status?: string
        }
        Returns: Json
      }
      get_stock_mutations_paginated: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_start_date?: string
        }
        Returns: {
          barcode: string
          created_at: string
          direction: string
          gudang_nama: string
          id: string
          inventory_id: string
          nama_barang: string
          qty: number
          qty_mutation: number
          referensi: string
          tipe: string
        }[]
      }
      get_stock_mutations_summary_v1: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_search?: string
          p_start_date?: string
          p_tipe?: string
        }
        Returns: Json
      }
      get_stock_mutations_v2: {
        Args: {
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_search?: string
          p_start_date?: string
          p_tipe?: string
        }
        Returns: {
          barcode: string
          created_at: string
          direction: string
          gudang_nama: string
          id: string
          inventory_id: string
          nama_barang: string
          qty: number
          qty_mutation: number
          referensi: string
          tipe: string
        }[]
      }
      get_system_config: {
        Args: { p_default?: string; p_key: string }
        Returns: string
      }
      get_today_kehadiran_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      get_today_profit: { Args: { p_date?: string }; Returns: Json }
      get_top_selling_items: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_limit?: number
          p_start_date?: string
        }
        Returns: {
          inventory_id: string
          nama_barang: string
          total_profit: number
          total_qty: number
          total_sales: number
        }[]
      }
      get_top_selling_items_v2: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_sort_by?: string
          p_start_date?: string
        }
        Returns: {
          barcode: string
          inventory_id: string
          kategori: string
          nama_barang: string
          total_count: number
          total_profit: number
          total_qty: number
          total_sales: number
        }[]
      }
      get_top_selling_items_v3: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_gudang_id?: string
          p_limit?: number
          p_page?: number
          p_search?: string
          p_sort_by?: string
          p_start_date?: string
          p_stock_filter?: string
        }
        Returns: {
          barcode: string
          current_stock: number
          days_of_supply: number
          grand_total_profit: number
          grand_total_qty: number
          grand_total_sales: number
          has_zero_cost: boolean
          inventory_id: string
          kategori: string
          margin_pct: number
          nama_barang: string
          revenue_share_pct: number
          total_count: number
          total_profit: number
          total_qty: number
          total_sales: number
        }[]
      }
      get_top_selling_items_v4: {
        Args: {
          p_category_id?: string
          p_end_date?: string
          p_gudang_id?: string
          p_item_type?: string
          p_limit?: number
          p_page?: number
          p_search?: string
          p_sort_by?: string
          p_start_date?: string
          p_stock_filter?: string
        }
        Returns: {
          barcode: string
          complimentary_cost: number
          complimentary_qty: number
          current_stock: number
          days_of_supply: number
          grand_total_profit: number
          grand_total_qty: number
          grand_total_sales: number
          has_zero_cost: boolean
          inventory_id: string
          kategori: string
          margin_pct: number
          nama_barang: string
          regular_qty: number
          revenue_share_pct: number
          total_count: number
          total_profit: number
          total_qty: number
          total_sales: number
        }[]
      }
      get_uncounted_opname_items: {
        Args: {
          p_date_from?: string
          p_date_to?: string
          p_exclude_created_after_date_to?: boolean
          p_exclude_other_sessions?: boolean
          p_gudang_id: string
          p_include_discontinued?: boolean
          p_include_negative?: boolean
          p_kategori_id?: string
          p_limit?: number
          p_offset?: number
          p_opname_id?: string
          p_search?: string
        }
        Returns: Json
      }
      get_warehouse_stock_summary: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      has_any_role: { Args: { p_roles: string[] }; Returns: boolean }
      has_role: { Args: { p_role: string }; Returns: boolean }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_admin_or_lead_warehouse: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_finance_or_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      kirim_transfer_stok: {
        Args: { p_transfer_id: string; p_user?: string }
        Returns: Json
      }
      merge_duplicate_inventory: {
        Args: { p_source_ids: string[]; p_target_id: string }
        Returns: Json
      }
      pay_penjualan: {
        Args: {
          p_cash_amount: number
          p_catatan: string
          p_created_by: string
          p_diskon_nominal: number
          p_diskon_persen: number
          p_kembalian: number
          p_payment_method: string
          p_penjualan_id: string
          p_qris_amount: number
        }
        Returns: string
      }
      pay_transaction: {
        Args: {
          p_cash_amount: number
          p_catatan: string
          p_created_at?: string
          p_created_by: string
          p_discount_member_amount?: number
          p_diskon_nominal: number
          p_diskon_persen: number
          p_gudang_id?: string
          p_idempotency_key: string
          p_items: Json
          p_member_id?: string
          p_nomor_struk?: string
          p_payment_method: string
          p_points_earned?: number
          p_points_redeemed?: number
          p_pos_auth_id?: string
          p_qris_amount: number
          p_receipt_sent_via_wa?: boolean
          p_shift_id?: string
        }
        Returns: string
      }
      pembelian_return_create: {
        Args: {
          p_created_by: string
          p_idempotency_key: string
          p_items: Json
          p_note: string
          p_pembelian_id: string
          p_tanggal: string
        }
        Returns: Json
      }
      penjualan_return_create: {
        Args: {
          p_created_by: string
          p_idempotency_key: string
          p_items: Json
          p_note: string
          p_penjualan_id: string
          p_tanggal: string
        }
        Returns: Json
      }
      preview_gaji: {
        Args: { p_periode: string }
        Returns: {
          dibayar_pada: string
          gaji_bersih: number
          gaji_bulanan: number
          nama_karyawan: string
          periode_bulan: string
          status_pembayaran: string
          tipe_gaji: string
          total_bonus: number
          total_denda_telat: number
          total_gaji_harian: number
          total_gaji_lembur: number
          total_hari_hadir: number
          total_jam_lembur: number
          total_jam_telat: number
          total_potongan_kasbon: number
          total_potongan_lain: number
          total_potongan_libur: number
          user_id: string
        }[]
      }
      process_opname_adjustments: {
        Args: { p_opname_id: string; p_user_id: string }
        Returns: Json
      }
      proses_gaji: { Args: { p_periode: string }; Returns: undefined }
      proses_return_batch: {
        Args: {
          p_created_by?: string
          p_gudang_id?: string
          p_idempotency_key?: string
          p_items: Json
          p_note?: string
          p_supplier_id: string
          p_supplier_nama: string
          p_tanggal?: string
        }
        Returns: {
          return_id: string
        }[]
      }
      proses_return_batch_v2: {
        Args: {
          p_created_by?: string
          p_gudang_id?: string
          p_idempotency_key?: string
          p_items: Json
          p_metode_kompensasi?: string
          p_note?: string
          p_refund_received?: boolean
          p_supplier_id: string
          p_supplier_nama: string
          p_tanggal?: string
        }
        Returns: {
          return_id: string
        }[]
      }
      record_shift_to_ledger: {
        Args: { p_shift_id: string }
        Returns: undefined
      }
      redeem_member_reward_atomic: {
        Args: { p_member_id: string; p_reward_id: string }
        Returns: Json
      }
      reject_pembelian_return_items: {
        Args: {
          p_disposition: string
          p_items: Json
          p_reason: string
          p_return_id: string
          p_tanggal?: string
          p_writeoff_tipe?: Database["public"]["Enums"]["tipe_pengeluaran_gudang"]
        }
        Returns: Json
      }
      reject_pengeluaran_gudang: {
        Args: { p_note: string; p_pengeluaran_id: string; p_user: string }
        Returns: Json
      }
      reject_pos_authorization: { Args: { p_id: string }; Returns: Json }
      release_pos_authorization: { Args: { p_id: string }; Returns: Json }
      request_member_otp: { Args: { p_phone: string }; Returns: Json }
      request_pos_authorization: {
        Args: {
          p_action_metadata?: Json
          p_action_type?: string
          p_device_name?: string
          p_gudang_id?: string
        }
        Returns: Json
      }
      reset_member_points: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      reset_member_tier_points: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      resolve_username: { Args: { p_username: string }; Returns: string }
      review_banding_absen: {
        Args: {
          p_banding_id: string
          p_catatan_admin?: string
          p_jam_masuk?: string
          p_jam_pulang?: string
          p_keputusan: string
          p_lokasi_id?: string
        }
        Returns: {
          alasan: string
          bukti_path: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          jenis_banding: string
          kehadiran_id: string | null
          lokasi_id_diajukan: string | null
          lokasi_id_disetujui: string | null
          reviewed_at: string | null
          reviewed_by: string | null
          status: string
          status_hadir_sebelum: string | null
          tanggal: string
          updated_at: string
          user_id: string
          waktu_masuk_diajukan: string | null
          waktu_masuk_disetujui: string | null
          waktu_masuk_sebelum: string | null
          waktu_pulang_diajukan: string | null
          waktu_pulang_disetujui: string | null
          waktu_pulang_sebelum: string | null
        }
        SetofOptions: {
          from: "*"
          to: "banding_absen"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      review_pulang_awal: {
        Args: {
          p_catatan_admin?: string
          p_kehadiran_id: string
          p_keputusan: string
        }
        Returns: {
          accuracy_masuk: number | null
          accuracy_pulang: number | null
          alasan_pulang_awal: string | null
          catatan_admin: string | null
          created_at: string
          id: string
          lat_masuk: number | null
          lat_pulang: number | null
          lng_masuk: number | null
          lng_pulang: number | null
          lokasi_masuk_id: string | null
          lokasi_pulang_id: string | null
          menit_kerja: number | null
          menit_lembur_aktual: number | null
          menit_lembur_disetujui: number | null
          menit_pulang_awal: number | null
          menit_telat: number | null
          status_hadir: string
          status_lembur: string
          status_pulang_awal: string
          tanggal: string
          user_id: string
          waktu_masuk: string | null
          waktu_pulang: string | null
          waktu_pulang_aktual: string | null
        }
        SetofOptions: {
          from: "*"
          to: "kehadiran"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      search_inventory: {
        Args: { limit_val?: number; search_query: string }
        Returns: {
          created_at: string
          diskon: number
          harga_beli_terakhir: number
          harga_jual: number
          id: string
          id_kategori: string
          is_discontinued: boolean
          kategori: Json
          kode_barcode: string
          minimum_stock: number
          nama_barang: string
          similarity_score: number
          stok: number
          updated_at: string
        }[]
      }
      search_sales_history: {
        Args: {
          p_end_at?: string
          p_gudang_id?: string
          p_include_refunded?: boolean
          p_item_query?: string
          p_limit?: number
          p_offset?: number
          p_sort_by?: string
          p_start_at?: string
          p_total?: number
        }
        Returns: {
          cash_amount: number
          created_at: string
          created_by: string
          discount_member_amount: number
          diskon_nominal: number
          diskon_persen: number
          gudang_id: string
          id: string
          kembalian: number
          matched_barcode_ids: string[]
          member_id: string
          nomor_struk: string
          paid_at: string
          payment_method: string
          points_earned: number
          points_redeemed: number
          qris_amount: number
          shift_id: string
          status: string
          subtotal_sebelum_diskon: number
          tanggal: string
          total: number
        }[]
      }
      set_active_receipt_template: {
        Args: { p_template_id: string }
        Returns: {
          created_at: string | null
          gudang_id: string | null
          id: string
          is_active: boolean | null
          name: string
          schema_version: number
          template: NonNullable<Json>
          type: Database["public"]["Enums"]["receipt_type"]
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "receipt_templates"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_default_kategori: {
        Args: { p_kategori_id: string }
        Returns: {
          created_at: string | null
          id: string
          is_default: boolean
          nama: string
        }
        SetofOptions: {
          from: "*"
          to: "kategori"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_inventory_discontinued_batch: {
        Args: { p_ids: string[]; p_is_discontinued: boolean }
        Returns: Json
      }
      settle_pembelian_return: {
        Args: {
          p_action: string
          p_new_metode?: string
          p_return_id: string
          p_tanggal?: string
        }
        Returns: Json
      }
      snooze_low_stock_item: {
        Args: { p_days: number; p_id: string; p_user: string }
        Returns: {
          created_at: string | null
          created_by: string | null
          discontinued_at: string | null
          discontinued_by: string | null
          diskon: number | null
          harga_beli_terakhir: number | null
          harga_jual: number
          has_complimentary_items: boolean
          id: string
          id_kategori: string | null
          is_discontinued: boolean | null
          kode_barcode: string
          minimum_stock: number | null
          nama_barang: string
          slug: string | null
          snoozed_until: string | null
          stok: number | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inventory"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      takeover_pos_authorization: { Args: { p_id: string }; Returns: Json }
      tambah_pembelian:
        | {
            Args: {
              p_barcode: string
              p_harga: number
              p_nama_barang: string
              p_qty: number
              p_supplier_id: string
              p_tanggal: string
              p_user: string
            }
            Returns: undefined
          }
        | {
            Args: {
              p_harga: number
              p_nama_barang: string
              p_qty: number
              p_supplier_id: string
              p_tanggal: string
              p_user: string
            }
            Returns: string
          }
      tambah_pembelian_batch: {
        Args: {
          p_gudang_id?: string
          p_idempotency_key?: string
          p_items: Json
          p_nomor_nota?: string
          p_supplier_id: string
          p_tanggal: string
          p_user: string
        }
        Returns: string
      }
      tambah_pembelian_batch_v2: {
        Args: {
          p_diskon_nominal?: number
          p_diskon_persen?: number
          p_gudang_id?: string
          p_idempotency_key?: string
          p_items: Json
          p_nomor_nota?: string
          p_supplier_id: string
          p_tanggal: string
          p_total_supplier?: number
          p_user: string
        }
        Returns: string
      }
      tambah_pembelian_batch_v3: {
        Args: {
          p_diskon_nominal?: number
          p_diskon_persen?: number
          p_gudang_id?: string
          p_idempotency_key?: string
          p_items: Json
          p_nomor_nota?: string
          p_return_allocations?: Json
          p_supplier_id: string
          p_tanggal: string
          p_total_supplier?: number
          p_user: string
        }
        Returns: string
      }
      tambah_penjualan: {
        Args: {
          p_harga: number
          p_inventory_id: string
          p_qty: number
          p_tanggal: string
          p_user: string
        }
        Returns: undefined
      }
      terima_transfer_stok: {
        Args: { p_items: Json; p_transfer_id: string; p_user?: string }
        Returns: Json
      }
      toggle_discontinued: {
        Args: { p_id: string; p_user: string }
        Returns: {
          created_at: string | null
          created_by: string | null
          discontinued_at: string | null
          discontinued_by: string | null
          diskon: number | null
          harga_beli_terakhir: number | null
          harga_jual: number
          has_complimentary_items: boolean
          id: string
          id_kategori: string | null
          is_discontinued: boolean | null
          kode_barcode: string
          minimum_stock: number | null
          nama_barang: string
          slug: string | null
          snoozed_until: string | null
          stok: number | null
          unit: string | null
          updated_at: string | null
          updated_by: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "inventory"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      update_pembelian_batch: {
        Args: {
          p_items: Json
          p_nomor_nota?: string
          p_pembelian_id: string
          p_supplier_id: string
          p_tanggal: string
          p_user: string
        }
        Returns: Json
      }
      update_pembelian_batch_v2: {
        Args: {
          p_diskon_nominal?: number
          p_diskon_persen?: number
          p_items: Json
          p_nomor_nota?: string
          p_pembelian_id: string
          p_supplier_id: string
          p_tanggal: string
          p_total_supplier?: number
          p_user: string
        }
        Returns: Json
      }
      update_pembelian_batch_v3: {
        Args: {
          p_diskon_nominal?: number
          p_diskon_persen?: number
          p_items: Json
          p_nomor_nota?: string
          p_pembelian_id: string
          p_return_allocations?: Json
          p_supplier_id: string
          p_tanggal: string
          p_total_supplier?: number
          p_user: string
        }
        Returns: Json
      }
      update_stock_bin: {
        Args: {
          p_gudang_id: string
          p_inventory_id: string
          p_max_stok?: number
          p_min_stok?: number
          p_rak_lokasi: string
        }
        Returns: {
          created_at: string
          gudang_id: string
          id: string
          inventory_id: string
          max_stok: number | null
          min_stok: number | null
          rak_lokasi: string | null
          stok: number
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "inventory_stocks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      update_supplier_ocr_custom_note: {
        Args: { p_custom_note: string; p_supplier_id: string }
        Returns: undefined
      }
      upsert_promosi_with_items: {
        Args: {
          p_id: string
          p_is_member_only: boolean
          p_items: Json
          p_nama: string
          p_status: string
          p_tanggal_mulai: string
          p_tanggal_selesai: string
        }
        Returns: {
          created_at: string | null
          created_by: string | null
          id: string
          is_member_only: boolean
          nama: string
          status: string
          tanggal_mulai: string
          tanggal_selesai: string
          updated_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "promosi"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      upsert_supplier_ocr_aliases: {
        Args: { p_entries: Json; p_supplier_id: string }
        Returns: number
      }
      verify_member_otp: {
        Args: { p_name?: string; p_otp: string; p_phone: string }
        Returns: Json
      }
      verify_pos_authorization: {
        Args: {
          p_action_type?: string
          p_gudang_id?: string
          p_pin: string
          p_request_id?: string
        }
        Returns: Json
      }
      void_pembelian_return_item: {
        Args: {
          p_created_by?: string
          p_note?: string
          p_pembelian_return_item_id: string
        }
        Returns: {
          void_return_item_id: string
        }[]
      }
    }
    Enums: {
      ledger_sumber:
        | "PENJUALAN_SHIFT"
        | "PEMBELIAN_STOK"
        | "BIAYA_OPERASIONAL"
        | "KASBON"
        | "GAJI"
        | "MODAL"
        | "LAIN_LAIN"
        | "RETUR_PENJUALAN"
        | "BEBAN_SUSUT_GUDANG"
        | "RETUR_PEMBELIAN"
      ledger_tipe: "PEMASUKAN" | "PENGELUARAN"
      payroll_mutasi_jenis: "kredit" | "debit"
      payroll_mutasi_kategori: "gaji" | "kasbon" | "pencairan" | "lainnya"
      payroll_mutasi_status: "pending" | "disetujui" | "ditolak"
      receipt_type: "SALE" | "RETURN" | "SHIFT_REPORT"
      status_transfer:
        | "DRAFT"
        | "REQUESTED"
        | "APPROVED"
        | "IN_TRANSIT"
        | "RECEIVED"
        | "REJECTED"
        | "CANCELED"
      tipe_gudang: "PUSAT" | "CABANG" | "RETUR" | "TRANSIT"
      tipe_pengeluaran_gudang:
        | "RUSAK"
        | "KADALUARSA"
        | "PEMAKAIAN_SENDIRI"
        | "SAMPEL_PROMOSI"
        | "SELISIH_HILANG"
        | "LAINNYA"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      ledger_sumber: [
        "PENJUALAN_SHIFT",
        "PEMBELIAN_STOK",
        "BIAYA_OPERASIONAL",
        "KASBON",
        "GAJI",
        "MODAL",
        "LAIN_LAIN",
        "RETUR_PENJUALAN",
        "BEBAN_SUSUT_GUDANG",
        "RETUR_PEMBELIAN",
      ],
      ledger_tipe: ["PEMASUKAN", "PENGELUARAN"],
      payroll_mutasi_jenis: ["kredit", "debit"],
      payroll_mutasi_kategori: ["gaji", "kasbon", "pencairan", "lainnya"],
      payroll_mutasi_status: ["pending", "disetujui", "ditolak"],
      receipt_type: ["SALE", "RETURN", "SHIFT_REPORT"],
      status_transfer: [
        "DRAFT",
        "REQUESTED",
        "APPROVED",
        "IN_TRANSIT",
        "RECEIVED",
        "REJECTED",
        "CANCELED",
      ],
      tipe_gudang: ["PUSAT", "CABANG", "RETUR", "TRANSIT"],
      tipe_pengeluaran_gudang: [
        "RUSAK",
        "KADALUARSA",
        "PEMAKAIAN_SENDIRI",
        "SAMPEL_PROMOSI",
        "SELISIH_HILANG",
        "LAINNYA",
      ],
    },
  },
} as const
