-- ============================================================
-- Migration: Analytics & Reports Audit Fixes + Optimizations
-- Date: 2026-12-07
-- Non-destructive DDL: No DROP FUNCTION / DROP TABLE / DROP TRIGGER
-- ============================================================

-- 1. Missing Performance Indexes
CREATE INDEX IF NOT EXISTS idx_penjualan_return_tanggal
  ON public.penjualan_return (tanggal DESC);

CREATE INDEX IF NOT EXISTS idx_penjualan_return_gudang_tanggal
  ON public.penjualan_return (gudang_id, tanggal DESC);

CREATE INDEX IF NOT EXISTS idx_penjualan_status_tanggal_gudang
  ON public.penjualan (status, tanggal DESC, gudang_id);

CREATE INDEX IF NOT EXISTS idx_penjualan_status_created_gudang
  ON public.penjualan (status, created_at DESC, gudang_id);

CREATE INDEX IF NOT EXISTS idx_stock_movements_gudang_created
  ON public.stock_movements (gudang_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_adjustments_created_at
  ON public.stock_adjustments (created_at DESC);

-- ============================================================
-- 2. In-Place Security & Accuracy Patches for Existing RPCs
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_sales_report(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 20,
    p_gudang_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
    report_date date, total_sales numeric, total_cash numeric, total_qris numeric,
    total_items bigint, transaction_count bigint, total_count bigint,
    grand_total_sales numeric, grand_total_cash numeric, grand_total_qris numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_uid UUID;
    v_roles TEXT[];
    v_user_gudang UUID;
    v_eff_gudang_id UUID;
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 20)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
BEGIN
    v_uid := auth.uid();
    IF v_uid IS NOT NULL THEN
        SELECT roles, default_gudang_id INTO v_roles, v_user_gudang
        FROM public.profiles WHERE id = v_uid;

        IF v_roles IS NULL OR NOT (v_roles && ARRAY['admin', 'finance', 'kepala_cabang', 'kepala_gudang']::TEXT[]) THEN
            RAISE EXCEPTION 'Forbidden: Peran Anda tidak diizinkan mengakses laporan penjualan.';
        END IF;

        IF NOT (v_roles && ARRAY['admin', 'finance']::TEXT[]) THEN
            IF v_user_gudang IS NULL THEN
                RAISE EXCEPTION 'Forbidden: Akun belum memiliki penugasan cabang (default_gudang_id).';
            END IF;
            IF p_gudang_id IS NOT NULL AND p_gudang_id <> v_user_gudang THEN
                RAISE EXCEPTION 'Forbidden: Tidak dapat melihat laporan penjualan cabang lain.';
            END IF;
            v_eff_gudang_id := v_user_gudang;
        ELSE
            v_eff_gudang_id := p_gudang_id;
        END IF;
    ELSIF current_setting('role', true) <> 'service_role' AND current_user NOT IN ('postgres', 'supabase_admin') THEN
        RAISE EXCEPTION 'Unauthorized: Sesi pengguna tidak ditemukan.';
    ELSE
        v_eff_gudang_id := p_gudang_id;
    END IF;

    RETURN QUERY
    WITH tx_base AS (
        SELECT
            p.id AS penjualan_id,
            p.tanggal,
            COALESCE(p.total, 0) AS tx_net_total,
            GREATEST(0, COALESCE(p.cash_amount, 0) - COALESCE(p.kembalian, 0)) AS tx_cash,
            COALESCE(p.qris_amount, 0) AS tx_qris
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (v_eff_gudang_id IS NULL OR p.gudang_id = v_eff_gudang_id)
    ),
    tx_items_agg AS (
        SELECT
            tb.penjualan_id,
            tb.tanggal,
            tb.tx_net_total,
            tb.tx_cash,
            tb.tx_qris,
            SUM(pi.harga_final * pi.qty) AS tx_gross,
            SUM(pi.harga_final * pi.qty) FILTER (
                WHERE p_category_id IS NULL OR i.id_kategori = p_category_id
            ) AS cat_gross,
            SUM(pi.qty) FILTER (
                WHERE p_category_id IS NULL OR i.id_kategori = p_category_id
            ) AS cat_qty
        FROM tx_base tb
        JOIN public.penjualan_items pi ON pi.penjualan_id = tb.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        GROUP BY tb.penjualan_id, tb.tanggal, tb.tx_net_total, tb.tx_cash, tb.tx_qris
        HAVING p_category_id IS NULL OR COALESCE(SUM(pi.qty) FILTER (WHERE i.id_kategori = p_category_id), 0) > 0
    ),
    tx_allocated AS (
        SELECT
            tia.tanggal,
            tia.penjualan_id,
            COALESCE(tia.cat_qty, 0) AS qty,
            CASE
                WHEN p_category_id IS NULL THEN tia.tx_net_total
                WHEN tia.tx_gross > 0 THEN ROUND(tia.tx_net_total * (COALESCE(tia.cat_gross, 0) / NULLIF(tia.tx_gross, 0)), 2)
                ELSE 0
            END AS alloc_sales,
            CASE
                WHEN p_category_id IS NULL THEN tia.tx_cash
                WHEN tia.tx_gross > 0 THEN ROUND(tia.tx_cash * (COALESCE(tia.cat_gross, 0) / NULLIF(tia.tx_gross, 0)), 2)
                ELSE 0
            END AS alloc_cash,
            CASE
                WHEN p_category_id IS NULL THEN tia.tx_qris
                WHEN tia.tx_gross > 0 THEN ROUND(tia.tx_qris * (COALESCE(tia.cat_gross, 0) / NULLIF(tia.tx_gross, 0)), 2)
                ELSE 0
            END AS alloc_qris
        FROM tx_items_agg tia
    ),
    daily_agg AS (
        SELECT
            ta.tanggal,
            SUM(ta.alloc_sales) AS total_sales,
            SUM(ta.alloc_cash) AS total_cash,
            SUM(ta.alloc_qris) AS total_qris,
            SUM(ta.qty) AS total_items,
            COUNT(ta.penjualan_id) AS transaction_count
        FROM tx_allocated ta
        GROUP BY ta.tanggal
    )
    SELECT
        da.tanggal AS report_date,
        da.total_sales,
        da.total_cash,
        da.total_qris,
        da.total_items::BIGINT,
        da.transaction_count::BIGINT,
        COUNT(*) OVER()::BIGINT AS total_count,
        SUM(da.total_sales) OVER()::NUMERIC AS grand_total_sales,
        SUM(da.total_cash) OVER()::NUMERIC AS grand_total_cash,
        SUM(da.total_qris) OVER()::NUMERIC AS grand_total_qris
    FROM daily_agg da
    ORDER BY da.tanggal DESC
    LIMIT v_limit OFFSET v_offset;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_profit_report(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 20,
    p_gudang_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
    report_date date, total_modal numeric, total_penjualan numeric,
    total_profit numeric, margin_percentage numeric, total_count bigint,
    grand_total_modal numeric, grand_total_penjualan numeric, grand_total_profit numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 20)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan profit hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    WITH tx_gross AS (
        SELECT
            pi.penjualan_id,
            SUM(pi.harga_final * pi.qty) AS gross_total
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.penjualan_id
    ),
    filtered_items AS (
        SELECT
            p.tanggal,
            pi.cost_at_sale * pi.qty AS item_cogs,
            CASE
                WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                ELSE pi.harga_final * pi.qty
            END AS item_revenue
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        JOIN tx_gross tg ON tg.penjualan_id = p.id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
    ),
    daily_profit AS (
        SELECT
            fi.tanggal,
            ROUND(SUM(fi.item_cogs), 2) AS total_modal,
            ROUND(SUM(fi.item_revenue), 2) AS total_penjualan,
            ROUND(SUM(fi.item_revenue) - SUM(fi.item_cogs), 2) AS total_profit,
            CASE
                WHEN SUM(fi.item_revenue) > 0
                THEN ROUND(((SUM(fi.item_revenue) - SUM(fi.item_cogs)) / SUM(fi.item_revenue)) * 100, 2)
                ELSE 0
            END AS margin_percentage
        FROM filtered_items fi
        GROUP BY fi.tanggal
    )
    SELECT
        dp.tanggal AS report_date,
        dp.total_modal,
        dp.total_penjualan,
        dp.total_profit,
        dp.margin_percentage,
        COUNT(*) OVER()::BIGINT AS total_count,
        SUM(dp.total_modal) OVER()::NUMERIC AS grand_total_modal,
        SUM(dp.total_penjualan) OVER()::NUMERIC AS grand_total_penjualan,
        SUM(dp.total_profit) OVER()::NUMERIC AS grand_total_profit
    FROM daily_profit dp
    ORDER BY dp.tanggal DESC
    LIMIT v_limit OFFSET v_offset;
END;
$function$;

CREATE OR REPLACE FUNCTION public.export_sales_report(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
    report_date date, total_sales numeric, total_cash numeric,
    total_qris numeric, total_items bigint, transaction_count bigint
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Ekspor laporan penjualan hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        r.report_date, r.total_sales, r.total_cash, r.total_qris, r.total_items, r.transaction_count
    FROM public.get_sales_report(p_start_date, p_end_date, p_category_id, 1, 1000, NULL) r;
END;
$function$;

CREATE OR REPLACE FUNCTION public.export_profit_report(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(
    report_date date, total_modal numeric, total_penjualan numeric,
    total_profit numeric, margin_percentage numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Ekspor laporan profit hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        r.report_date, r.total_modal, r.total_penjualan, r.total_profit, r.margin_percentage
    FROM public.get_profit_report(p_start_date, p_end_date, p_category_id, 1, 1000, NULL) r;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_selling_items(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid,
    p_limit integer DEFAULT 10
)
RETURNS TABLE(
    inventory_id uuid, nama_barang text, total_qty bigint,
    total_sales numeric, total_profit numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan top items hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        pi.inventory_id,
        MAX(i.nama_barang) AS nama_barang,
        SUM(pi.qty)::BIGINT AS total_qty,
        SUM(pi.harga_final * pi.qty) AS total_sales,
        SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) AS total_profit
    FROM public.penjualan_items pi
    JOIN public.penjualan p ON p.id = pi.penjualan_id
    JOIN public.inventory i ON i.id = pi.inventory_id
    WHERE p.status IN ('paid', 'completed')
      AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
      AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
    GROUP BY pi.inventory_id
    ORDER BY total_qty DESC
    LIMIT LEAST(100, GREATEST(1, COALESCE(p_limit, 10)));
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_atv(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(avg_transaction_value numeric, items_per_ticket numeric)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    WITH tx AS (
        SELECT p.id, p.total
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.created_at >= p_start_date)
          AND (p_end_date IS NULL OR p.created_at <= p_end_date)
    ),
    items AS (
        SELECT COALESCE(SUM(pi.qty), 0)::NUMERIC AS total_qty
        FROM public.penjualan_items pi
        JOIN tx ON tx.id = pi.penjualan_id
    )
    SELECT
        COALESCE(ROUND(AVG(tx.total), 2), 0)::NUMERIC AS avg_transaction_value,
        CASE
            WHEN COUNT(tx.id) > 0 THEN ROUND((SELECT total_qty FROM items) / COUNT(tx.id), 2)
            ELSE 0
        END::NUMERIC AS items_per_ticket
    FROM tx;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_payment_methods(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(total_cash numeric, total_qris numeric, transaction_count bigint)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        COALESCE(SUM(GREATEST(0, COALESCE(p.cash_amount, 0) - COALESCE(p.kembalian, 0))), 0)::NUMERIC AS total_cash,
        COALESCE(SUM(COALESCE(p.qris_amount, 0)), 0)::NUMERIC AS total_qris,
        COUNT(p.id)::BIGINT AS transaction_count
    FROM public.penjualan p
    WHERE p.status IN ('paid', 'completed')
      AND (p_start_date IS NULL OR p.created_at >= p_start_date)
      AND (p_end_date IS NULL OR p.created_at <= p_end_date);
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_busiest_hours(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(hour_of_day integer, transaction_count bigint, total_revenue numeric)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::INTEGER AS hour_of_day,
        COUNT(p.id)::BIGINT AS transaction_count,
        SUM(p.total) AS total_revenue
    FROM public.penjualan p
    WHERE p.status IN ('paid', 'completed')
      AND (p_start_date IS NULL OR p.created_at >= p_start_date)
      AND (p_end_date IS NULL OR p.created_at <= p_end_date)
    GROUP BY EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')
    ORDER BY hour_of_day ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_categories(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(category_name text, total_revenue numeric, total_items bigint)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        COALESCE(k.nama, 'Uncategorized') AS category_name,
        SUM(pi.harga_final * pi.qty) AS total_revenue,
        SUM(pi.qty)::BIGINT AS total_items
    FROM public.penjualan_items pi
    JOIN public.penjualan p ON p.id = pi.penjualan_id
    JOIN public.inventory i ON i.id = pi.inventory_id
    LEFT JOIN public.kategori k ON k.id = i.id_kategori
    WHERE p.status IN ('paid', 'completed')
      AND (p_start_date IS NULL OR p.created_at >= p_start_date)
      AND (p_end_date IS NULL OR p.created_at <= p_end_date)
    GROUP BY k.id, k.nama
    ORDER BY total_revenue DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_profitability(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(inventory_id uuid, nama_barang text, total_sold bigint, total_profit numeric, profit_margin numeric)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        i.id AS inventory_id,
        i.nama_barang,
        SUM(pi.qty)::BIGINT AS total_sold,
        SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) AS total_profit,
        CASE
            WHEN SUM(pi.harga_final * pi.qty) > 0
            THEN ROUND((SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) / SUM(pi.harga_final * pi.qty)) * 100, 2)
            ELSE 0
        END AS profit_margin
    FROM public.penjualan_items pi
    JOIN public.penjualan p ON p.id = pi.penjualan_id
    JOIN public.inventory i ON i.id = pi.inventory_id
    WHERE p.status IN ('paid', 'completed')
      AND (p_start_date IS NULL OR p.created_at >= p_start_date)
      AND (p_end_date IS NULL OR p.created_at <= p_end_date)
    GROUP BY i.id, i.nama_barang
    HAVING SUM(pi.qty) > 0
    ORDER BY total_profit DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_sales_trend(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_group_by text DEFAULT 'hour'::text
)
RETURNS TABLE(label_waktu text, transaction_count bigint, total_revenue numeric)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik hanya untuk Admin atau Finance';
    END IF;

    IF p_group_by = 'day' THEN
        RETURN QUERY
        SELECT
            TRIM(to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'Day')) AS label_waktu,
            COUNT(p.id)::BIGINT AS transaction_count,
            SUM(p.total) AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.created_at >= p_start_date)
          AND (p_end_date IS NULL OR p.created_at <= p_end_date)
        GROUP BY EXTRACT(ISODOW FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'),
                 TRIM(to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'Day'))
        ORDER BY EXTRACT(ISODOW FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta') ASC;
    ELSIF p_group_by = 'date' THEN
        RETURN QUERY
        SELECT
            to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS label_waktu,
            COUNT(p.id)::BIGINT AS transaction_count,
            SUM(p.total) AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.created_at >= p_start_date)
          AND (p_end_date IS NULL OR p.created_at <= p_end_date)
        GROUP BY to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')
        ORDER BY to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') ASC;
    ELSE
        RETURN QUERY
        SELECT
            LPAD(EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::TEXT, 2, '0') || ':00' AS label_waktu,
            COUNT(p.id)::BIGINT AS transaction_count,
            SUM(p.total) AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.created_at >= p_start_date)
          AND (p_end_date IS NULL OR p.created_at <= p_end_date)
        GROUP BY EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')
        ORDER BY EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta') ASC;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_stock_velocity(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS TABLE(inventory_id uuid, nama_barang text, total_sold bigint, sales_velocity numeric, current_stock integer)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_days NUMERIC;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik hanya untuk Admin atau Finance';
    END IF;

    IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL THEN
        v_days := GREATEST(1.0, EXTRACT(EPOCH FROM (p_end_date - p_start_date)) / 86400.0);
    ELSE
        SELECT GREATEST(1.0, EXTRACT(EPOCH FROM (NOW() - COALESCE(MIN(p.created_at), NOW()))) / 86400.0)
        INTO v_days
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed');
    END IF;

    RETURN QUERY
    SELECT
        i.id AS inventory_id,
        i.nama_barang,
        SUM(pi.qty)::BIGINT AS total_sold,
        ROUND((SUM(pi.qty) / v_days)::NUMERIC, 2) AS sales_velocity,
        i.stok AS current_stock
    FROM public.inventory i
    JOIN public.penjualan_items pi ON pi.inventory_id = i.id
    JOIN public.penjualan p ON p.id = pi.penjualan_id
    WHERE p.status IN ('paid', 'completed')
      AND (p_start_date IS NULL OR p.created_at >= p_start_date)
      AND (p_end_date IS NULL OR p.created_at <= p_end_date)
    GROUP BY i.id, i.nama_barang, i.stok
    HAVING SUM(pi.qty) > 0
    ORDER BY sales_velocity DESC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_returns(
    p_start_date timestamp with time zone DEFAULT NULL::timestamp with time zone,
    p_end_date timestamp with time zone DEFAULT NULL::timestamp with time zone
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_total_revenue_returned NUMERIC;
    v_total_transactions INTEGER;
    v_top_items JSONB;
    v_reasons JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik retur hanya untuk Admin atau Finance';
    END IF;

    SELECT
        COALESCE(SUM(pri.harga_final * pri.qty), 0),
        COUNT(DISTINCT pr.id)
    INTO v_total_revenue_returned, v_total_transactions
    FROM public.penjualan_return pr
    JOIN public.penjualan_return_items pri ON pr.id = pri.penjualan_return_id
    WHERE (p_start_date IS NULL OR pr.tanggal >= (p_start_date AT TIME ZONE 'Asia/Jakarta')::date)
      AND (p_end_date IS NULL OR pr.tanggal <= (p_end_date AT TIME ZONE 'Asia/Jakarta')::date);

    SELECT COALESCE(jsonb_agg(item_agg), '[]'::jsonb)
    INTO v_top_items
    FROM (
        SELECT
            pri.inventory_id,
            pri.nama_barang,
            SUM(pri.qty)::integer AS total_qty,
            SUM(pri.harga_final * pri.qty)::numeric AS total_value
        FROM public.penjualan_return pr
        JOIN public.penjualan_return_items pri ON pr.id = pri.penjualan_return_id
        WHERE (p_start_date IS NULL OR pr.tanggal >= (p_start_date AT TIME ZONE 'Asia/Jakarta')::date)
          AND (p_end_date IS NULL OR pr.tanggal <= (p_end_date AT TIME ZONE 'Asia/Jakarta')::date)
        GROUP BY pri.inventory_id, pri.nama_barang
        ORDER BY total_qty DESC, total_value DESC
        LIMIT 10
    ) item_agg;

    SELECT COALESCE(jsonb_agg(reason_agg), '[]'::jsonb)
    INTO v_reasons
    FROM (
        SELECT
            COALESCE(NULLIF(TRIM(pr.note), ''), 'Tanpa Alasan') AS reason,
            COUNT(DISTINCT pr.id)::integer AS count
        FROM public.penjualan_return pr
        WHERE (p_start_date IS NULL OR pr.tanggal >= (p_start_date AT TIME ZONE 'Asia/Jakarta')::date)
          AND (p_end_date IS NULL OR pr.tanggal <= (p_end_date AT TIME ZONE 'Asia/Jakarta')::date)
        GROUP BY COALESCE(NULLIF(TRIM(pr.note), ''), 'Tanpa Alasan')
        ORDER BY count DESC
    ) reason_agg;

    RETURN jsonb_build_object(
        'kpi', jsonb_build_object(
            'total_revenue_returned', COALESCE(v_total_revenue_returned, 0),
            'total_transactions', COALESCE(v_total_transactions, 0)
        ),
        'top_items', v_top_items,
        'reasons', v_reasons
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_dashboard_summary(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_categories JSONB;
    v_payments JSONB;
    v_stock_velocity JSONB;
    v_profitability JSONB;
    v_atv JSONB;
    v_start TIMESTAMPTZ;
    v_end TIMESTAMPTZ;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Dasbor analitik hanya untuk Admin atau Finance';
    END IF;

    v_start := CASE WHEN p_start_date IS NOT NULL THEN (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta') ELSE NULL END;
    v_end := CASE WHEN p_end_date IS NOT NULL THEN (((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta') - INTERVAL '1 microsecond') ELSE NULL END;

    SELECT jsonb_agg(row_to_json(t)) INTO v_categories
    FROM (SELECT * FROM public.get_analytics_categories(v_start, v_end)) t;

    SELECT row_to_json(t)::JSONB INTO v_payments
    FROM (SELECT * FROM public.get_analytics_payment_methods(v_start, v_end)) t;

    SELECT jsonb_agg(row_to_json(t)) INTO v_stock_velocity
    FROM (SELECT * FROM public.get_analytics_stock_velocity(v_start, v_end) LIMIT 100) t;

    SELECT jsonb_agg(row_to_json(t)) INTO v_profitability
    FROM (SELECT * FROM public.get_analytics_profitability(v_start, v_end) LIMIT 5) t;

    SELECT row_to_json(t)::JSONB INTO v_atv
    FROM (SELECT * FROM public.get_analytics_atv(v_start, v_end)) t;

    RETURN jsonb_build_object(
        'busiest_hours', '[]'::jsonb,
        'categories', COALESCE(v_categories, '[]'::jsonb),
        'payments', COALESCE(v_payments, '{}'::jsonb),
        'stock_velocity', COALESCE(v_stock_velocity, '[]'::jsonb),
        'profitability', COALESCE(v_profitability, '[]'::jsonb),
        'atv', COALESCE(v_atv, '{}'::jsonb)
    );
END;
$function$;

-- ============================================================
-- 3. New Optimized v2 / Paginated RPCs (WIB -> UTC, Multi-Gudang, RBAC)
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_analytics_dashboard_v2(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_gudang_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_start_utc TIMESTAMP;
    v_end_utc TIMESTAMP;
    v_days NUMERIC;
    v_categories JSONB;
    v_payments JSONB;
    v_atv JSONB;
    v_top_profit_item JSONB;
    v_fast_moving JSONB;
    v_slow_moving JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Dasbor analitik hanya untuk Admin atau Finance';
    END IF;

    v_start_utc := CASE
        WHEN p_start_date IS NOT NULL
        THEN (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
        ELSE NULL
    END;
    v_end_utc := CASE
        WHEN p_end_date IS NOT NULL
        THEN ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
        ELSE NULL
    END;

    IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL THEN
        v_days := GREATEST(1.0, (p_end_date - p_start_date + 1)::NUMERIC);
    ELSE
        SELECT GREATEST(
            1.0,
            EXTRACT(EPOCH FROM (NOW() - COALESCE(MIN(p.created_at), NOW()))) / 86400.0
        )
        INTO v_days
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id);
    END IF;

    -- 1. Payments & ATV (no fan-out)
    WITH tx AS (
        SELECT
            p.id,
            COALESCE(p.total, 0) AS total,
            GREATEST(0, COALESCE(p.cash_amount, 0) - COALESCE(p.kembalian, 0)) AS net_cash,
            COALESCE(p.qris_amount, 0) AS qris_amount
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (v_start_utc IS NULL OR p.created_at >= v_start_utc)
          AND (v_end_utc IS NULL OR p.created_at < v_end_utc)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
    ),
    tx_items AS (
        SELECT COALESCE(SUM(pi.qty), 0)::NUMERIC AS total_qty
        FROM public.penjualan_items pi
        JOIN tx ON tx.id = pi.penjualan_id
    )
    SELECT
        jsonb_build_object(
            'total_cash', COALESCE(SUM(tx.net_cash), 0),
            'total_qris', COALESCE(SUM(tx.qris_amount), 0),
            'transaction_count', COUNT(tx.id)
        ),
        jsonb_build_object(
            'avg_transaction_value', COALESCE(ROUND(AVG(tx.total), 2), 0),
            'items_per_ticket', CASE
                WHEN COUNT(tx.id) > 0 THEN ROUND((SELECT total_qty FROM tx_items) / COUNT(tx.id), 2)
                ELSE 0
            END
        )
    INTO v_payments, v_atv
    FROM tx;

    -- 2. Categories
    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb)
    INTO v_categories
    FROM (
        SELECT
            COALESCE(k.nama, 'Uncategorized') AS category_name,
            SUM(pi.harga_final * pi.qty) AS total_revenue,
            SUM(pi.qty)::BIGINT AS total_items
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        WHERE p.status IN ('paid', 'completed')
          AND (v_start_utc IS NULL OR p.created_at >= v_start_utc)
          AND (v_end_utc IS NULL OR p.created_at < v_end_utc)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY k.id, k.nama
        ORDER BY total_revenue DESC
    ) t;

    -- 3. Top Profit Item (single highest total_profit item)
    SELECT row_to_json(t)::JSONB
    INTO v_top_profit_item
    FROM (
        SELECT
            i.id AS inventory_id,
            i.nama_barang,
            SUM(pi.qty)::BIGINT AS total_sold,
            SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) AS total_profit,
            CASE
                WHEN SUM(pi.harga_final * pi.qty) > 0
                THEN ROUND((SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) / SUM(pi.harga_final * pi.qty)) * 100, 2)
                ELSE 0
            END AS profit_margin
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        WHERE p.status IN ('paid', 'completed')
          AND (v_start_utc IS NULL OR p.created_at >= v_start_utc)
          AND (v_end_utc IS NULL OR p.created_at < v_end_utc)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY i.id, i.nama_barang
        HAVING SUM(pi.qty) > 0
        ORDER BY total_profit DESC
        LIMIT 1
    ) t;

    -- 4. Fast Moving & Slow Moving (disjoint, includes dead stock with current_stock > 0)
    WITH sales_agg AS (
        SELECT
            pi.inventory_id,
            SUM(pi.qty)::BIGINT AS total_sold
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (v_start_utc IS NULL OR p.created_at >= v_start_utc)
          AND (v_end_utc IS NULL OR p.created_at < v_end_utc)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.inventory_id
    ),
    stock_base AS (
        SELECT
            i.id AS inventory_id,
            i.nama_barang,
            COALESCE(sa.total_sold, 0)::BIGINT AS total_sold,
            ROUND((COALESCE(sa.total_sold, 0) / v_days)::NUMERIC, 2) AS sales_velocity,
            CASE
                WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0)
                ELSE COALESCE(i.stok, 0)
            END::INTEGER AS current_stock
        FROM public.inventory i
        LEFT JOIN sales_agg sa ON sa.inventory_id = i.id
        LEFT JOIN public.inventory_stocks s
          ON p_gudang_id IS NOT NULL
         AND s.inventory_id = i.id
         AND s.gudang_id = p_gudang_id
        WHERE i.is_discontinued = false
    ),
    fast AS (
        SELECT
            sb.inventory_id, sb.nama_barang, sb.total_sold, sb.sales_velocity, sb.current_stock
        FROM stock_base sb
        WHERE sb.total_sold > 0
        ORDER BY sb.sales_velocity DESC, sb.total_sold DESC, sb.nama_barang ASC
        LIMIT 10
    ),
    slow AS (
        SELECT
            sb.inventory_id, sb.nama_barang, sb.total_sold, sb.sales_velocity, sb.current_stock
        FROM stock_base sb
        WHERE sb.current_stock > 0
          AND NOT EXISTS (SELECT 1 FROM fast f WHERE f.inventory_id = sb.inventory_id)
        ORDER BY sb.total_sold ASC, sb.sales_velocity ASC, sb.current_stock DESC, sb.nama_barang ASC
        LIMIT 10
    )
    SELECT
        COALESCE((SELECT jsonb_agg(row_to_json(fast)) FROM fast), '[]'::jsonb),
        COALESCE((SELECT jsonb_agg(row_to_json(slow)) FROM slow), '[]'::jsonb)
    INTO v_fast_moving, v_slow_moving;

    RETURN jsonb_build_object(
        'categories', COALESCE(v_categories, '[]'::jsonb),
        'payments', COALESCE(v_payments, '{"total_cash":0,"total_qris":0,"transaction_count":0}'::jsonb),
        'atv', COALESCE(v_atv, '{"avg_transaction_value":0,"items_per_ticket":0}'::jsonb),
        'top_profit_item', v_top_profit_item,
        'fast_moving', v_fast_moving,
        'slow_moving', v_slow_moving
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_sales_trend_v2(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_group_by text DEFAULT 'hour'::text,
    p_gudang_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(label_waktu text, transaction_count bigint, total_revenue numeric)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_start_utc TIMESTAMP;
    v_end_utc TIMESTAMP;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Tren penjualan hanya untuk Admin atau Finance';
    END IF;

    v_start_utc := CASE
        WHEN p_start_date IS NOT NULL
        THEN (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
        ELSE NULL
    END;
    v_end_utc := CASE
        WHEN p_end_date IS NOT NULL
        THEN ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
        ELSE NULL
    END;

    IF p_group_by = 'day' THEN
        RETURN QUERY
        SELECT
            TRIM(to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'Day')) AS label_waktu,
            COUNT(p.id)::BIGINT AS transaction_count,
            SUM(p.total) AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (v_start_utc IS NULL OR p.created_at >= v_start_utc)
          AND (v_end_utc IS NULL OR p.created_at < v_end_utc)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY EXTRACT(ISODOW FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta'),
                 TRIM(to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'Day'))
        ORDER BY EXTRACT(ISODOW FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta') ASC;
    ELSIF p_group_by = 'date' THEN
        RETURN QUERY
        SELECT
            to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') AS label_waktu,
            COUNT(p.id)::BIGINT AS transaction_count,
            SUM(p.total) AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (v_start_utc IS NULL OR p.created_at >= v_start_utc)
          AND (v_end_utc IS NULL OR p.created_at < v_end_utc)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD')
        ORDER BY to_char(p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD') ASC;
    ELSE
        RETURN QUERY
        SELECT
            LPAD(EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::TEXT, 2, '0') || ':00' AS label_waktu,
            COUNT(p.id)::BIGINT AS transaction_count,
            SUM(p.total) AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (v_start_utc IS NULL OR p.created_at >= v_start_utc)
          AND (v_end_utc IS NULL OR p.created_at < v_end_utc)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')
        ORDER BY EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta') ASC;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_analytics_returns_v2(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_gudang_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_total_revenue_returned NUMERIC;
    v_total_transactions INTEGER;
    v_top_items JSONB;
    v_reasons JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan retur hanya untuk Admin atau Finance';
    END IF;

    SELECT
        COALESCE(SUM(pri.harga_final * pri.qty), 0),
        COUNT(DISTINCT pr.id)
    INTO v_total_revenue_returned, v_total_transactions
    FROM public.penjualan_return pr
    JOIN public.penjualan_return_items pri ON pr.id = pri.penjualan_return_id
    WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id);

    SELECT COALESCE(jsonb_agg(item_agg), '[]'::jsonb)
    INTO v_top_items
    FROM (
        SELECT
            pri.inventory_id,
            pri.nama_barang,
            SUM(pri.qty)::integer AS total_qty,
            SUM(pri.harga_final * pri.qty)::numeric AS total_value
        FROM public.penjualan_return pr
        JOIN public.penjualan_return_items pri ON pr.id = pri.penjualan_return_id
        WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
        GROUP BY pri.inventory_id, pri.nama_barang
        ORDER BY total_qty DESC, total_value DESC
        LIMIT 10
    ) item_agg;

    SELECT COALESCE(jsonb_agg(reason_agg), '[]'::jsonb)
    INTO v_reasons
    FROM (
        SELECT
            COALESCE(NULLIF(TRIM(pr.note), ''), 'Tanpa Alasan') AS reason,
            COUNT(DISTINCT pr.id)::integer AS count
        FROM public.penjualan_return pr
        WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
        GROUP BY COALESCE(NULLIF(TRIM(pr.note), ''), 'Tanpa Alasan')
        ORDER BY count DESC
    ) reason_agg;

    RETURN jsonb_build_object(
        'kpi', jsonb_build_object(
            'total_revenue_returned', COALESCE(v_total_revenue_returned, 0),
            'total_transactions', COALESCE(v_total_transactions, 0)
        ),
        'top_items', v_top_items,
        'reasons', v_reasons
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_top_selling_items_v2(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_sort_by text DEFAULT 'qty'::text,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 50
)
RETURNS TABLE(
    inventory_id uuid, barcode text, nama_barang text, kategori text,
    total_qty bigint, total_sales numeric, total_profit numeric, total_count bigint
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 50)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
    v_sort TEXT := CASE WHEN LOWER(COALESCE(p_sort_by, 'qty')) = 'profit' THEN 'profit' ELSE 'qty' END;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan top items hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    WITH agg AS (
        SELECT
            i.id AS inventory_id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            COALESCE(k.nama, '-') AS kategori,
            SUM(pi.qty)::BIGINT AS total_qty,
            SUM(pi.harga_final * pi.qty) AS total_sales,
            SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) AS total_profit
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY i.id, i.kode_barcode, i.nama_barang, k.nama
    )
    SELECT
        a.inventory_id,
        a.barcode,
        a.nama_barang,
        a.kategori,
        a.total_qty,
        a.total_sales,
        a.total_profit,
        COUNT(*) OVER()::BIGINT AS total_count
    FROM agg a
    ORDER BY
        CASE WHEN v_sort = 'profit' THEN a.total_profit ELSE a.total_qty::NUMERIC END DESC,
        a.total_qty DESC,
        a.nama_barang ASC
    LIMIT v_limit OFFSET v_offset;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_stock_mutations_paginated(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 50
)
RETURNS TABLE(
    id uuid, inventory_id uuid, barcode text, nama_barang text,
    gudang_nama text, tipe text, direction text, qty integer,
    qty_mutation integer, referensi text, created_at timestamp without time zone
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 50)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
    v_start_utc TIMESTAMP;
    v_end_utc TIMESTAMP;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan mutasi stok hanya untuk Admin atau Finance';
    END IF;

    v_start_utc := CASE
        WHEN p_start_date IS NOT NULL
        THEN (p_start_date::timestamp AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
        ELSE NULL
    END;
    v_end_utc := CASE
        WHEN p_end_date IS NOT NULL
        THEN ((p_end_date + 1)::timestamp AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
        ELSE NULL
    END;

    RETURN QUERY
    SELECT
        sm.id,
        sm.inventory_id,
        COALESCE(i.kode_barcode, '') AS barcode,
        COALESCE(i.nama_barang, '') AS nama_barang,
        COALESCE(g.nama, '-') AS gudang_nama,
        sm.tipe,
        CASE
            WHEN UPPER(COALESCE(sm.tipe, '')) = 'IN' THEN 'in'
            WHEN UPPER(COALESCE(sm.tipe, '')) = 'OUT' THEN 'out'
            WHEN UPPER(COALESCE(sm.tipe, '')) = 'ADJUSTMENT' THEN
                CASE
                    WHEN adj.adjustment_type = 'increase' THEN 'in'
                    WHEN adj.adjustment_type = 'decrease' THEN 'out'
                    WHEN LOWER(COALESCE(sm.referensi, '')) ~ '(penggabungan|masuk|increase|tambah)' THEN 'in'
                    ELSE 'out'
                END
            ELSE 'out'
        END AS direction,
        ABS(COALESCE(sm.qty, 0))::INTEGER AS qty,
        CASE
            WHEN UPPER(COALESCE(sm.tipe, '')) = 'IN'
              OR (UPPER(COALESCE(sm.tipe, '')) = 'ADJUSTMENT' AND (
                    adj.adjustment_type = 'increase'
                    OR LOWER(COALESCE(sm.referensi, '')) ~ '(penggabungan|masuk|increase|tambah)'
                  ))
            THEN ABS(COALESCE(sm.qty, 0))
            ELSE -ABS(COALESCE(sm.qty, 0))
        END::INTEGER AS qty_mutation,
        CASE
            WHEN adj.reason IS NOT NULL THEN
                'Stok Opname (' || CASE adj.reason
                    WHEN 'salah_input' THEN 'Kesalahan Input'
                    WHEN 'rusak' THEN 'Barang Rusak'
                    WHEN 'hilang' THEN 'Barang Hilang'
                    WHEN 'kadaluarsa' THEN 'Kadaluarsa'
                    WHEN 'salah_hitung' THEN 'Kesalahan Hitung'
                    ELSE INITCAP(REPLACE(adj.reason, '_', ' '))
                END || ')'
            ELSE COALESCE(sm.referensi, '-')
        END AS referensi,
        sm.created_at
    FROM public.stock_movements sm
    LEFT JOIN public.inventory i ON i.id = sm.inventory_id
    LEFT JOIN public.gudang g ON g.id = sm.gudang_id
    LEFT JOIN public.stock_opname so ON so.id::text = sm.referensi
    LEFT JOIN LATERAL (
        SELECT sa.adjustment_type, sa.reason
        FROM public.stock_opname_items soi
        JOIN public.stock_adjustments sa ON sa.stock_opname_item_id = soi.id
        WHERE so.id IS NOT NULL
          AND soi.stock_opname_id = so.id
          AND soi.inventory_id = sm.inventory_id
        LIMIT 1
    ) adj ON true
    WHERE (v_start_utc IS NULL OR sm.created_at >= v_start_utc)
      AND (v_end_utc IS NULL OR sm.created_at < v_end_utc)
      AND (p_gudang_id IS NULL OR sm.gudang_id = p_gudang_id)
    ORDER BY sm.created_at DESC, sm.id DESC
    LIMIT (v_limit + 1) OFFSET v_offset;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_inventory_value_paginated(
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 50
)
RETURNS TABLE(
    id uuid, barcode text, nama_barang text, kategori text,
    stok integer, harga_beli numeric, harga_jual numeric, total_value numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 50)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan nilai inventaris hanya untuk Admin atau Finance';
    END IF;

    IF p_gudang_id IS NOT NULL THEN
        RETURN QUERY
        SELECT
            i.id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            COALESCE(k.nama, '-') AS kategori,
            COALESCE(s.stok, 0)::INTEGER AS stok,
            COALESCE(i.harga_beli_terakhir, 0)::NUMERIC AS harga_beli,
            COALESCE(i.harga_jual, 0)::NUMERIC AS harga_jual,
            (COALESCE(s.stok, 0) * COALESCE(i.harga_beli_terakhir, 0))::NUMERIC AS total_value
        FROM public.inventory_stocks s
        JOIN public.inventory i ON i.id = s.inventory_id
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        WHERE s.gudang_id = p_gudang_id
          AND i.is_discontinued = false
        ORDER BY i.nama_barang ASC, i.id ASC
        LIMIT (v_limit + 1) OFFSET v_offset;
    ELSE
        RETURN QUERY
        SELECT
            i.id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            COALESCE(k.nama, '-') AS kategori,
            COALESCE(i.stok, 0)::INTEGER AS stok,
            COALESCE(i.harga_beli_terakhir, 0)::NUMERIC AS harga_beli,
            COALESCE(i.harga_jual, 0)::NUMERIC AS harga_jual,
            (COALESCE(i.stok, 0) * COALESCE(i.harga_beli_terakhir, 0))::NUMERIC AS total_value
        FROM public.inventory i
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        WHERE i.is_discontinued = false
        ORDER BY i.nama_barang ASC, i.id ASC
        LIMIT (v_limit + 1) OFFSET v_offset;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_returns_export_paginated(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 1000
)
RETURNS TABLE(
    return_id uuid, tanggal date, gudang_nama text, nama_barang text,
    qty integer, harga_final numeric, total_value numeric,
    reason text, created_at timestamp without time zone
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 1000)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Ekspor retur hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    SELECT
        pr.id AS return_id,
        pr.tanggal,
        COALESCE(g.nama, '-') AS gudang_nama,
        pri.nama_barang,
        pri.qty,
        pri.harga_final,
        (pri.harga_final * pri.qty)::NUMERIC AS total_value,
        COALESCE(NULLIF(TRIM(pr.note), ''), 'Tanpa Alasan') AS reason,
        pr.created_at
    FROM public.penjualan_return pr
    JOIN public.penjualan_return_items pri ON pri.penjualan_return_id = pr.id
    LEFT JOIN public.gudang g ON g.id = pr.gudang_id
    WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
    ORDER BY pr.tanggal DESC, pr.created_at DESC, pri.id ASC
    LIMIT v_limit OFFSET v_offset;
END;
$function$;

-- ============================================================
-- 4. Explicit Grants
-- ============================================================
REVOKE ALL ON FUNCTION public.get_analytics_atv(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_atv(timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_payment_methods(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_payment_methods(timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_busiest_hours(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_busiest_hours(timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_categories(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_categories(timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_profitability(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_profitability(timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_sales_trend(timestamp with time zone, timestamp with time zone, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_sales_trend(timestamp with time zone, timestamp with time zone, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_stock_velocity(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_stock_velocity(timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_returns(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_returns(timestamp with time zone, timestamp with time zone) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_dashboard_summary(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_dashboard_summary(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_top_selling_items(date, date, uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_top_selling_items(date, date, uuid, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.export_sales_report(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_sales_report(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.export_profit_report(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_profit_report(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_dashboard_v2(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_dashboard_v2(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_sales_trend_v2(date, date, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_sales_trend_v2(date, date, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_returns_v2(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_returns_v2(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_top_selling_items_v2(date, date, uuid, uuid, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_top_selling_items_v2(date, date, uuid, uuid, text, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_stock_mutations_paginated(date, date, uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_stock_mutations_paginated(date, date, uuid, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_inventory_value_paginated(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inventory_value_paginated(uuid, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_returns_export_paginated(date, date, uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_returns_export_paginated(date, date, uuid, integer, integer) TO authenticated, service_role;
