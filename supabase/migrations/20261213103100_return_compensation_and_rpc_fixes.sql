-- =============================================================================
-- Migration: Return Compensation End-to-End (Level 3) + Return RPC Fixes
-- =============================================================================

-- 1. Kolom baru pada public.pembelian_return
ALTER TABLE public.pembelian_return
    ADD COLUMN IF NOT EXISTS metode_kompensasi text NOT NULL DEFAULT 'potong_nota',
    ADD COLUMN IF NOT EXISTS status_kompensasi text NOT NULL DEFAULT 'BELUM_DIPAKAI',
    ADD COLUMN IF NOT EXISTS nominal_kompensasi numeric NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS nominal_terpakai numeric NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS settled_at timestamptz NULL,
    ADD COLUMN IF NOT EXISTS settled_by uuid NULL,
    ADD COLUMN IF NOT EXISTS settled_tanggal date NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pembelian_return_metode_kompensasi_chk'
    ) THEN
        ALTER TABLE public.pembelian_return
            ADD CONSTRAINT pembelian_return_metode_kompensasi_chk
            CHECK (metode_kompensasi IN ('potong_nota', 'refund_kas', 'tukar_barang'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pembelian_return_status_kompensasi_chk'
    ) THEN
        ALTER TABLE public.pembelian_return
            ADD CONSTRAINT pembelian_return_status_kompensasi_chk
            CHECK (status_kompensasi IN ('BELUM_DIPAKAI', 'SEBAGIAN', 'MENUNGGU_REFUND', 'MENUNGGU_PENGGANTI', 'SELESAI'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'pembelian_return_nominal_terpakai_chk'
    ) THEN
        ALTER TABLE public.pembelian_return
            ADD CONSTRAINT pembelian_return_nominal_terpakai_chk
            CHECK (nominal_terpakai >= 0 AND nominal_terpakai <= nominal_kompensasi);
    END IF;
END $$;

-- Backfill data historis sebelum fitur kompensasi sebagai SELESAI
-- agar tidak memunculkan saldo kredit kadaluarsa di /purchasing
UPDATE public.pembelian_return pr
SET
    nominal_kompensasi = sub.total_nom,
    metode_kompensasi = sub.parsed_metode,
    status_kompensasi = 'SELESAI',
    nominal_terpakai = CASE WHEN sub.parsed_metode = 'potong_nota' THEN sub.total_nom ELSE 0 END,
    settled_at = COALESCE(pr.created_at, now()),
    settled_tanggal = pr.tanggal
FROM (
    SELECT
        pr2.id,
        COALESCE(
            (
                SELECT SUM(pri.harga_final)
                FROM public.pembelian_return_items pri
                WHERE pri.pembelian_return_id = pr2.id
                  AND pri.voided_at IS NULL
            ),
            0
        ) AS total_nom,
        CASE
            WHEN pr2.note ILIKE '%Refund Kas%' OR pr2.note ILIKE '%Refund Tunai%' THEN 'refund_kas'
            WHEN pr2.note ILIKE '%Tukar Barang%' THEN 'tukar_barang'
            ELSE 'potong_nota'
        END AS parsed_metode
    FROM public.pembelian_return pr2
    WHERE pr2.settled_at IS NULL
      AND pr2.nominal_kompensasi = 0
      AND pr2.nominal_terpakai = 0
) sub
WHERE pr.id = sub.id;

-- 2. Kolom potongan_retur pada public.pembelian
ALTER TABLE public.pembelian
    ADD COLUMN IF NOT EXISTS potongan_retur numeric NOT NULL DEFAULT 0;

-- 3. Tabel alokasi potongan retur ke pembelian
CREATE TABLE IF NOT EXISTS public.pembelian_return_allocations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    pembelian_id uuid NOT NULL REFERENCES public.pembelian(id) ON DELETE CASCADE,
    pembelian_return_id uuid NOT NULL REFERENCES public.pembelian_return(id) ON DELETE RESTRICT,
    nominal numeric NOT NULL CHECK (nominal > 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid NULL,
    CONSTRAINT uq_pembelian_return_allocation UNIQUE (pembelian_id, pembelian_return_id)
);

CREATE INDEX IF NOT EXISTS idx_pra_pembelian_id
    ON public.pembelian_return_allocations (pembelian_id);

CREATE INDEX IF NOT EXISTS idx_pra_return_id
    ON public.pembelian_return_allocations (pembelian_return_id);

CREATE INDEX IF NOT EXISTS idx_pembelian_return_items_active_item
    ON public.pembelian_return_items (pembelian_item_id)
    WHERE voided_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_pembelian_return_active_credits
    ON public.pembelian_return (supplier_id, gudang_id, tanggal)
    WHERE metode_kompensasi = 'potong_nota'
      AND status_kompensasi IN ('BELUM_DIPAKAI', 'SEBAGIAN');

ALTER TABLE public.pembelian_return_allocations ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = 'pembelian_return_allocations'
          AND policyname = 'pembelian_return_allocations_select_scoped'
    ) THEN
        CREATE POLICY pembelian_return_allocations_select_scoped
            ON public.pembelian_return_allocations
            FOR SELECT
            TO authenticated
            USING (
                (SELECT public.is_finance_or_admin())
                OR (
                    (SELECT public.has_any_role(ARRAY['kepala_cabang'::text, 'kepala_gudang'::text]))
                    AND EXISTS (
                        SELECT 1
                        FROM public.pembelian_return pr
                        WHERE pr.id = pembelian_return_allocations.pembelian_return_id
                          AND pr.gudang_id = (SELECT public.get_auth_user_default_gudang())
                    )
                )
            );
    END IF;
END $$;

-- Trigger AFTER DELETE pada pembelian_return_allocations untuk otomatis memulihkan saldo retur
CREATE OR REPLACE FUNCTION public.trigger_release_return_allocation_on_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_ret RECORD;
    v_new_terpakai numeric;
    v_new_status text;
BEGIN
    SELECT id, metode_kompensasi, nominal_kompensasi, nominal_terpakai
    INTO v_ret
    FROM public.pembelian_return
    WHERE id = OLD.pembelian_return_id
    FOR UPDATE;

    IF FOUND AND v_ret.metode_kompensasi = 'potong_nota' THEN
        v_new_terpakai := GREATEST(0, COALESCE(v_ret.nominal_terpakai, 0) - COALESCE(OLD.nominal, 0));
        IF v_new_terpakai >= v_ret.nominal_kompensasi AND v_ret.nominal_kompensasi > 0 THEN
            v_new_status := 'SELESAI';
        ELSIF v_new_terpakai > 0 THEN
            v_new_status := 'SEBAGIAN';
        ELSE
            v_new_status := 'BELUM_DIPAKAI';
        END IF;

        UPDATE public.pembelian_return
        SET nominal_terpakai = v_new_terpakai,
            status_kompensasi = v_new_status,
            settled_at = CASE WHEN v_new_status = 'SELESAI' THEN settled_at ELSE NULL END,
            settled_by = CASE WHEN v_new_status = 'SELESAI' THEN settled_by ELSE NULL END,
            settled_tanggal = CASE WHEN v_new_status = 'SELESAI' THEN settled_tanggal ELSE NULL END
        WHERE id = OLD.pembelian_return_id;
    END IF;

    RETURN OLD;
END;
$function$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_release_return_allocation_on_delete'
          AND tgrelid = 'public.pembelian_return_allocations'::regclass
    ) THEN
        CREATE TRIGGER trg_release_return_allocation_on_delete
            AFTER DELETE ON public.pembelian_return_allocations
            FOR EACH ROW
            EXECUTE FUNCTION public.trigger_release_return_allocation_on_delete();
    END IF;
