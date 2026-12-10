-- ==============================================================================
-- MIGRATION: 20261210120000_pembelian_item_and_global_discount.sql
-- Tujuan:
--   1. Tambah kolom diskon global & total diskon item pada public.pembelian,
--      serta kolom diskon_persen pada public.pembelian_items.
--   2. Backfill idempoten total_diskon_item & subtotal_sebelum_diskon pada data lama.
--   3. Buat RPC tambah_pembelian_batch_v2 & update_pembelian_batch_v2 (zero-DROP, zero-overload)
--      serta delegasikan wrapper tambah_pembelian_batch & update_pembelian_batch:
--      - Dukung diskon per-item (Rp/unit atau persen desimal 0..100)
--      - Dukung diskon global (Rp atau persen desimal 0..100)
--      - Simpan total_supplier (NULL jika 0/kosong)
--      - Perbarui inventory.harga_beli_terakhir = harga_final (HPP real)
--      - Prioritas lookup inventory_id & pembelian_item_id untuk multi-baris
--      - Latest-purchase HPP guard pada update_pembelian_batch_v2
--   4. Perbarui trigger_sync_pembelian_to_ledger menggunakan NULLIF(total_supplier, 0).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Skema Tabel (Idempoten)
-- ------------------------------------------------------------------------------
ALTER TABLE public.pembelian
    ADD COLUMN IF NOT EXISTS subtotal_sebelum_diskon NUMERIC,
    ADD COLUMN IF NOT EXISTS diskon_nominal NUMERIC DEFAULT 0,
    ADD COLUMN IF NOT EXISTS diskon_persen NUMERIC(5,2) DEFAULT 0,
    ADD COLUMN IF NOT EXISTS total_diskon_item NUMERIC DEFAULT 0;

ALTER TABLE public.pembelian_items
    ADD COLUMN IF NOT EXISTS diskon_persen NUMERIC(5,2) DEFAULT 0;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pembelian_subtotal_nonneg') THEN
        ALTER TABLE public.pembelian
            ADD CONSTRAINT chk_pembelian_subtotal_nonneg
            CHECK (subtotal_sebelum_diskon IS NULL OR subtotal_sebelum_diskon >= 0) NOT VALID;
        ALTER TABLE public.pembelian VALIDATE CONSTRAINT chk_pembelian_subtotal_nonneg;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pembelian_diskon_nominal_nonneg') THEN
        ALTER TABLE public.pembelian
            ADD CONSTRAINT chk_pembelian_diskon_nominal_nonneg
            CHECK (diskon_nominal IS NULL OR diskon_nominal >= 0) NOT VALID;
        ALTER TABLE public.pembelian VALIDATE CONSTRAINT chk_pembelian_diskon_nominal_nonneg;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pembelian_diskon_persen_range') THEN
        ALTER TABLE public.pembelian
            ADD CONSTRAINT chk_pembelian_diskon_persen_range
            CHECK (diskon_persen IS NULL OR (diskon_persen >= 0 AND diskon_persen <= 100)) NOT VALID;
        ALTER TABLE public.pembelian VALIDATE CONSTRAINT chk_pembelian_diskon_persen_range;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pembelian_total_diskon_item_nonneg') THEN
        ALTER TABLE public.pembelian
            ADD CONSTRAINT chk_pembelian_total_diskon_item_nonneg
            CHECK (total_diskon_item IS NULL OR total_diskon_item >= 0) NOT VALID;
        ALTER TABLE public.pembelian VALIDATE CONSTRAINT chk_pembelian_total_diskon_item_nonneg;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_pembelian_items_diskon_persen_range') THEN
        ALTER TABLE public.pembelian_items
            ADD CONSTRAINT chk_pembelian_items_diskon_persen_range
            CHECK (diskon_persen IS NULL OR (diskon_persen >= 0 AND diskon_persen <= 100)) NOT VALID;
        ALTER TABLE public.pembelian_items VALIDATE CONSTRAINT chk_pembelian_items_diskon_persen_range;
    END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. One-Time Backfill Data Historis (Idempoten)
-- ------------------------------------------------------------------------------
UPDATE public.pembelian p
SET total_diskon_item = COALESCE((
    SELECT SUM(COALESCE(pi.diskon, 0) * pi.qty)
    FROM public.pembelian_items pi
    WHERE pi.pembelian_id = p.id
), 0)
WHERE COALESCE(p.total_diskon_item, 0) = 0
  AND EXISTS (
      SELECT 1
      FROM public.pembelian_items pi
      WHERE pi.pembelian_id = p.id
        AND COALESCE(pi.diskon, 0) > 0
  );

UPDATE public.pembelian
SET total_diskon_item = 0
WHERE total_diskon_item IS NULL;

UPDATE public.pembelian
SET diskon_nominal = 0
WHERE diskon_nominal IS NULL;

UPDATE public.pembelian
SET diskon_persen = 0
WHERE diskon_persen IS NULL;

