-- ==============================================================================
-- MIGRATION: 20261210130000_pembelian_transfer_integration.sql
-- Tujuan:
--   1. Tambah kolom pembelian_id (nullable FK) + partial index di transfer_stok.
--   2. Buat RPC create_transfer_stok_batch_v2 (8 arg, zero-DROP, zero-overload)
--      dengan validasi p_pembelian_id & gudang asal, serta wrapper 7 arg
--      create_transfer_stok_batch.
--   3. Tambah trigger pengaman (zero-DROP) untuk:
--      - Menolak hapus nota pembelian jika masih ada transfer stok aktif terkait.
--      - Menolak pengurangan qty / hapus item pembelian di bawah total qty
--        transfer stok aktif terkait (termasuk DRAFT), tanpa menghalangi revisi harga.
-- ==============================================================================

-- 1. Skema Tabel & Partial Index
ALTER TABLE public.transfer_stok
    ADD COLUMN IF NOT EXISTS pembelian_id UUID REFERENCES public.pembelian(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_transfer_stok_pembelian_id
    ON public.transfer_stok (pembelian_id)
    WHERE pembelian_id IS NOT NULL;

-- 2. RPC create_transfer_stok_batch_v2 & wrapper create_transfer_stok_batch
CREATE OR REPLACE FUNCTION public.create_transfer_stok_batch_v2(
    p_gudang_asal_id uuid,
    p_gudang_tujuan_id uuid,
    p_kurir_pengirim text DEFAULT NULL::text,
    p_catatan text DEFAULT NULL::text,
    p_items jsonb DEFAULT '[]'::jsonb,
    p_user uuid DEFAULT NULL::uuid,
    p_auto_kirim boolean DEFAULT false,
    p_pembelian_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_uid UUID;
    v_caller UUID;
    v_roles TEXT[];
    v_user_gudang UUID;
    v_pembelian_gudang UUID;
    v_nomor TEXT;
    v_header public.transfer_stok;
    v_item JSONB;
    v_inv_id UUID;
    v_qty_kirim INT;
    v_item_catatan TEXT;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id INTO v_roles, v_user_gudang FROM public.profiles WHERE id = v_uid;
        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'kepala_gudang', 'kepala_cabang', 'staff_gudang']::TEXT[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan membuat transfer stok.';
        END IF;
        IF NOT ('admin' = ANY(v_roles)) THEN
            IF v_user_gudang IS NULL OR p_gudang_asal_id <> v_user_gudang THEN
                RAISE EXCEPTION 'Forbidden: Transfer stok hanya boleh dibuat dari gudang tugas Anda.';
            END IF;
        END IF;
        v_caller := v_uid;
    ELSE
        IF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
            RAISE EXCEPTION 'Unauthorized: Pengguna tidak terautentikasi';
        END IF;
        v_caller := p_user;
    END IF;

    IF p_gudang_asal_id = p_gudang_tujuan_id THEN
        RAISE EXCEPTION 'Gudang asal dan gudang tujuan tidak boleh sama';
    END IF;

    IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
        RAISE EXCEPTION 'Daftar barang transfer tidak boleh kosong';
    END IF;

    IF p_pembelian_id IS NOT NULL THEN
        SELECT gudang_id INTO v_pembelian_gudang
        FROM public.pembelian
        WHERE id = p_pembelian_id;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Transaksi pembelian sumber tidak ditemukan.';
        END IF;

        IF v_pembelian_gudang IS NULL THEN
            SELECT id INTO v_pembelian_gudang
            FROM public.gudang
            WHERE is_default = true
            LIMIT 1;
        END IF;

        IF v_pembelian_gudang IS NOT NULL AND v_pembelian_gudang <> p_gudang_asal_id THEN
            RAISE EXCEPTION 'Gudang asal transfer harus sesuai dengan gudang masuk pembelian.';
        END IF;
    END IF;

    v_nomor := COALESCE(public.generate_nomor_transfer(), 'TRF/' || extract(epoch from now())::bigint::text);

    INSERT INTO public.transfer_stok (
        nomor_transfer, gudang_asal_id, gudang_tujuan_id,
        kurir_pengirim, catatan, status, created_by, pembelian_id
    ) VALUES (
        v_nomor, p_gudang_asal_id, p_gudang_tujuan_id,
        p_kurir_pengirim, p_catatan, 'DRAFT', v_caller, p_pembelian_id
    ) RETURNING * INTO v_header;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
    LOOP
        v_inv_id := (v_item->>'inventory_id')::UUID;
        v_qty_kirim := (v_item->>'qty_kirim')::INT;
        v_item_catatan := v_item->>'catatan';

        IF v_qty_kirim IS NULL OR v_qty_kirim <= 0 THEN
            RAISE EXCEPTION 'Kuantitas kirim harus lebih besar dari 0 untuk item %', v_inv_id;
        END IF;

        INSERT INTO public.transfer_stok_items (
            transfer_id, inventory_id, qty_kirim, qty_terima, catatan
        ) VALUES (
            v_header.id, v_inv_id, v_qty_kirim, 0, v_item_catatan
        );
    END LOOP;

    IF p_auto_kirim THEN
        PERFORM public.kirim_transfer_stok(v_header.id, v_caller);
        SELECT * INTO v_header FROM public.transfer_stok WHERE id = v_header.id;
    END IF;

    RETURN to_jsonb(v_header);
END;
$function$;

REVOKE ALL ON FUNCTION public.create_transfer_stok_batch_v2(uuid, uuid, text, text, jsonb, uuid, boolean, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_transfer_stok_batch_v2(uuid, uuid, text, text, jsonb, uuid, boolean, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_transfer_stok_batch(
    p_gudang_asal_id uuid,
    p_gudang_tujuan_id uuid,
    p_kurir_pengirim text DEFAULT NULL::text,
    p_catatan text DEFAULT NULL::text,
    p_items jsonb DEFAULT '[]'::jsonb,
    p_user uuid DEFAULT NULL::uuid,
    p_auto_kirim boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
BEGIN
    RETURN public.create_transfer_stok_batch_v2(
        p_gudang_asal_id,
        p_gudang_tujuan_id,
        p_kurir_pengirim,
        p_catatan,
        p_items,
        p_user,
        p_auto_kirim,
        NULL::uuid
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_transfer_stok_batch(uuid, uuid, text, text, jsonb, uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_transfer_stok_batch(uuid, uuid, text, text, jsonb, uuid, boolean) TO authenticated, service_role;

-- 3. Trigger Pengaman Hapus Nota & Pengurangan Qty Item Pembelian
CREATE OR REPLACE FUNCTION public.guard_pembelian_delete_with_active_transfers()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.transfer_stok
        WHERE pembelian_id = OLD.id
          AND status NOT IN ('CANCELED', 'REJECTED')
    ) THEN
        RAISE EXCEPTION 'Tidak dapat menghapus transaksi pembelian karena masih memiliki transfer stok aktif terkait. Batalkan transfer terlebih dahulu.';
    END IF;
    RETURN OLD;
END;
$function$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_guard_pembelian_delete_with_active_transfers'
          AND tgrelid = 'public.pembelian'::regclass
    ) THEN
        CREATE TRIGGER trg_guard_pembelian_delete_with_active_transfers
            BEFORE DELETE ON public.pembelian
            FOR EACH ROW
            EXECUTE FUNCTION public.guard_pembelian_delete_with_active_transfers();
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.guard_pembelian_item_qty_against_transfers()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
SET row_security TO 'off'
AS $function$
DECLARE
    v_transferred_qty INTEGER := 0;
    v_new_qty INTEGER := 0;
    v_nama_barang TEXT;
BEGIN
    -- Jika header pembelian sudah tidak ada (dihapus), sudah ditangani trigger BEFORE DELETE pembelian
    IF NOT EXISTS (SELECT 1 FROM public.pembelian WHERE id = OLD.pembelian_id) THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(SUM(tsi.qty_kirim), 0)::INTEGER
    INTO v_transferred_qty
    FROM public.transfer_stok ts
    JOIN public.transfer_stok_items tsi ON tsi.transfer_id = ts.id
    WHERE ts.pembelian_id = OLD.pembelian_id
      AND ts.status NOT IN ('CANCELED', 'REJECTED')
      AND tsi.inventory_id = OLD.inventory_id;

    IF v_transferred_qty <= 0 THEN
        RETURN NULL;
    END IF;

    SELECT COALESCE(SUM(pi.qty), 0)::INTEGER
    INTO v_new_qty
    FROM public.pembelian_items pi
    WHERE pi.pembelian_id = OLD.pembelian_id
      AND pi.inventory_id = OLD.inventory_id;

    IF v_new_qty < v_transferred_qty THEN
        SELECT COALESCE(nama_barang, OLD.nama_barang, OLD.inventory_id::TEXT)
        INTO v_nama_barang
        FROM public.inventory
        WHERE id = OLD.inventory_id;

        RAISE EXCEPTION 'Qty barang "%" (% unit) tidak boleh lebih kecil dari jumlah yang sudah ditransfer (% unit). Batalkan atau sesuaikan transfer terkait terlebih dahulu.',
            COALESCE(v_nama_barang, OLD.nama_barang, OLD.inventory_id::TEXT),
            v_new_qty,
            v_transferred_qty;
    END IF;

    RETURN NULL;
END;
$function$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_guard_pembelian_items_qty_reduce'
          AND tgrelid = 'public.pembelian_items'::regclass
    ) THEN
        CREATE CONSTRAINT TRIGGER trg_guard_pembelian_items_qty_reduce
            AFTER UPDATE OF qty ON public.pembelian_items
            DEFERRABLE INITIALLY DEFERRED
            FOR EACH ROW
            WHEN (NEW.qty < OLD.qty)
            EXECUTE FUNCTION public.guard_pembelian_item_qty_against_transfers();
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_trigger
        WHERE tgname = 'trg_guard_pembelian_items_delete'
          AND tgrelid = 'public.pembelian_items'::regclass
    ) THEN
        CREATE CONSTRAINT TRIGGER trg_guard_pembelian_items_delete
            AFTER DELETE ON public.pembelian_items
            DEFERRABLE INITIALLY DEFERRED
            FOR EACH ROW
            EXECUTE FUNCTION public.guard_pembelian_item_qty_against_transfers();
    END IF;
END $$;