END $$;

-- 4. Update trigger_sync_pembelian_to_ledger agar anti-double-deduction
CREATE OR REPLACE FUNCTION public.trigger_sync_pembelian_to_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_nominal NUMERIC;
    v_ket TEXT;
    v_gudang_id UUID;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_nominal := CASE
            WHEN NEW.total_supplier IS NOT NULL AND NEW.total_supplier > 0
                THEN NEW.total_supplier
            ELSE GREATEST(0, COALESCE(NEW.total_sistem, 0) - COALESCE(NEW.potongan_retur, 0))
        END;

        v_gudang_id := NEW.gudang_id;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        END IF;

        IF v_nominal > 0 THEN
            v_ket := 'Pembelian Stok: ' || COALESCE(NEW.supplier_nama, 'Supplier') ||
                     CASE WHEN NEW.nomor_nota IS NOT NULL AND NEW.nomor_nota <> ''
                          THEN ' (Nota: ' || NEW.nomor_nota || ')'
                          ELSE ''
                     END ||
                     CASE WHEN COALESCE(NEW.potongan_retur, 0) > 0
                          THEN ' [Potong Retur: Rp ' || TRIM(TO_CHAR(NEW.potongan_retur, 'FM999,999,999,990')) || ']'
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
        v_nominal := CASE
            WHEN NEW.total_supplier IS NOT NULL AND NEW.total_supplier > 0
                THEN NEW.total_supplier
            ELSE GREATEST(0, COALESCE(NEW.total_sistem, 0) - COALESCE(NEW.potongan_retur, 0))
        END;

        v_gudang_id := NEW.gudang_id;
        IF v_gudang_id IS NULL THEN
            SELECT id INTO v_gudang_id FROM public.gudang WHERE is_default = true LIMIT 1;
        END IF;

        v_ket := 'Pembelian Stok: ' || COALESCE(NEW.supplier_nama, 'Supplier') ||
                 CASE WHEN NEW.nomor_nota IS NOT NULL AND NEW.nomor_nota <> ''
                      THEN ' (Nota: ' || NEW.nomor_nota || ')'
                      ELSE ''
                 END ||
                 CASE WHEN COALESCE(NEW.potongan_retur, 0) > 0
                      THEN ' [Potong Retur: Rp ' || TRIM(TO_CHAR(NEW.potongan_retur, 'FM999,999,999,990')) || ']'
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
$function$;

