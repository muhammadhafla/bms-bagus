-- ==============================================================================
-- MIGRATION: 20261211194500_add_banding_absen_feature.sql
-- Fitur Banding Absen (Employee Appeal, Admin/Finance Review, Storage & Push)
-- ==============================================================================

-- 1. Tabel public.banding_absen
CREATE TABLE IF NOT EXISTS public.banding_absen (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL,
    kehadiran_id UUID NULL,
    tanggal DATE NOT NULL,
    jenis_banding VARCHAR(30) NOT NULL CHECK (jenis_banding IN ('lupa_pulang', 'koreksi_masuk', 'lupa_absen')),
    waktu_masuk_diajukan TIMESTAMPTZ NULL,
    waktu_pulang_diajukan TIMESTAMPTZ NULL,
    lokasi_id_diajukan UUID NULL,
    alasan TEXT NOT NULL,
    bukti_path TEXT NULL,
    waktu_masuk_sebelum TIMESTAMPTZ NULL,
    waktu_pulang_sebelum TIMESTAMPTZ NULL,
    status_hadir_sebelum VARCHAR(20) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'disetujui', 'ditolak', 'dibatalkan')),
    waktu_masuk_disetujui TIMESTAMPTZ NULL,
    waktu_pulang_disetujui TIMESTAMPTZ NULL,
    lokasi_id_disetujui UUID NULL,
    catatan_admin TEXT NULL,
    reviewed_by UUID NULL,
    reviewed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT banding_absen_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
    CONSTRAINT banding_absen_kehadiran_id_fkey FOREIGN KEY (kehadiran_id) REFERENCES public.kehadiran(id) ON DELETE SET NULL,
    CONSTRAINT banding_absen_lokasi_diajukan_fkey FOREIGN KEY (lokasi_id_diajukan) REFERENCES public.lokasi_kerja(id) ON DELETE SET NULL,
    CONSTRAINT banding_absen_lokasi_disetujui_fkey FOREIGN KEY (lokasi_id_disetujui) REFERENCES public.lokasi_kerja(id) ON DELETE SET NULL,
    CONSTRAINT banding_absen_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES public.profiles(id) ON DELETE SET NULL
);

-- 2. Indexes (termasuk partial unique index 1 pending per user+tanggal)
CREATE UNIQUE INDEX IF NOT EXISTS uq_banding_absen_user_tanggal_pending
    ON public.banding_absen (user_id, tanggal)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_banding_absen_user_created
    ON public.banding_absen (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_banding_absen_status_created
    ON public.banding_absen (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_banding_absen_kehadiran_id
    ON public.banding_absen (kehadiran_id)
    WHERE kehadiran_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_banding_absen_tanggal
    ON public.banding_absen (tanggal DESC);

CREATE INDEX IF NOT EXISTS idx_banding_absen_reviewed_by
    ON public.banding_absen (reviewed_by)
    WHERE reviewed_by IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_banding_absen_lokasi_diajukan
    ON public.banding_absen (lokasi_id_diajukan)
    WHERE lokasi_id_diajukan IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_banding_absen_lokasi_disetujui
    ON public.banding_absen (lokasi_id_disetujui)
    WHERE lokasi_id_disetujui IS NOT NULL;

-- 3. RLS & Realtime untuk public.banding_absen (write dikunci lewat RPC)
ALTER TABLE public.banding_absen ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'banding_absen'
          AND policyname = 'banding_absen_select_own_or_admin'
    ) THEN
        CREATE POLICY "banding_absen_select_own_or_admin"
        ON public.banding_absen
        FOR SELECT
        TO authenticated
        USING (
            user_id = (SELECT auth.uid())
            OR (SELECT public.is_finance_or_admin())
        );
    END IF;
END $$;

ALTER TABLE public.banding_absen REPLICA IDENTITY FULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'banding_absen'
    ) THEN
        EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.banding_absen';
    END IF;
END $$;

