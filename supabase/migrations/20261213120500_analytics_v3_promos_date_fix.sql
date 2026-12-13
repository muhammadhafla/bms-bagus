-- ============================================================
-- Migration: Fix promosi timestamptz -> WIB date arithmetic in get_analytics_promos_v1
-- Date: 2026-12-13
-- Non-destructive & Idempotent DDL
-- ============================================================

CREATE OR REPLACE FUNCTION public.get_analytics_promos_v1(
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
    v_summary JSONB;
    v_campaigns JSONB;
    v_top_discounted_items JSONB;
    v_item_discount NUMERIC := 0;
    v_nota_discount NUMERIC := 0;
    v_member_discount NUMERIC := 0;
    v_all_discount NUMERIC := 0;
    v_discounted_tx_count BIGINT := 0;
    v_total_tx_count BIGINT := 0;
    v_gross_before_discount NUMERIC := 0;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik promo hanya untuk Admin atau Finance';
    END IF;

    WITH tx AS (
        SELECT
            p.id,
            COALESCE(p.subtotal_sebelum_diskon, p.total, 0) AS subtotal,
            COALESCE(p.diskon_nominal, 0)
              + (COALESCE(p.subtotal_sebelum_diskon, 0) * COALESCE(p.diskon_persen, 0) / 100.0) AS nota_disc,
            COALESCE(p.discount_member_amount, 0) AS member_disc,
            COALESCE(p.points_redeemed, 0) AS points_disc
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
    ),
    item_agg AS (
        SELECT
            pi.penjualan_id,
            COALESCE(SUM(GREATEST(0, COALESCE(pi.diskon, pi.harga_jual - pi.harga_final, 0)) * pi.qty), 0) AS item_disc,
            COALESCE(SUM(GREATEST(pi.harga_jual, pi.harga_final) * pi.qty), 0) AS retail_gross
        FROM public.penjualan_items pi
        JOIN tx ON tx.id = pi.penjualan_id
        GROUP BY pi.penjualan_id
    )
    SELECT
        ROUND(COALESCE(SUM(ia.item_disc), 0), 2),
        ROUND(COALESCE(SUM(tx.nota_disc), 0), 2),
        ROUND(COALESCE(SUM(tx.member_disc + tx.points_disc), 0), 2),
        COUNT(*) FILTER (WHERE COALESCE(ia.item_disc, 0) > 0 OR tx.nota_disc > 0 OR tx.member_disc > 0 OR tx.points_disc > 0)::BIGINT,
        COUNT(*)::BIGINT,
        ROUND(COALESCE(SUM(ia.retail_gross), 0), 2)
    INTO
        v_item_discount,
        v_nota_discount,
        v_member_discount,
        v_discounted_tx_count,
        v_total_tx_count,
        v_gross_before_discount
    FROM tx
    LEFT JOIN item_agg ia ON ia.penjualan_id = tx.id;

    v_all_discount := v_item_discount + v_nota_discount + v_member_discount;

    v_summary := jsonb_build_object(
        'total_item_discount', v_item_discount,
        'total_nota_discount', v_nota_discount,
        'total_member_discount', v_member_discount,
        'total_all_discount', ROUND(v_all_discount, 2),
        'discounted_tx_count', v_discounted_tx_count,
        'total_tx_count', v_total_tx_count,
        'gross_before_discount', v_gross_before_discount,
        'discount_rate_pct', CASE
            WHEN v_gross_before_discount > 0 THEN ROUND((v_all_discount / v_gross_before_discount) * 100, 2)
            ELSE 0
        END
    );

    WITH promo_dates AS (
        SELECT
            pr.id,
            pr.nama,
            pr.status,
            pr.is_member_only,
            (pr.tanggal_mulai AT TIME ZONE 'Asia/Jakarta')::date AS start_d,
            (pr.tanggal_selesai AT TIME ZONE 'Asia/Jakarta')::date AS end_d
        FROM public.promosi pr
    )
    SELECT COALESCE(jsonb_agg(row_to_json(c_agg)), '[]'::jsonb)
    INTO v_campaigns
    FROM (
        SELECT
            pd.id AS promosi_id,
            pd.nama,
            pd.status,
            pd.is_member_only,
            pd.start_d AS tanggal_mulai,
            pd.end_d AS tanggal_selesai,
            (SELECT COUNT(*)::INTEGER FROM public.promosi_items pi_cnt WHERE pi_cnt.promosi_id = pd.id) AS item_count,
            COALESCE(during.sold_qty, 0)::BIGINT AS sold_qty,
            ROUND(COALESCE(during.net_revenue, 0), 2) AS net_revenue,
            ROUND(COALESCE(during.discount_given, 0), 2) AS discount_given,
            ROUND(COALESCE(during.profit_after_discount, 0), 2) AS profit_after_discount,
            CASE
                WHEN COALESCE(during.net_revenue, 0) > 0
                THEN ROUND((during.profit_after_discount / during.net_revenue) * 100, 2)
                ELSE 0
            END AS margin_pct,
            ROUND((COALESCE(during.sold_qty, 0)::NUMERIC / GREATEST(1, (LEAST(COALESCE(p_end_date, pd.end_d), pd.end_d) - GREATEST(COALESCE(p_start_date, pd.start_d), pd.start_d) + 1))), 2) AS avg_daily_qty_during,
            ROUND((COALESCE(prior.sold_qty, 0)::NUMERIC / GREATEST(1, (pd.end_d - pd.start_d + 1))), 2) AS avg_daily_qty_before,
            CASE
                WHEN COALESCE(prior.sold_qty, 0) > 0 THEN ROUND(
                    (
                        (COALESCE(during.sold_qty, 0)::NUMERIC / GREATEST(1, (LEAST(COALESCE(p_end_date, pd.end_d), pd.end_d) - GREATEST(COALESCE(p_start_date, pd.start_d), pd.start_d) + 1)))
                        - (prior.sold_qty::NUMERIC / GREATEST(1, (pd.end_d - pd.start_d + 1)))
                    ) / (prior.sold_qty::NUMERIC / GREATEST(1, (pd.end_d - pd.start_d + 1))) * 100,
                    1
                )
                ELSE NULL
            END AS uplift_pct
        FROM promo_dates pd
        LEFT JOIN LATERAL (
            SELECT
                SUM(pi.qty)::BIGINT AS sold_qty,
                SUM(pi.harga_final * pi.qty)::NUMERIC AS net_revenue,
                SUM(GREATEST(0, COALESCE(pi.diskon, pi.harga_jual - pi.harga_final, 0)) * pi.qty)::NUMERIC AS discount_given,
                SUM((pi.harga_final - pi.cost_at_sale) * pi.qty)::NUMERIC AS profit_after_discount
            FROM public.promosi_items pmi
            JOIN public.penjualan_items pi ON pi.inventory_id = pmi.inventory_id
            JOIN public.penjualan p ON p.id = pi.penjualan_id
            WHERE pmi.promosi_id = pd.id
              AND p.status IN ('paid', 'completed')
              AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
              AND p.tanggal >= GREATEST(pd.start_d, COALESCE(p_start_date, pd.start_d))
              AND p.tanggal <= LEAST(pd.end_d, COALESCE(p_end_date, pd.end_d))
        ) during ON true
        LEFT JOIN LATERAL (
            SELECT
                SUM(pi.qty)::BIGINT AS sold_qty
            FROM public.promosi_items pmi
            JOIN public.penjualan_items pi ON pi.inventory_id = pmi.inventory_id
            JOIN public.penjualan p ON p.id = pi.penjualan_id
            WHERE pmi.promosi_id = pd.id
              AND p.status IN ('paid', 'completed')
              AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
              AND p.tanggal >= (pd.start_d - GREATEST(1, (pd.end_d - pd.start_d + 1)))
              AND p.tanggal < pd.start_d
        ) prior ON true
        WHERE (p_start_date IS NULL OR pd.end_d >= p_start_date)
          AND (p_end_date IS NULL OR pd.start_d <= p_end_date)
        ORDER BY pd.start_d DESC, net_revenue DESC
        LIMIT 30
    ) c_agg;

    SELECT COALESCE(jsonb_agg(row_to_json(it_agg)), '[]'::jsonb)
    INTO v_top_discounted_items
    FROM (
        SELECT
            i.id AS inventory_id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            SUM(pi.qty)::BIGINT AS total_qty,
            ROUND(SUM(GREATEST(0, COALESCE(pi.diskon, pi.harga_jual - pi.harga_final, 0)) * pi.qty), 2) AS discount_given,
            ROUND(SUM(pi.harga_final * pi.qty), 2) AS net_revenue,
            ROUND(SUM((pi.harga_final - pi.cost_at_sale) * pi.qty), 2) AS profit_after_discount,
            CASE
                WHEN SUM(pi.harga_final * pi.qty) > 0
                THEN ROUND((SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) / SUM(pi.harga_final * pi.qty)) * 100, 2)
                ELSE 0
            END AS margin_pct
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY i.id, i.kode_barcode, i.nama_barang
        HAVING SUM(GREATEST(0, COALESCE(pi.diskon, pi.harga_jual - pi.harga_final, 0)) * pi.qty) > 0
        ORDER BY discount_given DESC
        LIMIT 15
    ) it_agg;

    RETURN jsonb_build_object(
        'summary', v_summary,
        'campaigns', v_campaigns,
        'top_discounted_items', v_top_discounted_items
    );
END;
$function$;