-- 5. Update get_available_return_items & find_suppliers_for_return_by_barcode
--    (filter voided_at IS NULL + RBAC gudang untuk non-admin/finance)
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
        COALESCE(SUM(pri.qty)::integer, 0) AS qty_returned,
        (pi.qty - COALESCE(SUM(pri.qty)::integer, 0)) AS qty_remaining,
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
    HAVING (pi.qty - COALESCE(SUM(pri.qty)::integer, 0)) > 0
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
        SELECT pembelian_item_id, SUM(qty) AS returned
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

-- 6. Buat RPC proses_return_batch_v2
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

        SELECT (pi.qty - COALESCE(SUM(pri.qty), 0))::int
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

REVOKE ALL ON FUNCTION public.proses_return_batch_v2(uuid, text, jsonb, date, text, uuid, uuid, uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.proses_return_batch_v2(uuid, text, jsonb, date, text, uuid, uuid, uuid, text, boolean) TO authenticated, service_role;

-- 7. Buat RPC get_available_return_credits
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
      AND (v_is_admin_or_finance OR pr.gudang_id = v_user_gudang)
      AND (
          GREATEST(0, pr.nominal_kompensasi - (pr.nominal_terpakai - COALESCE(cur_alloc.nominal, 0))) > 0
          OR COALESCE(cur_alloc.nominal, 0) > 0
      )
    ORDER BY pr.tanggal ASC, pr.created_at ASC;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_available_return_credits(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_available_return_credits(uuid, uuid, uuid) TO authenticated, service_role;

-- 8. Buat RPC settle_pembelian_return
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
            SELECT inventory_id, SUM(qty)::int AS qty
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

REVOKE ALL ON FUNCTION public.settle_pembelian_return(uuid, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.settle_pembelian_return(uuid, text, text, date) TO authenticated, service_role;

-- 9. Buat RPC tambah_pembelian_batch_v3 & update_pembelian_batch_v3 (dengan p_return_allocations)
CREATE OR REPLACE FUNCTION public.tambah_pembelian_batch_v3(
    p_items jsonb,
    p_supplier_id uuid,
    p_tanggal date,
    p_user uuid,
    p_idempotency_key uuid DEFAULT NULL::uuid,
    p_nomor_nota text DEFAULT NULL::text,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_diskon_nominal numeric DEFAULT 0,
    p_diskon_persen numeric DEFAULT 0,
    p_total_supplier numeric DEFAULT NULL::numeric,
    p_return_allocations jsonb DEFAULT '[]'::jsonb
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

    v_alloc JSONB;
    v_alloc_return_id UUID;
    v_alloc_nominal NUMERIC;
    v_total_potongan_retur NUMERIC := 0;
    v_ret_rec RECORD;
    v_new_terpakai NUMERIC;
    v_new_status TEXT;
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
        v_is_admin_or_finance := true;
        v_actor := p_user;
        v_gudang_id := p_gudang_id;
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'p_items harus berupa JSON array non-kosong';
    END IF;

    IF p_return_allocations IS NOT NULL AND jsonb_typeof(p_return_allocations) <> 'array' THEN
        RAISE EXCEPTION 'p_return_allocations harus berupa JSON array';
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

    -- Insert awal dengan total_sistem = 0, total_supplier = NULL, potongan_retur = 0
    -- agar trigger ledger hanya menulis 1 kali pada UPDATE final di akhir transaksi
    INSERT INTO public.pembelian (
        supplier_id, tanggal, created_by, supplier_nama,
        idempotency_key, nomor_nota, gudang_id, total_sistem, total_supplier, potongan_retur
    )
    SELECT
        p_supplier_id,
        p_tanggal,
        v_actor,
        COALESCE((SELECT nama FROM public.supplier WHERE id = p_supplier_id), 'Tanpa Supplier'),
        p_idempotency_key,
        p_nomor_nota,
        v_gudang_id,
        0,
        NULL,
        0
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

    -- Proses potongan saldo retur jika ada
    IF p_return_allocations IS NOT NULL AND jsonb_array_length(p_return_allocations) > 0 THEN
        IF p_supplier_id IS NULL THEN
            RAISE EXCEPTION 'Supplier wajib dipilih untuk memotong saldo retur.';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM (
                SELECT (elem->>'pembelian_return_id')::uuid AS rid
                FROM jsonb_array_elements(p_return_allocations) elem
            ) s
            GROUP BY s.rid
            HAVING COUNT(*) > 1
        ) THEN
            RAISE EXCEPTION 'Duplikasi pembelian_return_id ditemukan dalam p_return_allocations.';
        END IF;

        -- Canonical lock order (ORDER BY id ASC FOR UPDATE) untuk anti-deadlock
        PERFORM 1
        FROM public.pembelian_return pr
        WHERE pr.id IN (
            SELECT (elem->>'pembelian_return_id')::uuid
            FROM jsonb_array_elements(p_return_allocations) elem
        )
        ORDER BY pr.id ASC
        FOR UPDATE;

        FOR v_alloc IN
            SELECT value
            FROM jsonb_array_elements(p_return_allocations) AS t(value)
            ORDER BY (value->>'pembelian_return_id')::uuid ASC
        LOOP
            v_alloc_return_id := (v_alloc->>'pembelian_return_id')::uuid;
            v_alloc_nominal := COALESCE((v_alloc->>'nominal')::numeric, 0);

            IF v_alloc_nominal <= 0 THEN
                RAISE EXCEPTION 'Nominal potongan retur harus > 0.';
            END IF;

            SELECT id, supplier_id, gudang_id, metode_kompensasi, status_kompensasi,
                   nominal_kompensasi, nominal_terpakai
            INTO v_ret_rec
            FROM public.pembelian_return
            WHERE id = v_alloc_return_id;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Dokumen retur % tidak ditemukan.', v_alloc_return_id;
            END IF;

            IF v_ret_rec.supplier_id <> p_supplier_id THEN
                RAISE EXCEPTION 'Dokumen retur bukan milik supplier yang dipilih.';
            END IF;

            IF NOT v_is_admin_or_finance AND v_ret_rec.gudang_id IS DISTINCT FROM v_gudang_id THEN
                RAISE EXCEPTION 'Forbidden: Saldo retur berasal dari cabang lain.';
            END IF;

            IF v_ret_rec.metode_kompensasi <> 'potong_nota' THEN
                RAISE EXCEPTION 'Dokumen retur ini bukan metode Potong Nota Berikutnya.';
            END IF;

            IF v_alloc_nominal > (v_ret_rec.nominal_kompensasi - v_ret_rec.nominal_terpakai) THEN
                RAISE EXCEPTION 'Saldo retur berubah atau tidak mencukupi (tersisa: Rp %, diminta: Rp %). Silakan muat ulang saldo retur.',
                    (v_ret_rec.nominal_kompensasi - v_ret_rec.nominal_terpakai), v_alloc_nominal;
            END IF;

            v_total_potongan_retur := v_total_potongan_retur + v_alloc_nominal;

            INSERT INTO public.pembelian_return_allocations (
                pembelian_id, pembelian_return_id, nominal, created_by
            ) VALUES (
                v_pembelian_id, v_alloc_return_id, v_alloc_nominal, v_actor
            );

            v_new_terpakai := v_ret_rec.nominal_terpakai + v_alloc_nominal;
            v_new_status := CASE
                WHEN v_new_terpakai >= v_ret_rec.nominal_kompensasi THEN 'SELESAI'
                ELSE 'SEBAGIAN'
            END;

            UPDATE public.pembelian_return
            SET nominal_terpakai = v_new_terpakai,
                status_kompensasi = v_new_status,
                settled_at = CASE WHEN v_new_status = 'SELESAI' THEN NOW() ELSE settled_at END,
                settled_by = CASE WHEN v_new_status = 'SELESAI' THEN v_actor ELSE settled_by END,
                settled_tanggal = CASE WHEN v_new_status = 'SELESAI' THEN p_tanggal ELSE settled_tanggal END
            WHERE id = v_alloc_return_id;
        END LOOP;

        IF v_total_potongan_retur > v_total_sistem THEN
            RAISE EXCEPTION 'Total potongan retur (Rp %) melebihi total nota pembelian (Rp %).',
                v_total_potongan_retur, v_total_sistem;
        END IF;
    END IF;

    UPDATE public.pembelian
    SET subtotal_sebelum_diskon = v_subtotal_sebelum_diskon,
        diskon_nominal = v_diskon_global_nominal,
        diskon_persen = v_diskon_global_persen,
        total_diskon_item = v_total_diskon_item,
        total_sistem = v_total_sistem,
        total_supplier = NULLIF(p_total_supplier, 0),
        potongan_retur = v_total_potongan_retur
    WHERE id = v_pembelian_id;

    RETURN v_pembelian_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.tambah_pembelian_batch_v3(jsonb, uuid, date, uuid, uuid, text, uuid, numeric, numeric, numeric, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tambah_pembelian_batch_v3(jsonb, uuid, date, uuid, uuid, text, uuid, numeric, numeric, numeric, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.update_pembelian_batch_v3(
    p_pembelian_id uuid,
    p_items jsonb,
    p_supplier_id uuid,
    p_tanggal date,
    p_user uuid,
    p_nomor_nota text DEFAULT NULL::text,
    p_diskon_nominal numeric DEFAULT 0,
    p_diskon_persen numeric DEFAULT 0,
    p_total_supplier numeric DEFAULT NULL::numeric,
    p_return_allocations jsonb DEFAULT '[]'::jsonb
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

    v_alloc JSONB;
    v_alloc_return_id UUID;
    v_alloc_nominal NUMERIC;
    v_total_potongan_retur NUMERIC := 0;
    v_ret_rec RECORD;
    v_new_terpakai NUMERIC;
    v_new_status TEXT;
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

    IF p_return_allocations IS NOT NULL AND jsonb_typeof(p_return_allocations) <> 'array' THEN
        RAISE EXCEPTION 'p_return_allocations harus berupa JSON array';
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

    -- Lock semua return terkait (alokasi lama + alokasi baru) dalam urutan kanonik
    PERFORM 1
    FROM public.pembelian_return pr
    WHERE pr.id IN (
        SELECT pembelian_return_id FROM public.pembelian_return_allocations WHERE pembelian_id = p_pembelian_id
        UNION
        SELECT (elem->>'pembelian_return_id')::uuid
        FROM jsonb_array_elements(COALESCE(p_return_allocations, '[]'::jsonb)) elem
    )
    ORDER BY pr.id ASC
    FOR UPDATE;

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

    -- Lepas alokasi retur lama (trigger AFTER DELETE otomatis memulihkan nominal_terpakai & status)
    DELETE FROM public.pembelian_return_allocations WHERE pembelian_id = p_pembelian_id;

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

    -- Terapkan alokasi potongan retur baru jika ada
    IF p_return_allocations IS NOT NULL AND jsonb_array_length(p_return_allocations) > 0 THEN
        IF p_supplier_id IS NULL THEN
            RAISE EXCEPTION 'Supplier wajib dipilih untuk memotong saldo retur.';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM (
                SELECT (elem->>'pembelian_return_id')::uuid AS rid
                FROM jsonb_array_elements(p_return_allocations) elem
            ) s
            GROUP BY s.rid
            HAVING COUNT(*) > 1
        ) THEN
            RAISE EXCEPTION 'Duplikasi pembelian_return_id ditemukan dalam p_return_allocations.';
        END IF;

        FOR v_alloc IN
            SELECT value
            FROM jsonb_array_elements(p_return_allocations) AS t(value)
            ORDER BY (value->>'pembelian_return_id')::uuid ASC
        LOOP
            v_alloc_return_id := (v_alloc->>'pembelian_return_id')::uuid;
            v_alloc_nominal := COALESCE((v_alloc->>'nominal')::numeric, 0);

            IF v_alloc_nominal <= 0 THEN
                RAISE EXCEPTION 'Nominal potongan retur harus > 0.';
            END IF;

            SELECT id, supplier_id, gudang_id, metode_kompensasi, status_kompensasi,
                   nominal_kompensasi, nominal_terpakai
            INTO v_ret_rec
            FROM public.pembelian_return
            WHERE id = v_alloc_return_id;

            IF NOT FOUND THEN
                RAISE EXCEPTION 'Dokumen retur % tidak ditemukan.', v_alloc_return_id;
            END IF;

            IF v_ret_rec.supplier_id <> p_supplier_id THEN
                RAISE EXCEPTION 'Dokumen retur bukan milik supplier yang dipilih.';
            END IF;

            IF v_ret_rec.metode_kompensasi <> 'potong_nota' THEN
                RAISE EXCEPTION 'Dokumen retur ini bukan metode Potong Nota Berikutnya.';
            END IF;

            IF v_alloc_nominal > (v_ret_rec.nominal_kompensasi - v_ret_rec.nominal_terpakai) THEN
                RAISE EXCEPTION 'Saldo retur tidak mencukupi (tersisa: Rp %, diminta: Rp %).',
                    (v_ret_rec.nominal_kompensasi - v_ret_rec.nominal_terpakai), v_alloc_nominal;
            END IF;

            v_total_potongan_retur := v_total_potongan_retur + v_alloc_nominal;

            INSERT INTO public.pembelian_return_allocations (
                pembelian_id, pembelian_return_id, nominal, created_by
            ) VALUES (
                p_pembelian_id, v_alloc_return_id, v_alloc_nominal, v_actor
            );

            v_new_terpakai := v_ret_rec.nominal_terpakai + v_alloc_nominal;
            v_new_status := CASE
                WHEN v_new_terpakai >= v_ret_rec.nominal_kompensasi THEN 'SELESAI'
                ELSE 'SEBAGIAN'
            END;

            UPDATE public.pembelian_return
            SET nominal_terpakai = v_new_terpakai,
                status_kompensasi = v_new_status,
                settled_at = CASE WHEN v_new_status = 'SELESAI' THEN NOW() ELSE settled_at END,
                settled_by = CASE WHEN v_new_status = 'SELESAI' THEN v_actor ELSE settled_by END,
                settled_tanggal = CASE WHEN v_new_status = 'SELESAI' THEN p_tanggal ELSE settled_tanggal END
            WHERE id = v_alloc_return_id;
        END LOOP;

        IF v_total_potongan_retur > v_total_sistem THEN
            RAISE EXCEPTION 'Total potongan retur (Rp %) melebihi total nota pembelian (Rp %).',
                v_total_potongan_retur, v_total_sistem;
        END IF;
    END IF;

    UPDATE public.pembelian
    SET subtotal_sebelum_diskon = v_subtotal_sebelum_diskon,
        diskon_nominal = v_diskon_global_nominal,
        diskon_persen = v_diskon_global_persen,
        total_diskon_item = v_total_diskon_item,
        total_sistem = v_total_sistem,
        total_supplier = NULLIF(p_total_supplier, 0),
        potongan_retur = v_total_potongan_retur
    WHERE id = p_pembelian_id;

    RETURN jsonb_build_object('success', true, 'pembelian_id', p_pembelian_id, 'is_deleted', false);
END;
$function$;

REVOKE ALL ON FUNCTION public.update_pembelian_batch_v3(uuid, jsonb, uuid, date, uuid, text, numeric, numeric, numeric, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_pembelian_batch_v3(uuid, jsonb, uuid, date, uuid, text, numeric, numeric, numeric, jsonb) TO authenticated, service_role;

-- 10. Perbarui void_pembelian_return_item (RBAC + multi-gudang inventory_stocks + guard kompensasi)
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

    SELECT pri.pembelian_return_id, pri.inventory_id, pri.qty, pri.harga_final,
           (pri.voided_at IS NOT NULL) AS already_voided
    INTO v_return_id, v_inventory_id, v_qty, v_harga_final, v_already_voided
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

    SELECT * INTO v_ret
    FROM public.pembelian_return
    WHERE id = v_return_id
    FOR UPDATE;

    IF NOT v_is_admin_or_finance AND v_ret.gudang_id IS DISTINCT FROM v_user_gudang THEN
        RAISE EXCEPTION 'Forbidden: Tidak dapat membatalkan retur milik cabang lain.';
    END IF;

    IF v_ret.status_kompensasi = 'SELESAI' OR COALESCE(v_ret.nominal_terpakai, 0) > 0 THEN
        RAISE EXCEPTION 'Item retur tidak dapat di-void karena kompensasi sudah dipakai atau berstatus Selesai.';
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

    -- Kembalikan stok ke gudang terkait (trigger sync_inventory_global_stock otomatis menyinkronkan inventory.stok)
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