-- 4. Private Storage Bucket 'banding-absen' & RLS storage.objects
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'banding-absen',
    'banding-absen',
    false,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname = 'banding_absen_storage_insert_own'
    ) THEN
        CREATE POLICY "banding_absen_storage_insert_own"
        ON storage.objects
        FOR INSERT
        TO authenticated
        WITH CHECK (
            bucket_id = 'banding-absen'
            AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname = 'banding_absen_storage_select_own_or_admin'
    ) THEN
        CREATE POLICY "banding_absen_storage_select_own_or_admin"
        ON storage.objects
        FOR SELECT
        TO authenticated
        USING (
            bucket_id = 'banding-absen'
            AND (
                (storage.foldername(name))[1] = (SELECT auth.uid())::text
                OR (SELECT public.is_finance_or_admin())
            )
        );
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname = 'banding_absen_storage_delete_own_or_admin'
    ) THEN
        CREATE POLICY "banding_absen_storage_delete_own_or_admin"
        ON storage.objects
        FOR DELETE
        TO authenticated
        USING (
            bucket_id = 'banding-absen'
            AND (
                (storage.foldername(name))[1] = (SELECT auth.uid())::text
                OR (SELECT public.is_finance_or_admin())
            )
        );
    END IF;
END $$;

-- 5. RPC ajukan_banding_absen
CREATE OR REPLACE FUNCTION public.ajukan_banding_absen(
    p_tanggal DATE,
    p_jenis_banding VARCHAR,
    p_jam_masuk TIME DEFAULT NULL,
    p_jam_pulang TIME DEFAULT NULL,
    p_lokasi_id UUID DEFAULT NULL,
    p_alasan TEXT DEFAULT NULL,
    p_bukti_path TEXT DEFAULT NULL
)
RETURNS public.banding_absen
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $$
DECLARE
    v_user_id UUID;
    v_karyawan public.karyawan;
    v_kehadiran public.kehadiran;
    v_banding public.banding_absen;
    v_now TIMESTAMPTZ := now();
    v_today DATE := (v_now AT TIME ZONE 'Asia/Jakarta')::DATE;
    v_tanggal_str TEXT;
    v_periode VARCHAR(7);
    v_slip_status VARCHAR(20);
    v_alasan TEXT;
    v_bukti_path TEXT;
    v_masuk_ts TIMESTAMPTZ;
    v_pulang_ts TIMESTAMPTZ;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Pengguna tidak terautentikasi.';
    END IF;

    SELECT * INTO v_karyawan
    FROM public.karyawan
    WHERE user_id = v_user_id;

    IF v_karyawan.id IS NULL THEN
        RAISE EXCEPTION 'Profil karyawan tidak ditemukan.';
    END IF;

    IF p_tanggal IS NULL THEN
        RAISE EXCEPTION 'Tanggal banding wajib diisi.';
    END IF;

    IF p_tanggal > v_today THEN
        RAISE EXCEPTION 'Tanggal banding tidak boleh di masa depan.';
    END IF;

    IF p_tanggal < (v_today - 7) THEN
        RAISE EXCEPTION 'Banding absen hanya dapat diajukan maksimal 7 hari ke belakang.';
    END IF;

    IF COALESCE(p_jenis_banding, '') NOT IN ('lupa_pulang', 'koreksi_masuk', 'lupa_absen') THEN
        RAISE EXCEPTION 'Jenis banding tidak valid.';
    END IF;

    v_alasan := NULLIF(BTRIM(COALESCE(p_alasan, '')), '');
    IF v_alasan IS NULL THEN
        RAISE EXCEPTION 'Alasan pengajuan banding wajib diisi.';
    END IF;

    v_bukti_path := NULLIF(BTRIM(COALESCE(p_bukti_path, '')), '');
    IF v_bukti_path IS NOT NULL THEN
        IF v_bukti_path NOT LIKE (v_user_id::text || '/%') OR position('..' in v_bukti_path) > 0 THEN
            RAISE EXCEPTION 'Path bukti lampiran tidak valid.';
        END IF;
    END IF;

    v_periode := to_char(p_tanggal, 'YYYY-MM');
    SELECT status_pembayaran INTO v_slip_status
    FROM public.slip_gaji
    WHERE user_id = v_user_id
      AND periode_bulan = v_periode
    LIMIT 1;

    IF v_slip_status = 'dibayar' THEN
        RAISE EXCEPTION 'Periode gaji % sudah dibayar dan terkunci.', v_periode;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public.banding_absen
        WHERE user_id = v_user_id
          AND tanggal = p_tanggal
          AND status = 'pending'
    ) THEN
        RAISE EXCEPTION 'Anda masih memiliki pengajuan banding berstatus pending untuk tanggal ini.';
    END IF;

    IF p_lokasi_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.lokasi_kerja
            WHERE id = p_lokasi_id AND is_active = true
        ) THEN
            RAISE EXCEPTION 'Lokasi kerja tidak ditemukan atau tidak aktif.';
        END IF;
    END IF;

    SELECT * INTO v_kehadiran
    FROM public.kehadiran
    WHERE user_id = v_user_id
      AND tanggal = p_tanggal;

    v_tanggal_str := to_char(p_tanggal, 'YYYY-MM-DD');

    IF p_jam_masuk IS NOT NULL THEN
        v_masuk_ts := (v_tanggal_str || ' ' || to_char(p_jam_masuk, 'HH24:MI:SS'))::timestamp AT TIME ZONE 'Asia/Jakarta';
        IF p_tanggal = v_today AND v_masuk_ts > v_now THEN
            RAISE EXCEPTION 'Jam masuk usulan tidak boleh melebihi waktu saat ini.';
        END IF;
    END IF;

    IF p_jam_pulang IS NOT NULL THEN
        v_pulang_ts := (v_tanggal_str || ' ' || to_char(p_jam_pulang, 'HH24:MI:SS'))::timestamp AT TIME ZONE 'Asia/Jakarta';
        IF p_tanggal = v_today AND v_pulang_ts > v_now THEN
            RAISE EXCEPTION 'Jam pulang usulan tidak boleh melebihi waktu saat ini.';
        END IF;
    END IF;

    IF p_jenis_banding = 'lupa_pulang' THEN
        IF v_kehadiran.id IS NULL OR v_kehadiran.status_hadir <> 'hadir' OR v_kehadiran.waktu_masuk IS NULL THEN
            RAISE EXCEPTION 'Banding lupa absen pulang hanya berlaku jika Anda sudah tercatat absen masuk pada tanggal tersebut.';
        END IF;
        IF v_kehadiran.waktu_pulang IS NOT NULL THEN
            RAISE EXCEPTION 'Anda sudah memiliki catatan jam pulang pada tanggal tersebut.';
        END IF;
        IF v_pulang_ts IS NULL THEN
            RAISE EXCEPTION 'Jam pulang usulan wajib diisi.';
        END IF;
        IF v_pulang_ts <= v_kehadiran.waktu_masuk THEN
            RAISE EXCEPTION 'Jam pulang usulan harus lebih akhir dari jam masuk tercatat.';
        END IF;
        v_masuk_ts := NULL;

    ELSIF p_jenis_banding = 'koreksi_masuk' THEN
        IF v_kehadiran.id IS NULL OR v_kehadiran.status_hadir <> 'hadir' THEN
            RAISE EXCEPTION 'Koreksi jam masuk hanya berlaku untuk kehadiran berstatus hadir.';
        END IF;
        IF v_masuk_ts IS NULL THEN
            RAISE EXCEPTION 'Jam masuk usulan wajib diisi.';
        END IF;
        IF v_kehadiran.waktu_pulang IS NOT NULL AND v_masuk_ts >= v_kehadiran.waktu_pulang THEN
            RAISE EXCEPTION 'Jam masuk usulan harus lebih awal dari jam pulang tercatat.';
        END IF;
        v_pulang_ts := NULL;

    ELSIF p_jenis_banding = 'lupa_absen' THEN
        IF v_kehadiran.id IS NOT NULL AND v_kehadiran.status_hadir <> 'alpha' THEN
            RAISE EXCEPTION 'Data kehadiran pada tanggal tersebut sudah tercatat (status: %). Gunakan jenis banding lain.', v_kehadiran.status_hadir;
        END IF;
        IF p_lokasi_id IS NULL THEN
            RAISE EXCEPTION 'Lokasi kerja wajib dipilih untuk banding lupa/gagal absen.';
        END IF;
        IF v_masuk_ts IS NULL THEN
            RAISE EXCEPTION 'Jam masuk usulan wajib diisi.';
        END IF;
        IF p_tanggal < v_today AND v_pulang_ts IS NULL THEN
            RAISE EXCEPTION 'Jam pulang usulan wajib diisi untuk tanggal sebelum hari ini.';
        END IF;
        IF v_pulang_ts IS NOT NULL AND v_pulang_ts <= v_masuk_ts THEN
            RAISE EXCEPTION 'Jam pulang usulan harus lebih akhir dari jam masuk usulan.';
        END IF;
    END IF;

    INSERT INTO public.banding_absen (
        user_id,
        kehadiran_id,
        tanggal,
        jenis_banding,
        waktu_masuk_diajukan,
        waktu_pulang_diajukan,
        lokasi_id_diajukan,
        alasan,
        bukti_path,
        waktu_masuk_sebelum,
        waktu_pulang_sebelum,
        status_hadir_sebelum,
        status
    ) VALUES (
        v_user_id,
        v_kehadiran.id,
        p_tanggal,
        p_jenis_banding,
        v_masuk_ts,
        v_pulang_ts,
        p_lokasi_id,
        v_alasan,
        v_bukti_path,
        v_kehadiran.waktu_masuk,
        v_kehadiran.waktu_pulang,
        v_kehadiran.status_hadir,
        'pending'
    )
    RETURNING * INTO v_banding;

    RETURN v_banding;
