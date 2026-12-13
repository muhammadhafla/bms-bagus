-- =============================================================================
-- Migration: Supplier Return Rejection (Full & Partial Rejection: Restock / Write-off)
-- =============================================================================

-- 1. Kolom baru pada public.pembelian_return & perbarui CHECK constraint status_kompensasi
ALTER TABLE public.pembelian_return
    ADD COLUMN IF NOT EXISTS rejection_note text NULL,
    ADD COLUMN IF NOT EXISTS rejected_at timestamptz NULL,
    ADD COLUMN IF NOT EXISTS rejected_by uuid NULL;

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pembelian_return_status_kompensasi_chk'
    ) THEN
        ALTER TABLE public.pembelian_return
            DROP CONSTRAINT pembelian_return_status_kompensasi_chk;
    END IF;

    ALTER TABLE public.pembelian_return
        ADD CONSTRAINT pembelian_return_status_kompensasi_chk
        CHECK (status_kompensasi IN (
            'BELUM_DIPAKAI',
            'SEBAGIAN',
            'MENUNGGU_REFUND',
            'MENUNGGU_PENGGANTI',
            'SELESAI',
            'DITOLAK'
        ));
END $$;

-- 2. Kolom baru & CHECK constraint pada public.pembelian_return_items
ALTER TABLE public.pembelian_return_items
    ADD COLUMN IF NOT EXISTS qty_ditolak_restock integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS qty_ditolak_writeoff integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS rejection_reason text NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pembelian_return_items_qty_ditolak_chk'
    ) THEN
        ALTER TABLE public.pembelian_return_items
            ADD CONSTRAINT pembelian_return_items_qty_ditolak_chk
            CHECK (
                qty_ditolak_restock >= 0
                AND qty_ditolak_writeoff >= 0
                AND (qty_ditolak_restock + qty_ditolak_writeoff) <= qty
            );
    END IF;
END $$;

