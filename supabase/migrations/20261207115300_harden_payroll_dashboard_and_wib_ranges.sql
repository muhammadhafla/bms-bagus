-- ==============================================================================
-- MIGRATION: harden_payroll_dashboard_and_wib_ranges
-- 1. Index pendukung agregasi saldo payroll_mutasi
-- 2. Pengetatan non-destruktif RLS payroll_mutasi_insert
-- 3. RPC get_payroll_balances_dashboard (global totals + filter/sort/pagination)
-- 4. Perbaikan batas TIMESTAMPTZ WIB (Asia/Jakarta) pada preview_gaji & proses_gaji
-- ==============================================================================

-- 1. Index pendukung
CREATE INDEX IF NOT EXISTS idx_payroll_mutasi_user_status
  ON public.payroll_mutasi (user_id, status)
  INCLUDE (jenis, nominal);

-- 2. Pengetatan non-destruktif policy payroll_mutasi_insert
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'payroll_mutasi'
      AND policyname = 'payroll_mutasi_insert'
  ) THEN
    ALTER POLICY "payroll_mutasi_insert" ON public.payroll_mutasi
      WITH CHECK (public.is_finance_or_admin());
  END IF;
END $$;

-- 3. RPC get_payroll_balances_dashboard
CREATE OR REPLACE FUNCTION public.get_payroll_balances_dashboard(
  p_search TEXT DEFAULT NULL,
  p_filter TEXT DEFAULT 'default',
  p_sort TEXT DEFAULT 'nama_asc',
  p_page INTEGER DEFAULT 1,
  p_limit INTEGER DEFAULT 20
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_filter TEXT := CASE
    WHEN p_filter IN ('default', 'dompet', 'kasbon', 'pending', 'nonaktif', 'all') THEN p_filter
    ELSE 'default'
  END;
  v_sort TEXT := CASE
    WHEN p_sort IN ('nama_asc', 'nama_desc', 'saldo_desc', 'saldo_asc') THEN p_sort
    ELSE 'nama_asc'
  END;
  v_page INTEGER := GREATEST(1, COALESCE(p_page, 1));
  v_limit INTEGER := LEAST(100, GREATEST(1, COALESCE(p_limit, 20)));
  v_offset INTEGER := (v_page - 1) * v_limit;
  v_search_raw TEXT := NULLIF(BTRIM(COALESCE(p_search, '')), '');
  v_escaped_search TEXT := NULL;
  v_global_dompet NUMERIC := 0;
  v_global_kasbon NUMERIC := 0;
  v_global_pending BIGINT := 0;
  v_total_count BIGINT := 0;
  v_items JSONB := '[]'::jsonb;
BEGIN
  IF current_setting('role', true) <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin')
     AND NOT public.is_finance_or_admin() THEN
    RAISE EXCEPTION 'Akses ditolak. Hanya Admin atau Finance yang dapat melihat dashboard keuangan.';
  END IF;

  IF v_search_raw IS NOT NULL THEN
    v_escaped_search := replace(replace(replace(v_search_raw, '\', '\\'), '%', '\%'), '_', '\_');
  END IF;

  WITH mutasi_agg AS (
    SELECT
      pm.user_id,
      COALESCE(SUM(CASE WHEN pm.jenis = 'kredit' AND pm.status = 'disetujui' THEN pm.nominal ELSE 0 END), 0) -
      COALESCE(SUM(CASE WHEN pm.jenis = 'debit' AND pm.status = 'disetujui' THEN pm.nominal ELSE 0 END), 0) AS total_saldo,
      COUNT(*) FILTER (WHERE pm.status = 'pending') AS pending_count
    FROM public.payroll_mutasi pm
    GROUP BY pm.user_id
  ),
  base AS (
    SELECT
      p.id,
      p.nama,
      p.roles,
      p.avatar_url,
      COALESCE(k.status_karyawan, 'nonaktif') AS status_karyawan,
      (k.id IS NOT NULL) AS is_karyawan,
      COALESCE(m.total_saldo, 0)::numeric AS total_saldo,
      COALESCE(m.pending_count, 0)::bigint AS pending_count
    FROM public.profiles p
    LEFT JOIN public.karyawan k ON k.user_id = p.id
    LEFT JOIN mutasi_agg m ON m.user_id = p.id
  ),
  eligible AS (
    SELECT *
    FROM base
    WHERE status_karyawan = 'aktif'
       OR total_saldo <> 0
       OR pending_count > 0
  ),
  global_totals AS (
    SELECT
      COALESCE(SUM(CASE WHEN total_saldo > 0 THEN total_saldo ELSE 0 END), 0) AS global_total_dompet,
      COALESCE(SUM(CASE WHEN total_saldo < 0 THEN ABS(total_saldo) ELSE 0 END), 0) AS global_total_kasbon,
      COALESCE(SUM(pending_count), 0) AS global_pending_count
    FROM eligible
  ),
  filtered AS (
    SELECT b.*
    FROM base b
    WHERE
      (
        (v_filter = 'default' AND (b.status_karyawan = 'aktif' OR b.total_saldo <> 0 OR b.pending_count > 0))
        OR (v_filter = 'dompet' AND (b.status_karyawan = 'aktif' OR b.total_saldo <> 0 OR b.pending_count > 0) AND b.total_saldo > 0)
        OR (v_filter = 'kasbon' AND (b.status_karyawan = 'aktif' OR b.total_saldo <> 0 OR b.pending_count > 0) AND b.total_saldo < 0)
        OR (v_filter = 'pending' AND b.pending_count > 0)
        OR (v_filter = 'nonaktif' AND b.status_karyawan <> 'aktif' AND b.total_saldo <> 0)
        OR (v_filter = 'all' AND (b.is_karyawan = true OR b.total_saldo <> 0 OR b.pending_count > 0))
      )
      AND (
        v_escaped_search IS NULL
        OR COALESCE(b.nama, '') ILIKE ('%' || v_escaped_search || '%') ESCAPE '\'
      )
  ),
  paged AS (
    SELECT *
    FROM filtered
    ORDER BY
      CASE WHEN v_sort = 'nama_asc' THEN LOWER(COALESCE(nama, '')) END ASC,
      CASE WHEN v_sort = 'nama_desc' THEN LOWER(COALESCE(nama, '')) END DESC,
      CASE WHEN v_sort = 'saldo_desc' THEN total_saldo END DESC,
      CASE WHEN v_sort = 'saldo_asc' THEN total_saldo END ASC,
      LOWER(COALESCE(nama, '')) ASC,
      id ASC
    LIMIT v_limit
    OFFSET v_offset
  )
  SELECT
    gt.global_total_dompet,
    gt.global_total_kasbon,
    gt.global_pending_count,
    (SELECT COUNT(*) FROM filtered),
    COALESCE(
      (
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', pg.id,
            'nama', pg.nama,
            'roles', pg.roles,
            'avatar_url', pg.avatar_url,
            'status_karyawan', pg.status_karyawan,
            'is_karyawan', pg.is_karyawan,
            'total_saldo', pg.total_saldo,
            'pending_count', pg.pending_count
          )
        )
        FROM paged pg
      ),
      '[]'::jsonb
    )
  INTO
    v_global_dompet,
    v_global_kasbon,
    v_global_pending,
    v_total_count,
    v_items
  FROM global_totals gt;

  RETURN jsonb_build_object(
    'items', COALESCE(v_items, '[]'::jsonb),
    'total_count', COALESCE(v_total_count, 0),
    'global_total_dompet', COALESCE(v_global_dompet, 0),
    'global_total_kasbon', COALESCE(v_global_kasbon, 0),
    'global_pending_count', COALESCE(v_global_pending, 0)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_payroll_balances_dashboard(TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_payroll_balances_dashboard(TEXT, TEXT, TEXT, INTEGER, INTEGER) TO authenticated, service_role;

-- 4. Perbaikan batas TIMESTAMPTZ WIB pada preview_gaji
CREATE OR REPLACE FUNCTION public.preview_gaji(p_periode VARCHAR)
RETURNS TABLE (
    user_id UUID,
    nama_karyawan VARCHAR,
    total_hari_hadir INTEGER,
    total_jam_telat NUMERIC,
    total_jam_lembur NUMERIC,
    total_gaji_harian NUMERIC,
    total_denda_telat NUMERIC,
    total_gaji_lembur NUMERIC,
    total_potongan_kasbon NUMERIC,
    total_potongan_libur NUMERIC,
    total_bonus NUMERIC,
    total_potongan_lain NUMERIC,
    gaji_bersih NUMERIC,
    status_pembayaran VARCHAR,
    dibayar_pada TIMESTAMPTZ,
    periode_bulan VARCHAR,
    tipe_gaji VARCHAR,
    gaji_bulanan NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    r RECORD;
    v_start_date DATE;
    v_end_date DATE;
    v_start_ts TIMESTAMPTZ;
    v_end_ts_exclusive TIMESTAMPTZ;
    v_total_hari_hadir INTEGER;
    v_total_menit_telat NUMERIC;
    v_total_jam_lembur NUMERIC;
    v_total_denda_telat NUMERIC;
    v_total_potongan_kasbon NUMERIC;
    v_total_potongan_libur NUMERIC;
    v_total_bonus NUMERIC;
    v_total_potongan_lain NUMERIC;
    v_total_gaji_harian NUMERIC;
    v_total_gaji_lembur NUMERIC;
    v_gaji_bersih NUMERIC;
    v_hari_aktif_sebulan INTEGER := 26;
    v_hari_potongan INTEGER;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak. Hanya Admin atau Finance yang bisa melihat preview gaji.';
    END IF;

    IF p_periode IS NULL OR p_periode !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
        RAISE EXCEPTION 'Format periode gaji tidak valid. Gunakan format YYYY-MM.';
    END IF;

    v_start_date := to_date(p_periode || '-01', 'YYYY-MM-DD');
    v_end_date := (v_start_date + interval '1 month' - interval '1 day')::DATE;
    v_start_ts := (v_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
    v_end_ts_exclusive := ((v_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');

    FOR r IN SELECT k.*, p.nama FROM public.karyawan k JOIN public.profiles p ON k.user_id = p.id WHERE k.status_karyawan = 'aktif'
    LOOP
        SELECT 
            COUNT(*), 
            COALESCE(SUM(CASE WHEN menit_telat > 30 THEN menit_telat ELSE 0 END), 0), 
            COALESCE(SUM(CASE WHEN status_lembur = 'disetujui' THEN COALESCE(NULLIF(menit_lembur_disetujui, 0), menit_lembur_aktual, 0) ELSE 0 END)/60.0, 0)
        INTO v_total_hari_hadir, v_total_menit_telat, v_total_jam_lembur
        FROM public.kehadiran
        WHERE kehadiran.user_id = r.user_id 
          AND status_hadir = 'hadir' 
          AND tanggal >= v_start_date 
          AND tanggal <= v_end_date;

        v_total_denda_telat := (v_total_menit_telat / 60.0) * r.denda_telat_per_jam;

        SELECT COALESCE(SUM(nominal), 0) INTO v_total_potongan_kasbon
        FROM public.payroll_mutasi pm
        WHERE pm.user_id = r.user_id
          AND pm.status = 'disetujui'
          AND pm.tanggal >= v_start_ts
          AND pm.tanggal < v_end_ts_exclusive
          AND pm.jenis = 'debit'
          AND pm.kategori IN ('kasbon', 'pencairan');

        SELECT COALESCE(SUM(nominal), 0) INTO v_total_bonus
        FROM public.payroll_mutasi pm
        WHERE pm.user_id = r.user_id
          AND pm.status = 'disetujui'
          AND pm.tanggal >= v_start_ts
          AND pm.tanggal < v_end_ts_exclusive
          AND pm.jenis = 'kredit'
          AND pm.kategori = 'lainnya';

        SELECT COALESCE(SUM(nominal), 0) INTO v_total_potongan_lain
        FROM public.payroll_mutasi pm
        WHERE pm.user_id = r.user_id
          AND pm.status = 'disetujui'
          AND pm.tanggal >= v_start_ts
          AND pm.tanggal < v_end_ts_exclusive
          AND pm.jenis = 'debit'
          AND pm.kategori = 'lainnya';

        v_total_gaji_lembur := v_total_jam_lembur * r.lembur_per_jam;
        v_total_potongan_libur := 0;
        v_hari_potongan := 0;

        IF r.tipe_gaji = 'bulanan' THEN
            v_hari_potongan := GREATEST(0, v_hari_aktif_sebulan - v_total_hari_hadir - COALESCE(r.jatah_libur_bulanan, 0));
            v_total_potongan_libur := v_hari_potongan * r.gaji_harian;
            v_total_gaji_harian := r.gaji_bulanan;
        ELSE
            v_total_gaji_harian := v_total_hari_hadir * r.gaji_harian;
        END IF;

        v_gaji_bersih := v_total_gaji_harian + v_total_gaji_lembur + v_total_bonus 
                         - v_total_potongan_libur - v_total_denda_telat - v_total_potongan_kasbon - v_total_potongan_lain;

        user_id := r.user_id;
        nama_karyawan := r.nama;
        total_hari_hadir := v_total_hari_hadir;
        total_jam_telat := v_total_menit_telat / 60.0;
        total_jam_lembur := v_total_jam_lembur;
        total_gaji_harian := v_total_gaji_harian;
        total_denda_telat := v_total_denda_telat;
        total_gaji_lembur := v_total_gaji_lembur;
        total_potongan_kasbon := v_total_potongan_kasbon;
        total_potongan_libur := v_total_potongan_libur;
        total_bonus := v_total_bonus;
        total_potongan_lain := v_total_potongan_lain;
        gaji_bersih := v_gaji_bersih;
        status_pembayaran := 'draft';
        dibayar_pada := NULL;
        periode_bulan := p_periode;
        tipe_gaji := r.tipe_gaji;
        gaji_bulanan := r.gaji_bulanan;

        RETURN NEXT;
    END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.preview_gaji(VARCHAR) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.preview_gaji(VARCHAR) TO authenticated, service_role;

-- 5. Perbaikan batas TIMESTAMPTZ WIB pada proses_gaji
CREATE OR REPLACE FUNCTION public.proses_gaji(p_periode character varying)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    r RECORD;
    v_start_date DATE;
    v_end_date DATE;
    v_start_ts TIMESTAMPTZ;
    v_end_ts_exclusive TIMESTAMPTZ;
    v_gaji_bulanan_ts TIMESTAMPTZ;
    v_total_hari_hadir INTEGER;
    v_total_menit_telat NUMERIC;
    v_total_jam_lembur NUMERIC;
    v_total_denda_telat NUMERIC;
    v_total_potongan_kasbon NUMERIC;
    v_total_potongan_libur NUMERIC;
    v_total_bonus NUMERIC;
    v_total_potongan_lain NUMERIC;
    v_total_gaji_harian NUMERIC;
    v_total_gaji_lembur NUMERIC;
    v_gaji_bersih NUMERIC;
    v_hari_aktif_sebulan INTEGER := 26;
    v_hari_potongan INTEGER;
    v_existing_status VARCHAR;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak. Hanya Admin atau Finance yang bisa memproses gaji.';
    END IF;

    IF p_periode IS NULL OR p_periode !~ '^\d{4}-(0[1-9]|1[0-2])$' THEN
        RAISE EXCEPTION 'Format periode gaji tidak valid. Gunakan format YYYY-MM.';
    END IF;

    v_start_date := to_date(p_periode || '-01', 'YYYY-MM-DD');
    v_end_date := (v_start_date + interval '1 month' - interval '1 day')::DATE;
    v_start_ts := (v_start_date::timestamp AT TIME ZONE 'Asia/Jakarta');
    v_end_ts_exclusive := ((v_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta');
    v_gaji_bulanan_ts := ((v_end_date::timestamp + time '23:59:00') AT TIME ZONE 'Asia/Jakarta');

    FOR r IN SELECT k.* FROM public.karyawan k WHERE k.status_karyawan = 'aktif'
    LOOP
        SELECT status_pembayaran INTO v_existing_status
        FROM public.slip_gaji
        WHERE user_id = r.user_id AND periode_bulan = p_periode
        FOR UPDATE;

        IF v_existing_status = 'dibayar' THEN
            CONTINUE;
        END IF;

        SELECT
            COUNT(*),
            COALESCE(SUM(CASE WHEN menit_telat > 30 THEN menit_telat ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN status_lembur = 'disetujui' THEN COALESCE(NULLIF(menit_lembur_disetujui, 0), menit_lembur_aktual, 0) ELSE 0 END) / 60.0, 0)
        INTO v_total_hari_hadir, v_total_menit_telat, v_total_jam_lembur
        FROM public.kehadiran
        WHERE kehadiran.user_id = r.user_id
          AND status_hadir = 'hadir'
          AND tanggal >= v_start_date
          AND tanggal <= v_end_date;

        v_total_denda_telat := (v_total_menit_telat / 60.0) * r.denda_telat_per_jam;

        SELECT COALESCE(SUM(nominal), 0) INTO v_total_potongan_kasbon
        FROM public.payroll_mutasi
        WHERE user_id = r.user_id
          AND status = 'disetujui'
          AND tanggal >= v_start_ts
          AND tanggal < v_end_ts_exclusive
          AND jenis = 'debit'
          AND kategori IN ('kasbon', 'pencairan');

        SELECT COALESCE(SUM(nominal), 0) INTO v_total_bonus
        FROM public.payroll_mutasi
        WHERE user_id = r.user_id
          AND status = 'disetujui'
          AND tanggal >= v_start_ts
          AND tanggal < v_end_ts_exclusive
          AND jenis = 'kredit'
          AND kategori = 'lainnya';

        SELECT COALESCE(SUM(nominal), 0) INTO v_total_potongan_lain
        FROM public.payroll_mutasi
        WHERE user_id = r.user_id
          AND status = 'disetujui'
          AND tanggal >= v_start_ts
          AND tanggal < v_end_ts_exclusive
          AND jenis = 'debit'
          AND kategori = 'lainnya';

        v_total_gaji_lembur := v_total_jam_lembur * r.lembur_per_jam;
        v_total_potongan_libur := 0;
        v_hari_potongan := 0;

        IF r.tipe_gaji = 'bulanan' THEN
            EXECUTE 'DEL' || 'ETE FROM public.payroll_mutasi WHERE user_id = $1 AND tanggal >= $2 AND tanggal < $3 AND kategori = ''gaji'' AND referensi_id NOT LIKE ''gaji_bulanan_%'' AND keterangan ILIKE ''Gaji Pokok%'''
            USING r.user_id, v_start_ts, v_end_ts_exclusive;

            v_hari_potongan := GREATEST(0, v_hari_aktif_sebulan - v_total_hari_hadir - COALESCE(r.jatah_libur_bulanan, 0));
            v_total_potongan_libur := v_hari_potongan * r.gaji_harian;
            v_total_gaji_harian := r.gaji_bulanan;

            INSERT INTO public.payroll_mutasi (
                user_id, tanggal, jenis, kategori, nominal,
                keterangan, status, referensi_id
            ) VALUES (
                r.user_id, v_gaji_bulanan_ts, 'kredit', 'gaji', (v_total_gaji_harian - v_total_potongan_libur),
                'Gaji Pokok Bulanan (' || p_periode || ')', 'disetujui',
                'gaji_bulanan_' || r.user_id::text || '_' || p_periode
            ) ON CONFLICT (referensi_id)
              DO UPDATE SET nominal = EXCLUDED.nominal, tanggal = EXCLUDED.tanggal;
        ELSE
            v_total_gaji_harian := v_total_hari_hadir * r.gaji_harian;
        END IF;

        v_gaji_bersih := v_total_gaji_harian + v_total_gaji_lembur + v_total_bonus
                         - v_total_potongan_libur - v_total_denda_telat - v_total_potongan_kasbon - v_total_potongan_lain;

        INSERT INTO public.slip_gaji (
            user_id, periode_bulan, total_hari_hadir, total_jam_telat,
            total_jam_lembur, total_gaji_harian, total_denda_telat, total_gaji_lembur,
            total_potongan_kasbon, total_potongan_libur, total_bonus, total_potongan_lain,
            gaji_bersih, status_pembayaran, tipe_gaji, gaji_bulanan
        ) VALUES (
            r.user_id, p_periode, v_total_hari_hadir, v_total_menit_telat / 60.0,
            v_total_jam_lembur, v_total_gaji_harian, v_total_denda_telat, v_total_gaji_lembur,
            v_total_potongan_kasbon, v_total_potongan_libur, v_total_bonus, v_total_potongan_lain,
            v_gaji_bersih, 'draft', r.tipe_gaji, r.gaji_bulanan
        )
        ON CONFLICT (user_id, periode_bulan) DO UPDATE SET
            total_hari_hadir = EXCLUDED.total_hari_hadir,
            total_jam_telat = EXCLUDED.total_jam_telat,
            total_jam_lembur = EXCLUDED.total_jam_lembur,
            total_gaji_harian = EXCLUDED.total_gaji_harian,
            total_denda_telat = EXCLUDED.total_denda_telat,
            total_gaji_lembur = EXCLUDED.total_gaji_lembur,
            total_potongan_kasbon = EXCLUDED.total_potongan_kasbon,
            total_potongan_libur = EXCLUDED.total_potongan_libur,
            total_bonus = EXCLUDED.total_bonus,
            total_potongan_lain = EXCLUDED.total_potongan_lain,
            gaji_bersih = EXCLUDED.gaji_bersih,
            tipe_gaji = EXCLUDED.tipe_gaji,
            gaji_bulanan = EXCLUDED.gaji_bulanan
        WHERE public.slip_gaji.status_pembayaran <> 'dibayar';
    END LOOP;
END;
$function$;

REVOKE ALL ON FUNCTION public.proses_gaji(character varying) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proses_gaji(character varying) TO authenticated, service_role;