END;
$$;

REVOKE ALL ON FUNCTION public.ajukan_banding_absen(DATE, VARCHAR, TIME, TIME, UUID, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ajukan_banding_absen(DATE, VARCHAR, TIME, TIME, UUID, TEXT, TEXT) TO authenticated, service_role;

-- 6. RPC batalkan_banding_absen
CREATE OR REPLACE FUNCTION public.batalkan_banding_absen(
    p_banding_id UUID
)
RETURNS public.banding_absen
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $$
DECLARE
    v_user_id UUID;
    v_banding public.banding_absen;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Pengguna tidak terautentikasi.';
    END IF;

    SELECT * INTO v_banding
    FROM public.banding_absen
    WHERE id = p_banding_id
    FOR UPDATE;

    IF v_banding.id IS NULL THEN
        RAISE EXCEPTION 'Pengajuan banding tidak ditemukan.';
    END IF;

    IF v_banding.user_id <> v_user_id THEN
        RAISE EXCEPTION 'Anda tidak memiliki izin untuk membatalkan pengajuan ini.';
    END IF;

    IF v_banding.status <> 'pending' THEN
        RAISE EXCEPTION 'Hanya pengajuan berstatus pending yang dapat dibatalkan.';
    END IF;

    UPDATE public.banding_absen
    SET status = 'dibatalkan',
        updated_at = now()
    WHERE id = p_banding_id
    RETURNING * INTO v_banding;

    RETURN v_banding;
END;
$$;

REVOKE ALL ON FUNCTION public.batalkan_banding_absen(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.batalkan_banding_absen(UUID) TO authenticated, service_role;

-- 7. RPC review_banding_absen
CREATE OR REPLACE FUNCTION public.review_banding_absen(
    p_banding_id UUID,
    p_keputusan VARCHAR,
    p_jam_masuk TIME DEFAULT NULL,
    p_jam_pulang TIME DEFAULT NULL,
    p_lokasi_id UUID DEFAULT NULL,
    p_catatan_admin TEXT DEFAULT NULL
)
RETURNS public.banding_absen
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $$
DECLARE
    v_reviewer_id UUID;
    v_banding public.banding_absen;
    v_karyawan public.karyawan;
    v_kehadiran public.kehadiran;
    v_now TIMESTAMPTZ := now();
    v_today DATE := (v_now AT TIME ZONE 'Asia/Jakarta')::DATE;
    v_tanggal_str TEXT;
    v_periode VARCHAR(7);
    v_slip_status VARCHAR(20);
    v_catatan TEXT;
    v_standard_masuk TIMESTAMPTZ;
    v_final_masuk TIMESTAMPTZ;
    v_final_pulang TIMESTAMPTZ;
    v_final_lokasi_id UUID;
    v_menit_kerja INTEGER := 0;
    v_menit_telat INTEGER := 0;
BEGIN
    v_reviewer_id := auth.uid();
    IF v_reviewer_id IS NULL OR NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak. Hanya Admin atau Finance yang dapat meninjau banding absen.';
    END IF;

    IF COALESCE(p_keputusan, '') NOT IN ('disetujui', 'ditolak') THEN
        RAISE EXCEPTION 'Keputusan review tidak valid.';
    END IF;

    SELECT * INTO v_banding
    FROM public.banding_absen
    WHERE id = p_banding_id
    FOR UPDATE;

    IF v_banding.id IS NULL THEN
        RAISE EXCEPTION 'Pengajuan banding tidak ditemukan.';
    END IF;

    IF v_banding.status <> 'pending' THEN
        RAISE EXCEPTION 'Pengajuan banding ini sudah diproses sebelumnya (status: %).', v_banding.status;
    END IF;

    v_catatan := NULLIF(BTRIM(COALESCE(p_catatan_admin, '')), '');

    IF p_keputusan = 'ditolak' THEN
        UPDATE public.banding_absen
        SET status = 'ditolak',
            catatan_admin = v_catatan,
            reviewed_by = v_reviewer_id,
            reviewed_at = v_now,
            updated_at = v_now
        WHERE id = p_banding_id
        RETURNING * INTO v_banding;

        RETURN v_banding;
    END IF;

    -- Keputusan = disetujui
    v_periode := to_char(v_banding.tanggal, 'YYYY-MM');
    SELECT status_pembayaran INTO v_slip_status
    FROM public.slip_gaji
    WHERE user_id = v_banding.user_id
      AND periode_bulan = v_periode
    LIMIT 1;

    IF v_slip_status = 'dibayar' THEN
        RAISE EXCEPTION 'Periode gaji % sudah dibayar dan terkunci. Banding tidak dapat disetujui.', v_periode;
    END IF;

    SELECT * INTO v_karyawan
    FROM public.karyawan
    WHERE user_id = v_banding.user_id;

    v_tanggal_str := to_char(v_banding.tanggal, 'YYYY-MM-DD');
    v_standard_masuk := (v_tanggal_str || ' ' || COALESCE(to_char(v_karyawan.jam_masuk, 'HH24:MI:SS'), '08:00:00'))::timestamp AT TIME ZONE 'Asia/Jakarta';

    IF p_lokasi_id IS NOT NULL THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.lokasi_kerja
            WHERE id = p_lokasi_id AND is_active = true
        ) THEN
            RAISE EXCEPTION 'Lokasi kerja yang dipilih tidak ditemukan atau tidak aktif.';
        END IF;
        v_final_lokasi_id := p_lokasi_id;
    ELSE
        v_final_lokasi_id := v_banding.lokasi_id_diajukan;
    END IF;

    IF p_jam_masuk IS NOT NULL THEN
        v_final_masuk := (v_tanggal_str || ' ' || to_char(p_jam_masuk, 'HH24:MI:SS'))::timestamp AT TIME ZONE 'Asia/Jakarta';
    ELSE
        v_final_masuk := v_banding.waktu_masuk_diajukan;
    END IF;

    IF p_jam_pulang IS NOT NULL THEN
        v_final_pulang := (v_tanggal_str || ' ' || to_char(p_jam_pulang, 'HH24:MI:SS'))::timestamp AT TIME ZONE 'Asia/Jakarta';
    ELSE
        v_final_pulang := v_banding.waktu_pulang_diajukan;
    END IF;

    IF v_banding.tanggal = v_today THEN
        IF v_final_masuk IS NOT NULL AND v_final_masuk > v_now THEN
            RAISE EXCEPTION 'Jam masuk final tidak boleh melebihi waktu saat ini.';
        END IF;
        IF v_final_pulang IS NOT NULL AND v_final_pulang > v_now THEN
            RAISE EXCEPTION 'Jam pulang final tidak boleh melebihi waktu saat ini.';
        END IF;
    END IF;

    -- Lock kehadiran pada tanggal terkait jika ada
    SELECT * INTO v_kehadiran
    FROM public.kehadiran
    WHERE user_id = v_banding.user_id
      AND tanggal = v_banding.tanggal
    FOR UPDATE;

    IF v_banding.jenis_banding = 'lupa_pulang' THEN
        IF v_kehadiran.id IS NULL OR v_kehadiran.waktu_masuk IS NULL THEN
            RAISE EXCEPTION 'Data absen masuk karyawan tidak ditemukan untuk tanggal tersebut.';
        END IF;
        IF v_final_pulang IS NULL THEN
            RAISE EXCEPTION 'Jam pulang final wajib diisi.';
        END IF;
        IF v_final_pulang <= v_kehadiran.waktu_masuk THEN
            RAISE EXCEPTION 'Jam pulang final harus lebih akhir dari jam masuk tercatat.';
        END IF;

        v_final_masuk := NULL;
        v_menit_kerja := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_final_pulang - v_kehadiran.waktu_masuk)) / 60.0)::INTEGER);
        IF v_kehadiran.waktu_masuk > v_standard_masuk THEN
            v_menit_telat := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_kehadiran.waktu_masuk - v_standard_masuk)) / 60.0)::INTEGER);
        ELSE
            v_menit_telat := 0;
        END IF;

        UPDATE public.kehadiran
        SET status_hadir = 'hadir',
            waktu_pulang = v_final_pulang,
            waktu_pulang_aktual = v_final_pulang,
            menit_kerja = v_menit_kerja,
            menit_telat = v_menit_telat,
            menit_lembur_aktual = 0,
            menit_lembur_disetujui = 0,
            status_lembur = 'tidak_ada',
            status_pulang_awal = 'tidak_ada',
            menit_pulang_awal = 0,
            lokasi_pulang_id = COALESCE(v_final_lokasi_id, lokasi_pulang_id, lokasi_masuk_id),
            catatan_admin = COALESCE(v_catatan, catatan_admin)
        WHERE id = v_kehadiran.id
        RETURNING * INTO v_kehadiran;

    ELSIF v_banding.jenis_banding = 'koreksi_masuk' THEN
        IF v_kehadiran.id IS NULL THEN
            RAISE EXCEPTION 'Data kehadiran tidak ditemukan untuk koreksi jam masuk.';
        END IF;
        IF v_final_masuk IS NULL THEN
            RAISE EXCEPTION 'Jam masuk final wajib diisi.';
        END IF;
        IF v_kehadiran.waktu_pulang IS NOT NULL AND v_final_masuk >= v_kehadiran.waktu_pulang THEN
            RAISE EXCEPTION 'Jam masuk final harus lebih awal dari jam pulang tercatat.';
        END IF;

        v_final_pulang := NULL;
        IF v_final_masuk > v_standard_masuk THEN
            v_menit_telat := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_final_masuk - v_standard_masuk)) / 60.0)::INTEGER);
        ELSE
            v_menit_telat := 0;
        END IF;

        IF v_kehadiran.waktu_pulang IS NOT NULL THEN
            v_menit_kerja := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_kehadiran.waktu_pulang - v_final_masuk)) / 60.0)::INTEGER);
        ELSE
            v_menit_kerja := COALESCE(v_kehadiran.menit_kerja, 0);
        END IF;

        UPDATE public.kehadiran
        SET status_hadir = 'hadir',
            waktu_masuk = v_final_masuk,
            menit_telat = v_menit_telat,
            menit_kerja = v_menit_kerja,
            lokasi_masuk_id = COALESCE(v_final_lokasi_id, lokasi_masuk_id),
            catatan_admin = COALESCE(v_catatan, catatan_admin)
        WHERE id = v_kehadiran.id
        RETURNING * INTO v_kehadiran;

    ELSIF v_banding.jenis_banding = 'lupa_absen' THEN
        IF v_final_masuk IS NULL THEN
            RAISE EXCEPTION 'Jam masuk final wajib diisi.';
        END IF;
        IF v_banding.tanggal < v_today AND v_final_pulang IS NULL THEN
            RAISE EXCEPTION 'Jam pulang final wajib diisi untuk tanggal sebelum hari ini.';
        END IF;
        IF v_final_pulang IS NOT NULL AND v_final_pulang <= v_final_masuk THEN
            RAISE EXCEPTION 'Jam pulang final harus lebih akhir dari jam masuk final.';
        END IF;
        IF v_final_lokasi_id IS NULL THEN
            v_final_lokasi_id := v_kehadiran.lokasi_masuk_id;
        END IF;
        IF v_final_lokasi_id IS NULL THEN
            RAISE EXCEPTION 'Lokasi kerja final wajib dipilih.';
        END IF;

        IF v_final_masuk > v_standard_masuk THEN
            v_menit_telat := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_final_masuk - v_standard_masuk)) / 60.0)::INTEGER);
        ELSE
            v_menit_telat := 0;
        END IF;

        IF v_final_pulang IS NOT NULL THEN
            v_menit_kerja := GREATEST(0, ROUND(EXTRACT(EPOCH FROM (v_final_pulang - v_final_masuk)) / 60.0)::INTEGER);
        ELSE
            v_menit_kerja := 0;
        END IF;

        INSERT INTO public.kehadiran (
            user_id,
            tanggal,
            waktu_masuk,
            waktu_pulang,
            waktu_pulang_aktual,
            status_hadir,
            menit_kerja,
            menit_telat,
            menit_lembur_aktual,
            menit_lembur_disetujui,
            status_lembur,
            status_pulang_awal,
            menit_pulang_awal,
            lokasi_masuk_id,
            lokasi_pulang_id,
            catatan_admin
        ) VALUES (
            v_banding.user_id,
            v_banding.tanggal,
            v_final_masuk,
            v_final_pulang,
            v_final_pulang,
            'hadir',
            v_menit_kerja,
            v_menit_telat,
            0,
            0,
            'tidak_ada',
            'tidak_ada',
            0,
            v_final_lokasi_id,
            CASE WHEN v_final_pulang IS NOT NULL THEN v_final_lokasi_id ELSE NULL END,
            v_catatan
        )
        ON CONFLICT (user_id, tanggal) DO UPDATE SET
            waktu_masuk = EXCLUDED.waktu_masuk,
            waktu_pulang = COALESCE(EXCLUDED.waktu_pulang, public.kehadiran.waktu_pulang),
            waktu_pulang_aktual = COALESCE(EXCLUDED.waktu_pulang_aktual, public.kehadiran.waktu_pulang_aktual),
            status_hadir = 'hadir',
            menit_kerja = CASE
                WHEN COALESCE(EXCLUDED.waktu_pulang, public.kehadiran.waktu_pulang) IS NOT NULL
                    THEN GREATEST(0, ROUND(EXTRACT(EPOCH FROM (COALESCE(EXCLUDED.waktu_pulang, public.kehadiran.waktu_pulang) - EXCLUDED.waktu_masuk)) / 60.0)::INTEGER)
                ELSE 0
            END,
            menit_telat = EXCLUDED.menit_telat,
            menit_lembur_aktual = 0,
            menit_lembur_disetujui = 0,
            status_lembur = 'tidak_ada',
            status_pulang_awal = 'tidak_ada',
            menit_pulang_awal = 0,
            lokasi_masuk_id = EXCLUDED.lokasi_masuk_id,
            lokasi_pulang_id = COALESCE(EXCLUDED.lokasi_pulang_id, public.kehadiran.lokasi_pulang_id),
            catatan_admin = COALESCE(EXCLUDED.catatan_admin, public.kehadiran.catatan_admin)
        RETURNING * INTO v_kehadiran;
    END IF;

    UPDATE public.banding_absen
    SET kehadiran_id = v_kehadiran.id,
        status = 'disetujui',
        waktu_masuk_disetujui = v_final_masuk,
        waktu_pulang_disetujui = v_final_pulang,
        lokasi_id_disetujui = v_final_lokasi_id,
        catatan_admin = v_catatan,
        reviewed_by = v_reviewer_id,
        reviewed_at = v_now,
        updated_at = v_now
    WHERE id = p_banding_id
    RETURNING * INTO v_banding;

    RETURN v_banding;