-- 3. RPC baru reject_pembelian_return_items (full & partial rejection: restock / writeoff)
CREATE OR REPLACE FUNCTION public.reject_pembelian_return_items(
    p_return_id uuid,
    p_items jsonb,
    p_disposition text,
    p_reason text,
    p_writeoff_tipe public.tipe_pengeluaran_gudang DEFAULT 'RUSAK',
    p_tanggal date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid uuid;
    v_actor uuid;
    v_roles text[];
    v_user_gudang uuid;
    v_is_admin_or_finance boolean := false;

    v_ret RECORD;
    v_pri RECORD;
    v_now timestamptz := now();
    v_target_tanggal date := COALESCE(p_tanggal, CURRENT_DATE);
    v_reason text;
    v_gudang_id uuid;

    v_item jsonb;
    v_return_item_id uuid;
    v_reject_qty int;
    v_active_qty int;
    v_unit_price numeric;
    v_new_restock int;
    v_new_writeoff int;

    v_total_rejected_qty int := 0;
    v_total_rejected_nominal numeric := 0;
    v_sisa_saldo numeric := 0;
    v_remaining_active_qty int := 0;
    v_recalc_nominal numeric := 0;
    v_new_status text;

    v_pengeluaran_id uuid := NULL;
    v_nomor_dokumen text := NULL;
    v_note_entry text;
BEGIN
    -- 1. RBAC
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'finance', 'kepala_cabang', 'kepala_gudang']::text[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan mencatat penolakan retur supplier.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::text[]);
        IF p_disposition = 'writeoff' AND NOT v_is_admin_or_finance THEN
            RAISE EXCEPTION 'Forbidden: Hanya Admin atau Finance yang diizinkan mencatat penghapusan stok rusak/susut (write-off).';
        END IF;

        IF NOT v_is_admin_or_finance AND v_user_gudang IS NULL THEN
            RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
        END IF;

        v_actor := v_uid;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_is_admin_or_finance := true;
    END IF;

    -- 2. Validasi input
    IF p_disposition NOT IN ('restock', 'writeoff') THEN
        RAISE EXCEPTION 'Disposisi penolakan harus restock atau writeoff.';
    END IF;

    v_reason := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'Alasan penolakan supplier wajib diisi.';
    END IF;

    IF p_disposition = 'writeoff' AND (p_writeoff_tipe IS NULL OR p_writeoff_tipe::text NOT IN ('RUSAK', 'KADALUARSA')) THEN
        RAISE EXCEPTION 'Tipe write-off harus RUSAK atau KADALUARSA.';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Daftar item yang ditolak harus berupa array non-kosong.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (
            SELECT (elem->>'return_item_id')::uuid AS return_item_id
            FROM jsonb_array_elements(p_items) elem
        ) s
        GROUP BY s.return_item_id
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplikasi return_item_id ditemukan dalam input penolakan.';
    END IF;

    -- 3. Lock header pembelian_return
    SELECT * INTO v_ret
    FROM public.pembelian_return
    WHERE id = p_return_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaksi retur tidak ditemukan.';
    END IF;

    IF NOT v_is_admin_or_finance AND v_ret.gudang_id IS DISTINCT FROM v_user_gudang THEN
        RAISE EXCEPTION 'Forbidden: Tidak dapat memproses penolakan retur milik cabang lain.';
    END IF;

    IF v_ret.status_kompensasi IN ('SELESAI', 'DITOLAK') THEN
        RAISE EXCEPTION 'Retur ini sudah berstatus % dan tidak dapat ditolak lagi.', v_ret.status_kompensasi;
    END IF;

    IF v_actor IS NULL THEN
        v_actor := v_ret.created_by;
    END IF;

    v_gudang_id := v_ret.gudang_id;
    IF v_gudang_id IS NULL THEN
        SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang ORDER BY created_at ASC LIMIT 1;
        END IF;
    END IF;

    -- 4. Lock & validasi seluruh item input
    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) AS t(value)
    LOOP
        v_return_item_id := (v_item->>'return_item_id')::uuid;
        v_reject_qty := (v_item->>'reject_qty')::int;

        IF v_reject_qty IS NULL OR v_reject_qty <= 0 THEN
            RAISE EXCEPTION 'Qty penolakan harus > 0.';
        END IF;

        SELECT * INTO v_pri
        FROM public.pembelian_return_items
        WHERE id = v_return_item_id
          AND pembelian_return_id = p_return_id
        FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Item retur % tidak ditemukan pada dokumen ini.', v_return_item_id;
        END IF;

        IF v_pri.voided_at IS NOT NULL THEN
            RAISE EXCEPTION 'Item % sudah di-void dan tidak dapat ditolak.', v_pri.nama_barang;
        END IF;

        v_active_qty := v_pri.qty - COALESCE(v_pri.qty_ditolak_restock, 0) - COALESCE(v_pri.qty_ditolak_writeoff, 0);
        IF v_reject_qty > v_active_qty THEN
            RAISE EXCEPTION 'Qty penolakan untuk % (%) melebihi sisa aktif (%).',
                v_pri.nama_barang, v_reject_qty, v_active_qty;
        END IF;

        v_unit_price := GREATEST(0, COALESCE(v_pri.harga_beli, 0) - COALESCE(v_pri.diskon, 0));
        v_total_rejected_qty := v_total_rejected_qty + v_reject_qty;
        v_total_rejected_nominal := v_total_rejected_nominal + (v_unit_price * v_reject_qty);
    END LOOP;

    -- 5. Safety check terhadap saldo potong_nota terpakai
    v_sisa_saldo := GREATEST(0, COALESCE(v_ret.nominal_kompensasi, 0) - COALESCE(v_ret.nominal_terpakai, 0));
    IF GREATEST(0, COALESCE(v_ret.nominal_kompensasi, 0) - v_total_rejected_nominal) < COALESCE(v_ret.nominal_terpakai, 0) THEN
        RAISE EXCEPTION 'Nilai barang yang ditolak (Rp %) melebihi sisa saldo retur yang belum dipakai (Rp %). Revisi nota pembelian terkait terlebih dahulu.',
            TRIM(TO_CHAR(v_total_rejected_nominal, 'FM999,999,999,990')),
            TRIM(TO_CHAR(v_sisa_saldo, 'FM999,999,999,990'));
    END IF;

    -- 6. Eksekusi disposisi
    IF p_disposition = 'writeoff' THEN
        v_nomor_dokumen := public.generate_nomor_pengeluaran_gudang();
        INSERT INTO public.pengeluaran_gudang (
            nomor_dokumen, gudang_id, tipe, status, tanggal, catatan,
            created_by, approved_by, approved_at
        ) VALUES (
            v_nomor_dokumen,
            v_gudang_id,
            p_writeoff_tipe,
            'APPROVED',
            v_target_tanggal,
            'Retur Ditolak Supplier (' || COALESCE(v_ret.supplier_nama, 'Supplier') || ' - RET-' || UPPER(LEFT(p_return_id::text, 8)) || '): ' || v_reason,
            v_actor,
            v_actor,
            v_now
        )
        RETURNING id INTO v_pengeluaran_id;
    END IF;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) AS t(value)
    LOOP
        v_return_item_id := (v_item->>'return_item_id')::uuid;
        v_reject_qty := (v_item->>'reject_qty')::int;

        SELECT * INTO v_pri
        FROM public.pembelian_return_items
        WHERE id = v_return_item_id
        FOR UPDATE;

        v_unit_price := GREATEST(0, COALESCE(v_pri.harga_beli, 0) - COALESCE(v_pri.diskon, 0));
        v_new_restock := COALESCE(v_pri.qty_ditolak_restock, 0) + CASE WHEN p_disposition = 'restock' THEN v_reject_qty ELSE 0 END;
        v_new_writeoff := COALESCE(v_pri.qty_ditolak_writeoff, 0) + CASE WHEN p_disposition = 'writeoff' THEN v_reject_qty ELSE 0 END;

        UPDATE public.pembelian_return_items
        SET qty_ditolak_restock = v_new_restock,
            qty_ditolak_writeoff = v_new_writeoff,
            harga_final = v_unit_price * GREATEST(0, v_pri.qty - v_new_restock - v_new_writeoff),
            rejection_reason = CASE
                WHEN COALESCE(rejection_reason, '') = '' THEN v_reason
                ELSE rejection_reason || '; ' || v_reason
            END
        WHERE id = v_return_item_id;

        IF p_disposition = 'restock' THEN
            INSERT INTO public.inventory_stocks (inventory_id, gudang_id, stok, updated_at)
            VALUES (v_pri.inventory_id, v_gudang_id, v_reject_qty, v_now)
            ON CONFLICT (inventory_id, gudang_id)
            DO UPDATE SET
                stok = public.inventory_stocks.stok + EXCLUDED.stok,
                updated_at = v_now;

            INSERT INTO public.stock_movements (
                inventory_id, tipe, qty, referensi, gudang_id, created_at
            ) VALUES (
                v_pri.inventory_id,
                'IN',
                v_reject_qty,
                'Retur Ditolak Supplier: ' || p_return_id::text,
                v_gudang_id,
                v_now
            );
        ELSE
            INSERT INTO public.pengeluaran_gudang_items (
                pengeluaran_id, inventory_id, qty, harga_pokok, alasan
            ) VALUES (
                v_pengeluaran_id,
                v_pri.inventory_id,
                v_reject_qty,
                v_unit_price,
                v_reason
            );
        END IF;
    END LOOP;

    IF p_disposition = 'writeoff' AND v_total_rejected_nominal > 0 THEN
        INSERT INTO public.buku_besar (
            tanggal, tipe_transaksi, sumber, referensi_id, keterangan, nominal, created_by, gudang_id
        ) VALUES (
            v_target_tanggal,
            'PENGELUARAN',
            'BEBAN_SUSUT_GUDANG',
            v_pengeluaran_id,
            'Susut/Rusak Retur Ditolak Supplier (' || COALESCE(v_ret.supplier_nama, 'Supplier') || ' - RET-' || UPPER(LEFT(p_return_id::text, 8)) || ', Doc: ' || v_nomor_dokumen || '): ' || v_reason,
            v_total_rejected_nominal,
            v_actor,
            v_gudang_id
        );
    END IF;

    -- 7. Rekalkulasi total aktif & transisi status header
    SELECT
        COALESCE(SUM(GREATEST(0, qty - COALESCE(qty_ditolak_restock, 0) - COALESCE(qty_ditolak_writeoff, 0))), 0)::int,
        COALESCE(SUM(harga_final), 0)
    INTO v_remaining_active_qty, v_recalc_nominal
    FROM public.pembelian_return_items
    WHERE pembelian_return_id = p_return_id
      AND voided_at IS NULL;

    IF v_recalc_nominal < COALESCE(v_ret.nominal_terpakai, 0) THEN
        RAISE EXCEPTION 'Nominal kompensasi tersisa (Rp %) lebih kecil dari nominal terpakai (Rp %).',
            v_recalc_nominal, v_ret.nominal_terpakai;
    END IF;

    IF v_remaining_active_qty <= 0 THEN
        v_new_status := 'DITOLAK';
    ELSIF v_ret.metode_kompensasi = 'potong_nota'
      AND COALESCE(v_ret.nominal_terpakai, 0) > 0
      AND v_recalc_nominal = COALESCE(v_ret.nominal_terpakai, 0) THEN
        v_new_status := 'SELESAI';
    ELSE
        v_new_status := v_ret.status_kompensasi;
    END IF;

    v_note_entry := CASE
        WHEN p_disposition = 'restock' THEN
            '[Kembali ke Stok • ' || v_total_rejected_qty || ' pcs] ' || v_reason
        ELSE
            '[Rusak/Susut (' || p_writeoff_tipe::text || ', ' || v_nomor_dokumen || ') • ' || v_total_rejected_qty || ' pcs] ' || v_reason
    END;

    UPDATE public.pembelian_return
    SET nominal_kompensasi = v_recalc_nominal,
        status_kompensasi = v_new_status,
        rejection_note = CASE
            WHEN COALESCE(rejection_note, '') = '' THEN v_note_entry
            ELSE rejection_note || E'\n' || v_note_entry
        END,
        rejected_at = v_now,
        rejected_by = v_actor,
        settled_at = CASE
            WHEN v_new_status = 'SELESAI' THEN v_now
            WHEN v_new_status = 'DITOLAK' THEN NULL
            ELSE settled_at
        END,
        settled_by = CASE
            WHEN v_new_status = 'SELESAI' THEN v_actor
            WHEN v_new_status = 'DITOLAK' THEN NULL
            ELSE settled_by
        END,
        settled_tanggal = CASE
            WHEN v_new_status = 'SELESAI' THEN v_target_tanggal
            WHEN v_new_status = 'DITOLAK' THEN NULL
            ELSE settled_tanggal
        END
    WHERE id = p_return_id;

    RETURN jsonb_build_object(
        'success', true,
        'return_id', p_return_id,
        'status_kompensasi', v_new_status,
        'nominal_kompensasi', v_recalc_nominal,
        'rejected_qty', v_total_rejected_qty,
        'rejected_nominal', v_total_rejected_nominal,
        'disposition', p_disposition,
        'pengeluaran_gudang_id', v_pengeluaran_id,
        'nomor_dokumen', v_nomor_dokumen
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.reject_pembelian_return_items(uuid, jsonb, text, text, public.tipe_pengeluaran_gudang, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reject_pembelian_return_items(uuid, jsonb, text, text, public.tipe_pengeluaran_gudang, date) TO authenticated, service_role;

-- 4. Sinkronkan 6 RPC yang sudah ada

CREATE OR REPLACE FUNCTION public.get_available_return_items(p_supplier_id uuid)
RETURNS TABLE (
    pembelian_item_id uuid,
    pembelian_id uuid,
    inventory_id uuid,
    nama_barang text,
    barcode text,
    harga_beli numeric,
    diskon numeric,
    qty_original integer,
    qty_returned integer,
    qty_remaining integer,
    tanggal_pembelian date,
    nomor_nota text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid uuid;
    v_roles text[];
    v_user_gudang uuid;
    v_is_admin_or_finance boolean := false;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'finance']::text[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan mengakses data retur supplier.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::text[]);
        IF NOT v_is_admin_or_finance AND v_user_gudang IS NULL THEN
            RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
        END IF;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_is_admin_or_finance := true;
    END IF;

    RETURN QUERY
    SELECT
        pi.id AS pembelian_item_id,
        pi.pembelian_id,
        pi.inventory_id,
        pi.nama_barang,
        i.kode_barcode::text AS barcode,
        pi.harga_beli,
        COALESCE(pi.diskon, 0) AS diskon,
        pi.qty AS qty_original,
        COALESCE(SUM(pri.qty - COALESCE(pri.qty_ditolak_restock, 0))::integer, 0) AS qty_returned,
        (pi.qty - COALESCE(SUM(pri.qty - COALESCE(pri.qty_ditolak_restock, 0))::integer, 0)) AS qty_remaining,
        p.tanggal AS tanggal_pembelian,
        p.nomor_nota
    FROM public.pembelian_items pi
    JOIN public.pembelian p ON p.id = pi.pembelian_id
    JOIN public.inventory i ON i.id = pi.inventory_id
    LEFT JOIN public.pembelian_return_items pri
      ON pri.pembelian_item_id = pi.id
     AND pri.voided_at IS NULL
    WHERE p.supplier_id = p_supplier_id
      AND (v_is_admin_or_finance OR p.gudang_id IS NULL OR p.gudang_id = v_user_gudang)
    GROUP BY
        pi.id, pi.pembelian_id, pi.inventory_id, pi.nama_barang,
        i.kode_barcode, pi.harga_beli, pi.diskon, pi.qty, p.tanggal, p.nomor_nota
    HAVING (pi.qty - COALESCE(SUM(pri.qty - COALESCE(pri.qty_ditolak_restock, 0))::integer, 0)) > 0
    ORDER BY p.tanggal DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.find_suppliers_for_return_by_barcode(p_barcode text)
RETURNS TABLE (
    supplier_id uuid,
    supplier_nama text,
    total_qty_remaining integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid uuid;
    v_roles text[];
    v_user_gudang uuid;
    v_is_admin_or_finance boolean := false;
    v_escaped text;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'finance']::text[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan mengakses data retur supplier.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::text[]);
        IF NOT v_is_admin_or_finance AND v_user_gudang IS NULL THEN
            RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
        END IF;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_is_admin_or_finance := true;
    END IF;

    v_escaped := replace(replace(replace(COALESCE(p_barcode, ''), '\', '\\'), '%', '\%'), '_', '\_');

    RETURN QUERY
    SELECT
        s.id AS supplier_id,
        s.nama::text AS supplier_nama,
        CAST(SUM(pi.qty - COALESCE(pri_qty.returned, 0)) AS integer) AS total_qty_remaining
    FROM public.inventory i
    JOIN public.pembelian_items pi ON pi.inventory_id = i.id
    JOIN public.pembelian p ON p.id = pi.pembelian_id
    JOIN public.supplier s ON s.id = p.supplier_id
    LEFT JOIN (
        SELECT pembelian_item_id, SUM(qty - COALESCE(qty_ditolak_restock, 0)) AS returned
        FROM public.pembelian_return_items
        WHERE voided_at IS NULL
        GROUP BY pembelian_item_id
    ) pri_qty ON pri_qty.pembelian_item_id = pi.id
    WHERE (i.kode_barcode = p_barcode OR i.nama_barang ILIKE '%' || v_escaped || '%' ESCAPE '\')
      AND (v_is_admin_or_finance OR p.gudang_id IS NULL OR p.gudang_id = v_user_gudang)
    GROUP BY s.id, s.nama
    HAVING SUM(pi.qty - COALESCE(pri_qty.returned, 0)) > 0;
END;
$function$;

CREATE OR REPLACE FUNCTION public.proses_return_batch_v2(
    p_supplier_id uuid,
    p_supplier_nama text,
    p_items jsonb,
    p_tanggal date DEFAULT CURRENT_DATE,
    p_note text DEFAULT NULL::text,
    p_idempotency_key uuid DEFAULT NULL::uuid,
    p_created_by uuid DEFAULT auth.uid(),
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_metode_kompensasi text DEFAULT 'potong_nota',
    p_refund_received boolean DEFAULT false
)
RETURNS TABLE(return_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid uuid;
    v_actor uuid;
    v_roles text[];
    v_user_gudang uuid;
    v_is_admin_or_finance boolean := false;

    v_return_id uuid;
    v_now timestamptz := now();
    v_item jsonb;
    v_pembelian_item_id uuid;
    v_inventory_id uuid;
    v_qty int;
    v_harga_beli numeric;
    v_diskon numeric;
    v_harga_final numeric;
    v_nama_barang text;
    v_sisa_return_qty int;
    v_current_stock int;
    v_gudang_id uuid;
    v_pembelian_gudang uuid;

    v_metode text;
    v_status text;
    v_total_retur numeric := 0;
    v_ket text;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'finance']::text[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan memproses retur supplier.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::text[]);
        IF NOT v_is_admin_or_finance THEN
            IF v_user_gudang IS NULL THEN
                RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
            END IF;
            IF p_gudang_id IS NOT NULL AND p_gudang_id <> v_user_gudang THEN
                RAISE EXCEPTION 'Forbidden: Tidak dapat memproses retur supplier untuk cabang lain.';
            END IF;
            v_gudang_id := v_user_gudang;
        ELSE
            v_gudang_id := p_gudang_id;
        END IF;
        v_actor := v_uid;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_is_admin_or_finance := true;
        v_actor := p_created_by;
        v_gudang_id := p_gudang_id;
    END IF;

    v_metode := CASE
        WHEN p_metode_kompensasi IN ('potong_hutang', 'potong_nota') OR p_metode_kompensasi IS NULL THEN 'potong_nota'
        ELSE p_metode_kompensasi
    END;
    IF v_metode NOT IN ('potong_nota', 'refund_kas', 'tukar_barang') THEN
        RAISE EXCEPTION 'Metode kompensasi tidak valid: %', v_metode;
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'p_items harus berupa JSON array non-kosong';
    END IF;

    IF v_gudang_id IS NULL THEN
        SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang ORDER BY created_at ASC LIMIT 1;
        END IF;
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT pr.id INTO v_return_id
        FROM public.pembelian_return pr
        WHERE pr.idempotency_key = p_idempotency_key
        LIMIT 1;

        IF v_return_id IS NOT NULL THEN
            RETURN QUERY SELECT v_return_id;
            RETURN;
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM (
            SELECT (elem->>'pembelian_item_id')::uuid AS pembelian_item_id
            FROM jsonb_array_elements(p_items) elem
        ) s
        GROUP BY s.pembelian_item_id
        HAVING COUNT(*) > 1
    ) THEN
        RAISE EXCEPTION 'Duplikasi pembelian_item_id ditemukan dalam input';
    END IF;

    IF (SELECT COUNT(DISTINCT (elem->>'pembelian_item_id')::uuid) FROM jsonb_array_elements(p_items) elem)
       <>
       (
         SELECT COUNT(DISTINCT pi.id)
         FROM public.pembelian_items pi
         JOIN public.pembelian p ON p.id = pi.pembelian_id
         JOIN LATERAL (
             SELECT (elem->>'pembelian_item_id')::uuid AS pembelian_item_id
             FROM jsonb_array_elements(p_items) AS elem
         ) inp ON inp.pembelian_item_id = pi.id
         WHERE p.supplier_id = p_supplier_id
       )
    THEN
        RAISE EXCEPTION 'Ada pembelian_item_id yang tidak valid atau bukan milik supplier ini';
    END IF;

    v_status := CASE
        WHEN v_metode = 'potong_nota' THEN 'BELUM_DIPAKAI'
        WHEN v_metode = 'refund_kas' AND COALESCE(p_refund_received, false) THEN 'SELESAI'
        WHEN v_metode = 'refund_kas' THEN 'MENUNGGU_REFUND'
        ELSE 'MENUNGGU_PENGGANTI'
    END;

    INSERT INTO public.pembelian_return (
        pembelian_id, supplier_id, supplier_nama, tanggal, note,
        created_by, idempotency_key, gudang_id,
        metode_kompensasi, status_kompensasi, nominal_kompensasi, nominal_terpakai,
        settled_at, settled_by, settled_tanggal
    ) VALUES (
        NULL, p_supplier_id, p_supplier_nama, p_tanggal, p_note,
        v_actor, p_idempotency_key, v_gudang_id,
        v_metode, v_status, 0, 0,
        CASE WHEN v_status = 'SELESAI' THEN v_now ELSE NULL END,
        CASE WHEN v_status = 'SELESAI' THEN v_actor ELSE NULL END,
        CASE WHEN v_status = 'SELESAI' THEN p_tanggal ELSE NULL END
    )
    RETURNING id INTO v_return_id;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) AS t(value)
    LOOP
        v_pembelian_item_id := (v_item->>'pembelian_item_id')::uuid;
        v_qty := (v_item->>'qty')::int;

        IF v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'qty harus > 0 (pembelian_item_id=%)', v_pembelian_item_id;
        END IF;

        SELECT pi.inventory_id, pi.nama_barang, pi.harga_beli, COALESCE(pi.diskon, 0), p.gudang_id
        INTO v_inventory_id, v_nama_barang, v_harga_beli, v_diskon, v_pembelian_gudang
        FROM public.pembelian_items pi
        JOIN public.pembelian p ON p.id = pi.pembelian_id
        WHERE pi.id = v_pembelian_item_id
          AND p.supplier_id = p_supplier_id
        FOR UPDATE OF pi;

        IF v_inventory_id IS NULL THEN
            RAISE EXCEPTION 'pembelian_item_id % tidak ditemukan atau tidak milik supplier %',
                v_pembelian_item_id, p_supplier_id;
        END IF;

        IF NOT v_is_admin_or_finance AND v_pembelian_gudang IS NOT NULL AND v_pembelian_gudang <> v_gudang_id THEN
            RAISE EXCEPTION 'Forbidden: Item pembelian berasal dari cabang lain.';
        END IF;

        SELECT (pi.qty - COALESCE(SUM(pri.qty - COALESCE(pri.qty_ditolak_restock, 0)), 0))::int
        INTO v_sisa_return_qty
        FROM public.pembelian_items pi
        LEFT JOIN public.pembelian_return_items pri
          ON pri.pembelian_item_id = pi.id AND pri.voided_at IS NULL
        WHERE pi.id = v_pembelian_item_id
        GROUP BY pi.qty;

        IF v_qty > v_sisa_return_qty THEN
            RAISE EXCEPTION 'Qty retur melebihi sisa untuk item % (qty=%, sisa=%)',
                v_nama_barang, v_qty, v_sisa_return_qty;
        END IF;

        v_harga_final := (v_harga_beli - v_diskon) * v_qty;
        IF v_harga_final < 0 THEN
            RAISE EXCEPTION 'harga_final menjadi negatif untuk item %', v_nama_barang;
        END IF;

        SELECT stok INTO v_current_stock
        FROM public.inventory_stocks
        WHERE inventory_id = v_inventory_id AND gudang_id = v_gudang_id
        FOR UPDATE;

        IF COALESCE(v_current_stock, 0) < v_qty THEN
            RAISE EXCEPTION 'Stok fisik di gudang tidak cukup untuk item %: stok gudang=%, diminta retur=%',
                v_nama_barang, COALESCE(v_current_stock, 0), v_qty;
        END IF;

        UPDATE public.inventory_stocks
        SET stok = stok - v_qty,
            updated_at = v_now
        WHERE inventory_id = v_inventory_id AND gudang_id = v_gudang_id;

        INSERT INTO public.pembelian_return_items (
            pembelian_return_id, pembelian_item_id, inventory_id, nama_barang,
            qty, harga_beli, diskon, harga_final
        ) VALUES (
            v_return_id, v_pembelian_item_id, v_inventory_id, v_nama_barang,
            v_qty, v_harga_beli, v_diskon, v_harga_final
        );

        INSERT INTO public.stock_movements (
            inventory_id, tipe, qty, referensi, gudang_id, created_at
        ) VALUES (
            v_inventory_id, 'OUT', v_qty, 'Retur Pembelian: ' || v_return_id::text, v_gudang_id, v_now
        );

        v_total_retur := v_total_retur + v_harga_final;
    END LOOP;

    UPDATE public.pembelian_return
    SET nominal_kompensasi = v_total_retur,
        status_kompensasi = CASE
            WHEN v_total_retur = 0 THEN 'SELESAI'
            ELSE v_status
        END,
        settled_at = CASE WHEN v_total_retur = 0 OR v_status = 'SELESAI' THEN v_now ELSE NULL END,
        settled_by = CASE WHEN v_total_retur = 0 OR v_status = 'SELESAI' THEN v_actor ELSE NULL END,
        settled_tanggal = CASE WHEN v_total_retur = 0 OR v_status = 'SELESAI' THEN p_tanggal ELSE NULL END
    WHERE id = v_return_id;

    IF v_metode = 'refund_kas' AND COALESCE(p_refund_received, false) AND v_total_retur > 0 THEN
        v_ket := 'Refund Retur Pembelian: ' || COALESCE(p_supplier_nama, 'Supplier') ||
                 ' (RET-' || UPPER(LEFT(v_return_id::text, 8)) || ')';
        INSERT INTO public.buku_besar (
            tanggal, tipe_transaksi, sumber, referensi_id, keterangan, nominal, created_by, gudang_id
        ) VALUES (
            p_tanggal, 'PEMASUKAN', 'RETUR_PEMBELIAN', v_return_id, v_ket, v_total_retur, v_actor, v_gudang_id
        );
    END IF;

    RETURN QUERY SELECT v_return_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_available_return_credits(
    p_supplier_id uuid,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_exclude_pembelian_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE (
    return_id uuid,
    tanggal date,
    created_at timestamptz,
    gudang_id uuid,
    gudang_nama text,
    nominal_kompensasi numeric,
    nominal_terpakai numeric,
    sisa_nominal numeric,
    allocated_in_current numeric,
    note text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid uuid;
    v_roles text[];
    v_user_gudang uuid;
    v_is_admin_or_finance boolean := false;
BEGIN
    IF p_supplier_id IS NULL THEN
        RETURN;
    END IF;

    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'finance']::text[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan mengakses saldo retur supplier.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::text[]);
        IF NOT v_is_admin_or_finance AND v_user_gudang IS NULL THEN
            RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
        END IF;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_is_admin_or_finance := true;
    END IF;

    RETURN QUERY
    SELECT
        pr.id AS return_id,
        pr.tanggal,
        pr.created_at,
        pr.gudang_id,
        g.nama AS gudang_nama,
        pr.nominal_kompensasi,
        pr.nominal_terpakai,
        GREATEST(0, pr.nominal_kompensasi - (pr.nominal_terpakai - COALESCE(cur_alloc.nominal, 0))) AS sisa_nominal,
        COALESCE(cur_alloc.nominal, 0) AS allocated_in_current,
        pr.note
    FROM public.pembelian_return pr
    LEFT JOIN public.gudang g ON g.id = pr.gudang_id
    LEFT JOIN public.pembelian_return_allocations cur_alloc
      ON cur_alloc.pembelian_return_id = pr.id
     AND p_exclude_pembelian_id IS NOT NULL
     AND cur_alloc.pembelian_id = p_exclude_pembelian_id
    WHERE pr.supplier_id = p_supplier_id
      AND pr.metode_kompensasi = 'potong_nota'
      AND pr.status_kompensasi <> 'DITOLAK'
      AND (v_is_admin_or_finance OR pr.gudang_id = v_user_gudang)
      AND (
          GREATEST(0, pr.nominal_kompensasi - (pr.nominal_terpakai - COALESCE(cur_alloc.nominal, 0))) > 0
          OR COALESCE(cur_alloc.nominal, 0) > 0
      )
    ORDER BY pr.tanggal ASC, pr.created_at ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_pembelian_return(
    p_return_id uuid,
    p_action text,
    p_new_metode text DEFAULT NULL::text,
    p_tanggal date DEFAULT CURRENT_DATE
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid uuid;
    v_actor uuid;
    v_roles text[];
    v_user_gudang uuid;
    v_is_admin_or_finance boolean := false;

    v_ret RECORD;
    v_now timestamptz := now();
    v_target_tanggal date := COALESCE(p_tanggal, CURRENT_DATE);
    v_new_status text;
    v_gudang_id uuid;
    v_ket text;
    v_item RECORD;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'finance']::text[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan menyelesaikan retur supplier.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::text[]);
        IF NOT v_is_admin_or_finance AND v_user_gudang IS NULL THEN
            RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
        END IF;
        v_actor := v_uid;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_is_admin_or_finance := true;
    END IF;

    SELECT * INTO v_ret
    FROM public.pembelian_return
    WHERE id = p_return_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaksi retur tidak ditemukan.';
    END IF;

    IF v_actor IS NULL THEN
        v_actor := v_ret.created_by;
    END IF;

    v_gudang_id := v_ret.gudang_id;
    IF v_gudang_id IS NULL THEN
        SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang ORDER BY created_at ASC LIMIT 1;
        END IF;
    END IF;

    IF NOT v_is_admin_or_finance AND v_ret.gudang_id IS DISTINCT FROM v_user_gudang THEN
        RAISE EXCEPTION 'Forbidden: Tidak dapat memproses retur milik cabang lain.';
    END IF;

    IF p_action = 'change_metode' THEN
        IF p_new_metode NOT IN ('potong_nota', 'refund_kas', 'tukar_barang') THEN
            RAISE EXCEPTION 'Metode kompensasi baru tidak valid.';
        END IF;
        IF v_ret.status_kompensasi NOT IN ('BELUM_DIPAKAI', 'MENUNGGU_REFUND', 'MENUNGGU_PENGGANTI') THEN
            RAISE EXCEPTION 'Metode kompensasi tidak dapat diubah karena status sudah %.', v_ret.status_kompensasi;
        END IF;
        IF COALESCE(v_ret.nominal_terpakai, 0) > 0 OR EXISTS (
            SELECT 1 FROM public.pembelian_return_allocations WHERE pembelian_return_id = p_return_id
        ) THEN
            RAISE EXCEPTION 'Metode kompensasi tidak dapat diubah karena saldo retur sudah terpakai.';
        END IF;

        v_new_status := CASE
            WHEN p_new_metode = 'potong_nota' THEN 'BELUM_DIPAKAI'
            WHEN p_new_metode = 'refund_kas' THEN 'MENUNGGU_REFUND'
            ELSE 'MENUNGGU_PENGGANTI'
        END;

        UPDATE public.pembelian_return
        SET metode_kompensasi = p_new_metode,
            status_kompensasi = v_new_status
        WHERE id = p_return_id;

        RETURN jsonb_build_object(
            'success', true,
            'return_id', p_return_id,
            'metode_kompensasi', p_new_metode,
            'status_kompensasi', v_new_status
        );

    ELSIF p_action = 'confirm_refund' THEN
        IF v_ret.metode_kompensasi <> 'refund_kas' OR v_ret.status_kompensasi <> 'MENUNGGU_REFUND' THEN
            RAISE EXCEPTION 'Retur ini tidak dalam status Menunggu Refund.';
        END IF;
        IF EXISTS (
            SELECT 1 FROM public.buku_besar
            WHERE referensi_id = p_return_id AND sumber = 'RETUR_PEMBELIAN'
        ) THEN
            RAISE EXCEPTION 'Refund untuk retur ini sudah tercatat di Buku Besar.';
        END IF;

        UPDATE public.pembelian_return
        SET status_kompensasi = 'SELESAI',
            settled_at = v_now,
            settled_by = v_actor,
            settled_tanggal = v_target_tanggal
        WHERE id = p_return_id;

        IF COALESCE(v_ret.nominal_kompensasi, 0) > 0 THEN
            v_ket := 'Refund Retur Pembelian: ' || COALESCE(v_ret.supplier_nama, 'Supplier') ||
                     ' (RET-' || UPPER(LEFT(p_return_id::text, 8)) || ')';
            INSERT INTO public.buku_besar (
                tanggal, tipe_transaksi, sumber, referensi_id, keterangan, nominal, created_by, gudang_id
            ) VALUES (
                v_target_tanggal, 'PEMASUKAN', 'RETUR_PEMBELIAN', p_return_id,
                v_ket, v_ret.nominal_kompensasi, v_actor, v_gudang_id
            );
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'return_id', p_return_id,
            'status_kompensasi', 'SELESAI'
        );

    ELSIF p_action = 'confirm_replacement' THEN
        IF v_ret.metode_kompensasi <> 'tukar_barang' OR v_ret.status_kompensasi <> 'MENUNGGU_PENGGANTI' THEN
            RAISE EXCEPTION 'Retur ini tidak dalam status Menunggu Barang Pengganti.';
        END IF;
        IF EXISTS (
            SELECT 1 FROM public.stock_movements
            WHERE referensi = 'Pengganti Retur Pembelian: ' || p_return_id::text
        ) THEN
            RAISE EXCEPTION 'Barang pengganti untuk retur ini sudah diterima sebelumnya.';
        END IF;

        FOR v_item IN
            SELECT inventory_id,
                   SUM(GREATEST(0, qty - COALESCE(qty_ditolak_restock, 0) - COALESCE(qty_ditolak_writeoff, 0)))::int AS qty
            FROM public.pembelian_return_items
            WHERE pembelian_return_id = p_return_id
              AND voided_at IS NULL
            GROUP BY inventory_id
            ORDER BY inventory_id ASC
        LOOP
            IF v_item.qty > 0 THEN
                INSERT INTO public.inventory_stocks (inventory_id, gudang_id, stok, updated_at)
                VALUES (v_item.inventory_id, v_gudang_id, v_item.qty, v_now)
                ON CONFLICT (inventory_id, gudang_id)
                DO UPDATE SET
                    stok = public.inventory_stocks.stok + EXCLUDED.stok,
                    updated_at = v_now;

                INSERT INTO public.stock_movements (
                    inventory_id, tipe, qty, referensi, gudang_id, created_at
                ) VALUES (
                    v_item.inventory_id, 'IN', v_item.qty,
                    'Pengganti Retur Pembelian: ' || p_return_id::text,
                    v_gudang_id, v_now
                );
            END IF;
        END LOOP;

        UPDATE public.pembelian_return
        SET status_kompensasi = 'SELESAI',
            settled_at = v_now,
            settled_by = v_actor,
            settled_tanggal = v_target_tanggal
        WHERE id = p_return_id;

        RETURN jsonb_build_object(
            'success', true,
            'return_id', p_return_id,
            'status_kompensasi', 'SELESAI'
        );
    ELSE
        RAISE EXCEPTION 'Aksi penyelesaian retur tidak dikenal: %', p_action;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.void_pembelian_return_item(
    p_pembelian_return_item_id uuid,
    p_note text DEFAULT NULL::text,
    p_created_by uuid DEFAULT auth.uid()
)
RETURNS TABLE(void_return_item_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid uuid;
    v_actor uuid;
    v_roles text[];
    v_user_gudang uuid;
    v_is_admin_or_finance boolean := false;

    v_inventory_id uuid;
    v_return_id uuid;
    v_qty int;
    v_restock_qty int;
    v_writeoff_qty int;
    v_harga_final numeric;
    v_now timestamptz := now();
    v_already_voided boolean;
    v_ret RECORD;
    v_gudang_id uuid;
    v_new_nominal numeric;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'finance']::text[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan membatalkan item retur.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::text[]);
        IF NOT v_is_admin_or_finance AND v_user_gudang IS NULL THEN
            RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
        END IF;
        v_actor := v_uid;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_is_admin_or_finance := true;
        v_actor := p_created_by;
    END IF;

    SELECT pri.pembelian_return_id, pri.inventory_id, pri.qty,
           COALESCE(pri.qty_ditolak_restock, 0),
           COALESCE(pri.qty_ditolak_writeoff, 0),
           pri.harga_final,
           (pri.voided_at IS NOT NULL) AS already_voided
    INTO v_return_id, v_inventory_id, v_qty, v_restock_qty, v_writeoff_qty, v_harga_final, v_already_voided
    FROM public.pembelian_return_items pri
    WHERE pri.id = p_pembelian_return_item_id
    FOR UPDATE;

    IF v_inventory_id IS NULL THEN
        RAISE EXCEPTION 'pembelian_return_items % tidak ditemukan', p_pembelian_return_item_id;
    END IF;

    IF v_already_voided THEN
        RETURN QUERY SELECT p_pembelian_return_item_id;
        RETURN;
    END IF;

    IF v_restock_qty > 0 OR v_writeoff_qty > 0 THEN
        RAISE EXCEPTION 'Item retur tidak dapat di-void karena sudah memiliki catatan penolakan supplier.';
    END IF;

    SELECT * INTO v_ret
    FROM public.pembelian_return
    WHERE id = v_return_id
    FOR UPDATE;

    IF NOT v_is_admin_or_finance AND v_ret.gudang_id IS DISTINCT FROM v_user_gudang THEN
        RAISE EXCEPTION 'Forbidden: Tidak dapat membatalkan retur milik cabang lain.';
    END IF;

    IF v_ret.status_kompensasi IN ('SELESAI', 'DITOLAK') OR COALESCE(v_ret.nominal_terpakai, 0) > 0 THEN
        RAISE EXCEPTION 'Item retur tidak dapat di-void karena kompensasi sudah dipakai atau berstatus Selesai/Ditolak.';
    END IF;

    v_gudang_id := v_ret.gudang_id;
    IF v_gudang_id IS NULL THEN
        SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang ORDER BY created_at ASC LIMIT 1;
        END IF;
    END IF;

    UPDATE public.pembelian_return_items
    SET voided_at = v_now
    WHERE id = p_pembelian_return_item_id;

    v_new_nominal := GREATEST(0, COALESCE(v_ret.nominal_kompensasi, 0) - COALESCE(v_harga_final, 0));
    UPDATE public.pembelian_return
    SET nominal_kompensasi = v_new_nominal,
        status_kompensasi = CASE WHEN v_new_nominal = 0 THEN 'SELESAI' ELSE status_kompensasi END,
        settled_at = CASE WHEN v_new_nominal = 0 THEN v_now ELSE settled_at END,
        settled_by = CASE WHEN v_new_nominal = 0 THEN v_actor ELSE settled_by END,
        settled_tanggal = CASE WHEN v_new_nominal = 0 THEN CURRENT_DATE ELSE settled_tanggal END
    WHERE id = v_return_id;

    INSERT INTO public.inventory_stocks (inventory_id, gudang_id, stok, updated_at)
    VALUES (v_inventory_id, v_gudang_id, v_qty, v_now)
    ON CONFLICT (inventory_id, gudang_id)
    DO UPDATE SET
        stok = public.inventory_stocks.stok + EXCLUDED.stok,
        updated_at = v_now;

    INSERT INTO public.stock_movements (
        inventory_id, tipe, qty, referensi, gudang_id, created_at
    ) VALUES (
        v_inventory_id, 'IN', v_qty,
        'VOID_RETURN_ITEM:' || p_pembelian_return_item_id::text,
        v_gudang_id, v_now
    );

    RETURN QUERY SELECT p_pembelian_return_item_id;
END;
$function$;