UPDATE public.pembelian
SET subtotal_sebelum_diskon = COALESCE(total_sistem, 0)
WHERE subtotal_sebelum_diskon IS NULL;

-- ------------------------------------------------------------------------------
-- 3. RPC tambah_pembelian_batch_v2 & wrapper tambah_pembelian_batch
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.tambah_pembelian_batch_v2(
    p_items jsonb,
    p_supplier_id uuid,
    p_tanggal date,
    p_user uuid,
    p_idempotency_key uuid DEFAULT NULL::uuid,
    p_nomor_nota text DEFAULT NULL::text,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_diskon_nominal numeric DEFAULT 0,
    p_diskon_persen numeric DEFAULT 0,
    p_total_supplier numeric DEFAULT NULL::numeric
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid UUID;
    v_actor UUID;
    v_roles TEXT[];
    v_user_gudang UUID;
    v_is_admin_or_finance BOOLEAN := false;

    v_pembelian_id UUID;
    v_item JSONB;
    v_inventory_id UUID;
    v_subtotal_sebelum_diskon NUMERIC := 0;
    v_total_diskon_item NUMERIC := 0;
    v_diskon_global_persen NUMERIC(5,2) := 0;
    v_diskon_global_nominal NUMERIC := 0;
    v_total_sistem NUMERIC := 0;
    v_harga_beli NUMERIC;
    v_qty INTEGER;
    v_diskon NUMERIC;
    v_diskon_persen NUMERIC(5,2);
    v_harga_final NUMERIC;
    v_subtotal NUMERIC;
    v_gudang_id UUID;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id
        INTO v_roles, v_user_gudang
        FROM public.profiles
        WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'finance']::TEXT[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan menginput pembelian.';
        END IF;

        v_is_admin_or_finance := (v_roles && ARRAY['admin', 'finance']::TEXT[]);
        IF NOT v_is_admin_or_finance THEN
            IF v_user_gudang IS NULL THEN
                RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
            END IF;
            IF p_gudang_id IS NOT NULL AND p_gudang_id <> v_user_gudang THEN
                RAISE EXCEPTION 'Forbidden: Tidak dapat menginput pembelian untuk cabang lain.';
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
        v_actor := p_user;
        v_gudang_id := p_gudang_id;
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'p_items harus berupa JSON array non-kosong';
    END IF;

    v_diskon_global_persen := COALESCE(p_diskon_persen, 0);
    IF v_diskon_global_persen < 0 OR v_diskon_global_persen > 100 THEN
        RAISE EXCEPTION 'p_diskon_persen harus berada di antara 0 dan 100';
    END IF;
    IF COALESCE(p_diskon_nominal, 0) < 0 THEN
        RAISE EXCEPTION 'p_diskon_nominal tidak boleh negatif';
    END IF;
    IF p_total_supplier IS NOT NULL AND p_total_supplier < 0 THEN
        RAISE EXCEPTION 'p_total_supplier tidak boleh negatif';
    END IF;

    IF v_gudang_id IS NULL THEN
        SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang ORDER BY created_at ASC LIMIT 1;
        END IF;
    END IF;

    IF p_idempotency_key IS NOT NULL THEN
        SELECT id INTO v_pembelian_id
        FROM public.pembelian
        WHERE idempotency_key = p_idempotency_key
        LIMIT 1;
        IF v_pembelian_id IS NOT NULL THEN
            RETURN v_pembelian_id;
        END IF;
    ELSE
        p_idempotency_key := gen_random_uuid();
    END IF;

    INSERT INTO public.pembelian (
        supplier_id, tanggal, created_by, supplier_nama,
        idempotency_key, nomor_nota, gudang_id, total_supplier
    )
    SELECT
        p_supplier_id,
        p_tanggal,
        v_actor,
        COALESCE((SELECT nama FROM public.supplier WHERE id = p_supplier_id), 'Tanpa Supplier'),
        p_idempotency_key,
        p_nomor_nota,
        v_gudang_id,
        NULLIF(p_total_supplier, 0)
    RETURNING id INTO v_pembelian_id;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_harga_beli := (v_item->>'harga')::NUMERIC;
        v_qty := (v_item->>'qty')::INTEGER;
        v_diskon_persen := COALESCE(NULLIF(v_item->>'diskon_persen', '')::NUMERIC, 0);

        IF v_harga_beli IS NULL OR v_harga_beli < 0 THEN
            RAISE EXCEPTION 'harga tidak valid untuk item: %', COALESCE(v_item->>'nama_barang', 'unknown');
        END IF;
        IF v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'qty harus > 0 untuk item: %', COALESCE(v_item->>'nama_barang', 'unknown');
        END IF;
        IF v_diskon_persen < 0 OR v_diskon_persen > 100 THEN
            RAISE EXCEPTION 'diskon_persen tidak valid untuk item: %', COALESCE(v_item->>'nama_barang', 'unknown');
        END IF;

        IF v_diskon_persen > 0 THEN
            v_diskon := ROUND(v_harga_beli * v_diskon_persen / 100.0);
        ELSE
            v_diskon := COALESCE(NULLIF(v_item->>'diskon', '')::NUMERIC, 0);
        END IF;

        IF v_diskon < 0 OR v_diskon > v_harga_beli THEN
            RAISE EXCEPTION 'diskon tidak valid untuk item: %', COALESCE(v_item->>'nama_barang', 'unknown');
        END IF;

        v_harga_final := v_harga_beli - v_diskon;

        v_inventory_id := NULL;
        IF NULLIF(v_item->>'inventory_id', '') IS NOT NULL THEN
            SELECT id INTO v_inventory_id
            FROM public.inventory
            WHERE id = (v_item->>'inventory_id')::UUID
            FOR UPDATE;
        END IF;

        IF v_inventory_id IS NULL THEN
            SELECT id INTO v_inventory_id
            FROM public.inventory
            WHERE LOWER(nama_barang) = LOWER(v_item->>'nama_barang')
            LIMIT 1
            FOR UPDATE;
        END IF;

        IF v_inventory_id IS NOT NULL THEN
            UPDATE public.inventory
            SET is_discontinued = false,
                discontinued_at = NULL,
                discontinued_by = NULL,
                updated_at = NOW(),
                updated_by = v_actor
            WHERE id = v_inventory_id AND is_discontinued = true;
        ELSE
            IF v_item->>'nama_barang' IS NULL OR TRIM(v_item->>'nama_barang') = '' THEN
                RAISE EXCEPTION 'nama_barang tidak boleh kosong';
            END IF;

            INSERT INTO public.inventory (
                nama_barang, slug, harga_beli_terakhir, harga_jual, created_by, stok
            )
            VALUES (
                v_item->>'nama_barang',
                LOWER(REPLACE(REPLACE(v_item->>'nama_barang', ' ', '-'), '_', '-')) || '-' || EXTRACT(EPOCH FROM NOW())::TEXT,
                v_harga_final,
                COALESCE(NULLIF((v_item->>'harga_jual')::NUMERIC, NULL), ROUND(v_harga_final * 1.2)),
                v_actor,
                0
            )
            RETURNING id INTO v_inventory_id;
        END IF;

        IF v_gudang_id IS NOT NULL THEN
            PERFORM 1 FROM public.inventory_stocks
            WHERE inventory_id = v_inventory_id AND gudang_id = v_gudang_id
            FOR UPDATE;
        END IF;

        v_subtotal := v_harga_final * v_qty;

        INSERT INTO public.pembelian_items (
            pembelian_id, inventory_id, nama_barang, qty, harga_beli, diskon, diskon_persen, harga_final
        )
        VALUES (
            v_pembelian_id, v_inventory_id, v_item->>'nama_barang',
            v_qty, v_harga_beli, v_diskon, v_diskon_persen, v_harga_final
        );

        UPDATE public.inventory
        SET harga_beli_terakhir = v_harga_final,
            harga_jual = COALESCE(NULLIF((v_item->>'harga_jual')::NUMERIC, NULL), harga_jual),
            updated_by = v_actor,
            updated_at = NOW()
        WHERE id = v_inventory_id;

        INSERT INTO public.stock_movements (inventory_id, tipe, qty, referensi, gudang_id, created_at)
        VALUES (v_inventory_id, 'IN', v_qty, v_pembelian_id::TEXT, v_gudang_id, NOW());

        v_subtotal_sebelum_diskon := v_subtotal_sebelum_diskon + v_subtotal;
        v_total_diskon_item := v_total_diskon_item + (v_diskon * v_qty);
    END LOOP;

    IF v_diskon_global_persen > 0 THEN
        v_diskon_global_nominal := ROUND(v_subtotal_sebelum_diskon * v_diskon_global_persen / 100.0);
    ELSE
        v_diskon_global_nominal := COALESCE(p_diskon_nominal, 0);
    END IF;

    IF v_diskon_global_nominal < 0 OR v_diskon_global_nominal > v_subtotal_sebelum_diskon THEN
        RAISE EXCEPTION 'diskon global melebihi subtotal pembelian';
    END IF;

    v_total_sistem := v_subtotal_sebelum_diskon - v_diskon_global_nominal;

    UPDATE public.pembelian
    SET subtotal_sebelum_diskon = v_subtotal_sebelum_diskon,
        diskon_nominal = v_diskon_global_nominal,
        diskon_persen = v_diskon_global_persen,
        total_diskon_item = v_total_diskon_item,
        total_sistem = v_total_sistem,
        total_supplier = NULLIF(p_total_supplier, 0)
    WHERE id = v_pembelian_id;

    RETURN v_pembelian_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.tambah_pembelian_batch_v2(jsonb, uuid, date, uuid, uuid, text, uuid, numeric, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tambah_pembelian_batch_v2(jsonb, uuid, date, uuid, uuid, text, uuid, numeric, numeric, numeric) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.tambah_pembelian_batch(
    p_items jsonb,
    p_supplier_id uuid,
    p_tanggal date,
    p_user uuid,
    p_idempotency_key uuid DEFAULT NULL::uuid,
    p_nomor_nota text DEFAULT NULL::text,
    p_gudang_id uuid DEFAULT NULL::uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
BEGIN
    RETURN public.tambah_pembelian_batch_v2(
        p_items,
        p_supplier_id,
        p_tanggal,
        p_user,
        p_idempotency_key,
        p_nomor_nota,
        p_gudang_id,
        0,
        0,
        NULL
    );
END;
$function$;

-- ------------------------------------------------------------------------------
-- 4. RPC update_pembelian_batch_v2 & wrapper update_pembelian_batch
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.update_pembelian_batch_v2(
    p_pembelian_id uuid,
    p_items jsonb,
    p_supplier_id uuid,
    p_tanggal date,
    p_user uuid,
    p_nomor_nota text DEFAULT NULL::text,
    p_diskon_nominal numeric DEFAULT 0,
    p_diskon_persen numeric DEFAULT 0,
    p_total_supplier numeric DEFAULT NULL::numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid UUID;
    v_actor UUID;
    v_pembelian RECORD;
    v_item JSONB;
    v_matched_ord INTEGER;
    v_matched_indices INTEGER[] := '{}';
    v_inventory_id UUID;
    v_subtotal_sebelum_diskon NUMERIC := 0;
    v_total_diskon_item NUMERIC := 0;
    v_diskon_global_persen NUMERIC(5,2) := 0;
    v_diskon_global_nominal NUMERIC := 0;
    v_total_sistem NUMERIC := 0;
    v_harga_beli NUMERIC;
    v_qty INTEGER;
    v_diskon NUMERIC;
    v_diskon_persen NUMERIC(5,2);
    v_harga_final NUMERIC;
    v_is_latest_purchase BOOLEAN := false;

    v_existing_item RECORD;
    v_found BOOLEAN;
    v_stock_opname_id UUID := NULL;
    v_current_system_stock INTEGER;
    v_current_branch_stock INTEGER;
    v_qty_diff INTEGER;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        IF NOT public.is_admin() THEN
            RAISE EXCEPTION 'Akses ditolak: Hanya admin yang dapat mengubah transaksi pembelian.';
        END IF;
        v_actor := v_uid;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
        END IF;
        v_actor := p_user;
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
        RAISE EXCEPTION 'p_items harus berupa JSON array';
    END IF;

    v_diskon_global_persen := COALESCE(p_diskon_persen, 0);
    IF v_diskon_global_persen < 0 OR v_diskon_global_persen > 100 THEN
        RAISE EXCEPTION 'p_diskon_persen harus berada di antara 0 dan 100';
    END IF;
    IF COALESCE(p_diskon_nominal, 0) < 0 THEN
        RAISE EXCEPTION 'p_diskon_nominal tidak boleh negatif';
    END IF;
    IF p_total_supplier IS NOT NULL AND p_total_supplier < 0 THEN
        RAISE EXCEPTION 'p_total_supplier tidak boleh negatif';
    END IF;

    SELECT * INTO v_pembelian
    FROM public.pembelian
    WHERE id = p_pembelian_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Transaksi pembelian tidak ditemukan.';
    END IF;

    PERFORM 1 FROM public.pembelian_items WHERE pembelian_id = p_pembelian_id FOR UPDATE;

    IF jsonb_array_length(p_items) = 0 THEN
        FOR v_existing_item IN
            SELECT inventory_id, qty, nama_barang
            FROM public.pembelian_items
            WHERE pembelian_id = p_pembelian_id
        LOOP
            SELECT stok INTO v_current_system_stock
            FROM public.inventory
            WHERE id = v_existing_item.inventory_id
            FOR UPDATE;

            IF v_pembelian.gudang_id IS NOT NULL THEN
                SELECT stok INTO v_current_branch_stock
                FROM public.inventory_stocks
                WHERE inventory_id = v_existing_item.inventory_id AND gudang_id = v_pembelian.gudang_id
                FOR UPDATE;

                IF COALESCE(v_current_branch_stock, 0) < v_existing_item.qty THEN
                    RAISE EXCEPTION 'Stok cabang tidak cukup untuk membatalkan item % (stok=%, qty=%)',
                        v_existing_item.nama_barang, COALESCE(v_current_branch_stock, 0), v_existing_item.qty;
                END IF;
            ELSIF COALESCE(v_current_system_stock, 0) < v_existing_item.qty THEN
                RAISE EXCEPTION 'Stok tidak cukup untuk membatalkan item %', v_existing_item.nama_barang;
            END IF;

            IF v_stock_opname_id IS NULL THEN
                SELECT id INTO v_stock_opname_id
                FROM public.stock_opname
                WHERE opname_date = CURRENT_DATE AND status = 'draft' AND created_by = v_actor
                LIMIT 1;

                IF v_stock_opname_id IS NULL THEN
                    INSERT INTO public.stock_opname (opname_date, status, created_by, gudang_id)
                    VALUES (CURRENT_DATE, 'draft', v_actor, v_pembelian.gudang_id)
                    RETURNING id INTO v_stock_opname_id;
                END IF;
            END IF;

            INSERT INTO public.stock_opname_items (
                stock_opname_id, inventory_id, system_stock, physical_stock, difference, reason, note
            )
            VALUES (
                v_stock_opname_id, v_existing_item.inventory_id,
                v_current_system_stock, GREATEST(0, v_current_system_stock - v_existing_item.qty),
                -v_existing_item.qty, 'lainnya',
                'Pembatalan Transaksi Pembelian (No. Nota: ' || COALESCE(p_nomor_nota, 'Tidak ada') || ')'
            );
        END LOOP;

        DELETE FROM public.pembelian WHERE id = p_pembelian_id;
        RETURN jsonb_build_object('success', true, 'is_deleted', true);
    END IF;

    UPDATE public.pembelian
    SET supplier_id = p_supplier_id,
        supplier_nama = COALESCE((SELECT nama FROM public.supplier WHERE id = p_supplier_id), 'Tanpa Supplier'),
        tanggal = p_tanggal,
        nomor_nota = p_nomor_nota
    WHERE id = p_pembelian_id;

    FOR v_existing_item IN
        SELECT id, inventory_id, qty, nama_barang, harga_beli, diskon, diskon_persen, harga_final
        FROM public.pembelian_items
        WHERE pembelian_id = p_pembelian_id
    LOOP
        v_found := false;
        v_matched_ord := NULL;

        SELECT t.elem, t.ord::INTEGER
        INTO v_item, v_matched_ord
        FROM jsonb_array_elements(p_items) WITH ORDINALITY AS t(elem, ord)
        WHERE NOT (t.ord::INTEGER = ANY(v_matched_indices))
          AND NULLIF(t.elem->>'pembelian_item_id', '') IS NOT NULL
          AND (t.elem->>'pembelian_item_id')::UUID = v_existing_item.id
        LIMIT 1;

        IF v_matched_ord IS NULL THEN
            SELECT t.elem, t.ord::INTEGER
            INTO v_item, v_matched_ord
            FROM jsonb_array_elements(p_items) WITH ORDINALITY AS t(elem, ord)
            WHERE NOT (t.ord::INTEGER = ANY(v_matched_indices))
              AND (
                  (NULLIF(t.elem->>'inventory_id', '') IS NOT NULL AND (t.elem->>'inventory_id')::UUID = v_existing_item.inventory_id)
                  OR (LOWER(t.elem->>'nama_barang') = LOWER(v_existing_item.nama_barang))
              )
            ORDER BY t.ord
            LIMIT 1;
        END IF;

        IF v_matched_ord IS NOT NULL THEN
            v_found := true;
            v_matched_indices := array_append(v_matched_indices, v_matched_ord);

            v_qty := (v_item->>'qty')::INTEGER;
            v_harga_beli := (v_item->>'harga')::NUMERIC;
            v_diskon_persen := COALESCE(NULLIF(v_item->>'diskon_persen', '')::NUMERIC, 0);

            IF v_qty IS NULL OR v_qty <= 0 THEN
                RAISE EXCEPTION 'qty harus > 0 untuk item %', v_existing_item.nama_barang;
            END IF;
            IF v_harga_beli IS NULL OR v_harga_beli < 0 OR v_diskon_persen < 0 OR v_diskon_persen > 100 THEN
                RAISE EXCEPTION 'harga/diskon_persen tidak valid untuk item %', v_existing_item.nama_barang;
            END IF;

            IF v_diskon_persen > 0 THEN
                v_diskon := ROUND(v_harga_beli * v_diskon_persen / 100.0);
            ELSE
                v_diskon := COALESCE(NULLIF(v_item->>'diskon', '')::NUMERIC, 0);
            END IF;

            IF v_diskon < 0 OR v_diskon > v_harga_beli THEN
                RAISE EXCEPTION 'diskon tidak valid untuk item %', v_existing_item.nama_barang;
            END IF;

            v_harga_final := v_harga_beli - v_diskon;
            v_qty_diff := v_qty - v_existing_item.qty;

            IF v_qty_diff < 0 THEN
                SELECT stok INTO v_current_system_stock
                FROM public.inventory WHERE id = v_existing_item.inventory_id FOR UPDATE;
                IF v_pembelian.gudang_id IS NOT NULL THEN
                    SELECT stok INTO v_current_branch_stock
                    FROM public.inventory_stocks
                    WHERE inventory_id = v_existing_item.inventory_id AND gudang_id = v_pembelian.gudang_id
                    FOR UPDATE;
                    IF COALESCE(v_current_branch_stock, 0) + v_qty_diff < 0 THEN
                        RAISE EXCEPTION 'Stok cabang tidak cukup untuk mengurangi qty item %', v_existing_item.nama_barang;
                    END IF;
                ELSIF COALESCE(v_current_system_stock, 0) + v_qty_diff < 0 THEN
                    RAISE EXCEPTION 'Stok tidak cukup untuk mengurangi qty item %', v_existing_item.nama_barang;
                END IF;
            END IF;

            UPDATE public.pembelian_items
            SET qty = v_qty,
                harga_beli = v_harga_beli,
                diskon = v_diskon,
                diskon_persen = v_diskon_persen,
                harga_final = v_harga_final
            WHERE id = v_existing_item.id;

            SELECT NOT EXISTS (
                SELECT 1
                FROM public.pembelian_items pi2
                JOIN public.pembelian p2 ON p2.id = pi2.pembelian_id
                WHERE pi2.inventory_id = v_existing_item.inventory_id
                  AND p2.id <> p_pembelian_id
                  AND (
                      p2.tanggal > p_tanggal
                      OR (p2.tanggal = p_tanggal AND p2.created_at > v_pembelian.created_at)
                  )
            ) INTO v_is_latest_purchase;

            UPDATE public.inventory
            SET harga_beli_terakhir = CASE WHEN v_is_latest_purchase THEN v_harga_final ELSE harga_beli_terakhir END,
                harga_jual = COALESCE(NULLIF((v_item->>'harga_jual')::NUMERIC, NULL), harga_jual),
                updated_by = v_actor,
                updated_at = NOW()
            WHERE id = v_existing_item.inventory_id;

            IF v_qty_diff <> 0 THEN
                SELECT stok INTO v_current_system_stock FROM public.inventory WHERE id = v_existing_item.inventory_id;

                IF v_stock_opname_id IS NULL THEN
                    SELECT id INTO v_stock_opname_id
                    FROM public.stock_opname
                    WHERE opname_date = CURRENT_DATE AND status = 'draft' AND created_by = v_actor
                    LIMIT 1;
                    IF v_stock_opname_id IS NULL THEN
                        INSERT INTO public.stock_opname (opname_date, status, created_by, gudang_id)
                        VALUES (CURRENT_DATE, 'draft', v_actor, v_pembelian.gudang_id)
                        RETURNING id INTO v_stock_opname_id;
                    END IF;
                END IF;

                INSERT INTO public.stock_opname_items (
                    stock_opname_id, inventory_id, system_stock, physical_stock, difference, reason, note
                )
                VALUES (
                    v_stock_opname_id, v_existing_item.inventory_id,
                    v_current_system_stock, GREATEST(0, v_current_system_stock + v_qty_diff),
                    v_qty_diff, 'lainnya',
                    'Koreksi Transaksi Pembelian (No. Nota: ' || COALESCE(p_nomor_nota, 'Tidak ada') || ')'
                );
            END IF;
        END IF;

        IF NOT v_found THEN
            SELECT stok INTO v_current_system_stock
            FROM public.inventory WHERE id = v_existing_item.inventory_id FOR UPDATE;

            IF v_pembelian.gudang_id IS NOT NULL THEN
                SELECT stok INTO v_current_branch_stock
                FROM public.inventory_stocks
                WHERE inventory_id = v_existing_item.inventory_id AND gudang_id = v_pembelian.gudang_id
                FOR UPDATE;
                IF COALESCE(v_current_branch_stock, 0) < v_existing_item.qty THEN
                    RAISE EXCEPTION 'Stok cabang tidak cukup untuk menghapus item %', v_existing_item.nama_barang;
                END IF;
            ELSIF COALESCE(v_current_system_stock, 0) < v_existing_item.qty THEN
                RAISE EXCEPTION 'Stok tidak cukup untuk menghapus item %', v_existing_item.nama_barang;
            END IF;

            IF v_stock_opname_id IS NULL THEN
                SELECT id INTO v_stock_opname_id
                FROM public.stock_opname
                WHERE opname_date = CURRENT_DATE AND status = 'draft' AND created_by = v_actor
                LIMIT 1;
                IF v_stock_opname_id IS NULL THEN
                    INSERT INTO public.stock_opname (opname_date, status, created_by, gudang_id)
                    VALUES (CURRENT_DATE, 'draft', v_actor, v_pembelian.gudang_id)
                    RETURNING id INTO v_stock_opname_id;
                END IF;
            END IF;

            INSERT INTO public.stock_opname_items (
                stock_opname_id, inventory_id, system_stock, physical_stock, difference, reason, note
            )
            VALUES (
                v_stock_opname_id, v_existing_item.inventory_id,
                v_current_system_stock, GREATEST(0, v_current_system_stock - v_existing_item.qty),
                -v_existing_item.qty, 'lainnya',
                'Koreksi Hapus Item Transaksi Pembelian (No. Nota: ' || COALESCE(p_nomor_nota, 'Tidak ada') || ')'
            );

            DELETE FROM public.pembelian_items WHERE id = v_existing_item.id;
        END IF;
    END LOOP;

    FOR v_item, v_matched_ord IN
        SELECT t.elem, t.ord::INTEGER
        FROM jsonb_array_elements(p_items) WITH ORDINALITY AS t(elem, ord)
        WHERE NOT (t.ord::INTEGER = ANY(v_matched_indices))
        ORDER BY t.ord
    LOOP
        v_harga_beli := (v_item->>'harga')::NUMERIC;
        v_qty := (v_item->>'qty')::INTEGER;
        v_diskon_persen := COALESCE(NULLIF(v_item->>'diskon_persen', '')::NUMERIC, 0);

        IF v_qty IS NULL OR v_qty <= 0 THEN
            RAISE EXCEPTION 'qty harus > 0 untuk item baru';
        END IF;
        IF v_harga_beli IS NULL OR v_harga_beli < 0 OR v_diskon_persen < 0 OR v_diskon_persen > 100 THEN
            RAISE EXCEPTION 'harga/diskon_persen tidak valid untuk item baru';
        END IF;

        IF v_diskon_persen > 0 THEN
            v_diskon := ROUND(v_harga_beli * v_diskon_persen / 100.0);
        ELSE
            v_diskon := COALESCE(NULLIF(v_item->>'diskon', '')::NUMERIC, 0);
        END IF;

        IF v_diskon < 0 OR v_diskon > v_harga_beli THEN
            RAISE EXCEPTION 'diskon tidak valid untuk item baru';
        END IF;

        v_harga_final := v_harga_beli - v_diskon;

        v_inventory_id := NULL;
        IF NULLIF(v_item->>'inventory_id', '') IS NOT NULL THEN
            SELECT id INTO v_inventory_id
            FROM public.inventory
            WHERE id = (v_item->>'inventory_id')::UUID
            FOR UPDATE;
        END IF;

        IF v_inventory_id IS NULL THEN
            SELECT id INTO v_inventory_id
            FROM public.inventory
            WHERE LOWER(nama_barang) = LOWER(v_item->>'nama_barang')
            LIMIT 1
            FOR UPDATE;
        END IF;

        IF v_inventory_id IS NOT NULL THEN
            UPDATE public.inventory
            SET is_discontinued = false, discontinued_at = NULL, discontinued_by = NULL,
                updated_at = NOW(), updated_by = v_actor
            WHERE id = v_inventory_id AND is_discontinued = true;
        ELSE
            INSERT INTO public.inventory (nama_barang, slug, harga_beli_terakhir, harga_jual, created_by, stok)
            VALUES (
                v_item->>'nama_barang',
                LOWER(REPLACE(REPLACE(v_item->>'nama_barang', ' ', '-'), '_', '-')) || '-' || EXTRACT(EPOCH FROM NOW())::TEXT,
                v_harga_final,
                COALESCE(NULLIF((v_item->>'harga_jual')::NUMERIC, NULL), ROUND(v_harga_final * 1.2)),
                v_actor,
                0
            ) RETURNING id INTO v_inventory_id;
        END IF;

        INSERT INTO public.pembelian_items (
            pembelian_id, inventory_id, nama_barang, qty, harga_beli, diskon, diskon_persen, harga_final
        )
        VALUES (
            p_pembelian_id, v_inventory_id, v_item->>'nama_barang',
            v_qty, v_harga_beli, v_diskon, v_diskon_persen, v_harga_final
        );

        SELECT NOT EXISTS (
            SELECT 1
            FROM public.pembelian_items pi2
            JOIN public.pembelian p2 ON p2.id = pi2.pembelian_id
            WHERE pi2.inventory_id = v_inventory_id
              AND p2.id <> p_pembelian_id
              AND (
                  p2.tanggal > p_tanggal
                  OR (p2.tanggal = p_tanggal AND p2.created_at > v_pembelian.created_at)
              )
        ) INTO v_is_latest_purchase;

        UPDATE public.inventory
        SET harga_beli_terakhir = CASE WHEN v_is_latest_purchase THEN v_harga_final ELSE harga_beli_terakhir END,
            harga_jual = COALESCE(NULLIF((v_item->>'harga_jual')::NUMERIC, NULL), harga_jual),
            updated_by = v_actor,
            updated_at = NOW()
        WHERE id = v_inventory_id;

        INSERT INTO public.stock_movements (inventory_id, tipe, qty, referensi, gudang_id, created_at)
        VALUES (v_inventory_id, 'IN', v_qty, p_pembelian_id::TEXT, v_pembelian.gudang_id, NOW());
    END LOOP;

    SELECT
        COALESCE(SUM(harga_final * qty), 0),
        COALESCE(SUM(COALESCE(diskon, 0) * qty), 0)
    INTO v_subtotal_sebelum_diskon, v_total_diskon_item
    FROM public.pembelian_items
    WHERE pembelian_id = p_pembelian_id;

    IF v_diskon_global_persen > 0 THEN
        v_diskon_global_nominal := ROUND(v_subtotal_sebelum_diskon * v_diskon_global_persen / 100.0);
    ELSE
        v_diskon_global_nominal := COALESCE(p_diskon_nominal, 0);
    END IF;

    IF v_diskon_global_nominal < 0 OR v_diskon_global_nominal > v_subtotal_sebelum_diskon THEN
        RAISE EXCEPTION 'diskon global melebihi subtotal pembelian';
    END IF;

    v_total_sistem := v_subtotal_sebelum_diskon - v_diskon_global_nominal;

    UPDATE public.pembelian
    SET subtotal_sebelum_diskon = v_subtotal_sebelum_diskon,
        diskon_nominal = v_diskon_global_nominal,
        diskon_persen = v_diskon_global_persen,
        total_diskon_item = v_total_diskon_item,
        total_sistem = v_total_sistem,
        total_supplier = NULLIF(p_total_supplier, 0)
    WHERE id = p_pembelian_id;

    RETURN jsonb_build_object('success', true, 'pembelian_id', p_pembelian_id, 'is_deleted', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.update_pembelian_batch_v2(uuid, jsonb, uuid, date, uuid, text, numeric, numeric, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_pembelian_batch_v2(uuid, jsonb, uuid, date, uuid, text, numeric, numeric, numeric) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_pembelian_batch(
    p_pembelian_id uuid,
    p_items jsonb,
    p_supplier_id uuid,
    p_tanggal date,
    p_user uuid,
    p_nomor_nota text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
BEGIN
    RETURN public.update_pembelian_batch_v2(
        p_pembelian_id,
        p_items,
        p_supplier_id,
        p_tanggal,
        p_user,
        p_nomor_nota,
        0,
        0,
        NULL
    );
END;
$function$;

-- ------------------------------------------------------------------------------
-- 5. Trigger Sinkronisasi Buku Besar: NULLIF(total_supplier, 0)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trigger_sync_pembelian_to_ledger()
RETURNS TRIGGER AS $$
DECLARE
    v_nominal NUMERIC;
    v_ket TEXT;
    v_gudang_id UUID;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_nominal := COALESCE(NULLIF(NEW.total_supplier, 0), NEW.total_sistem, 0);
        v_gudang_id := NEW.gudang_id;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        END IF;

        IF v_nominal > 0 THEN
            v_ket := 'Pembelian Stok: ' || COALESCE(NEW.supplier_nama, 'Supplier') ||
                     CASE WHEN NEW.nomor_nota IS NOT NULL AND NEW.nomor_nota <> ''
                          THEN ' (Nota: ' || NEW.nomor_nota || ')'
                          ELSE ''
                     END;
            INSERT INTO public.buku_besar (
                tanggal, tipe_transaksi, sumber, referensi_id, keterangan, nominal, created_by, gudang_id
            ) VALUES (
                NEW.tanggal, 'PENGELUARAN', 'PEMBELIAN_STOK', NEW.id, v_ket, v_nominal, NEW.created_by, v_gudang_id
            );
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'UPDATE' THEN
        v_nominal := COALESCE(NULLIF(NEW.total_supplier, 0), NEW.total_sistem, 0);
        v_gudang_id := NEW.gudang_id;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        END IF;

        v_ket := 'Pembelian Stok: ' || COALESCE(NEW.supplier_nama, 'Supplier') ||
                 CASE WHEN NEW.nomor_nota IS NOT NULL AND NEW.nomor_nota <> ''
                      THEN ' (Nota: ' || NEW.nomor_nota || ')'
                      ELSE ''
                 END;

        IF EXISTS (SELECT 1 FROM public.buku_besar WHERE referensi_id = NEW.id AND sumber = 'PEMBELIAN_STOK') THEN
            IF v_nominal > 0 THEN
                UPDATE public.buku_besar
                SET tanggal = NEW.tanggal,
                    nominal = v_nominal,
                    keterangan = v_ket,
                    created_by = NEW.created_by,
                    gudang_id = v_gudang_id
                WHERE referensi_id = NEW.id AND sumber = 'PEMBELIAN_STOK';
            ELSE
                DELETE FROM public.buku_besar
                WHERE referensi_id = NEW.id AND sumber = 'PEMBELIAN_STOK';
            END IF;
        ELSIF v_nominal > 0 THEN
            INSERT INTO public.buku_besar (
                tanggal, tipe_transaksi, sumber, referensi_id, keterangan, nominal, created_by, gudang_id
            ) VALUES (
                NEW.tanggal, 'PENGELUARAN', 'PEMBELIAN_STOK', NEW.id, v_ket, v_nominal, NEW.created_by, v_gudang_id
            );
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        DELETE FROM public.buku_besar
        WHERE referensi_id = OLD.id AND sumber = 'PEMBELIAN_STOK';
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