END;
$$;

REVOKE ALL ON FUNCTION public.review_banding_absen(UUID, VARCHAR, TIME, TIME, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_banding_absen(UUID, VARCHAR, TIME, TIME, UUID, TEXT) TO authenticated, service_role;

-- 8. Trigger pg_net Notifikasi Web Push Banding Absen
CREATE OR REPLACE FUNCTION public.notify_on_banding_absen()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'extensions', 'pg_temp'
AS $$
DECLARE
    v_app_url TEXT;
    v_secret TEXT;
    v_event TEXT;
BEGIN
    IF TG_OP = 'INSERT' AND NEW.status = 'pending' THEN
        v_event := 'submitted';
    ELSIF TG_OP = 'UPDATE' AND OLD.status = 'pending' AND NEW.status IN ('disetujui', 'ditolak') THEN
        v_event := 'reviewed';
    ELSE
        RETURN NEW;
    END IF;

    v_app_url := public.get_system_config('app_url', 'https://bms.bagusin.sbs');
    v_secret := public.get_system_config('webhook_secret', '');

    BEGIN
        PERFORM net.http_post(
            url := rtrim(v_app_url, '/') || '/api/push/notify-banding-absen',
            headers := jsonb_build_object(
                'Content-Type', 'application/json',
                'x-webhook-secret', v_secret
            ),
            body := jsonb_build_object(
                'event', v_event,
                'banding_id', NEW.id,
                'user_id', NEW.user_id,
                'tanggal', to_char(NEW.tanggal, 'YYYY-MM-DD'),
                'jenis_banding', NEW.jenis_banding,
                'status', NEW.status,
                'catatan_admin', COALESCE(NEW.catatan_admin, '')
            )
        );
    EXCEPTION WHEN OTHERS THEN
        NULL;
    END;

    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.notify_on_banding_absen() FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_trigger
        WHERE tgname = 'trg_notify_on_banding_absen'
          AND tgrelid = 'public.banding_absen'::regclass
    ) THEN
        CREATE TRIGGER trg_notify_on_banding_absen
        AFTER INSERT OR UPDATE OF status ON public.banding_absen
        FOR EACH ROW
        EXECUTE FUNCTION public.notify_on_banding_absen();
    END IF;
END $$;
