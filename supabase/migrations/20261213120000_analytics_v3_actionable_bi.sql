-- ============================================================
-- Migration: Analytics v3 Actionable Business Intelligence Hub
-- Date: 2026-12-13
-- Non-destructive & Idempotent DDL: No DROP TABLE / DROP FUNCTION / DROP TRIGGER
-- ============================================================

-- 1. Performance Indexes
CREATE INDEX IF NOT EXISTS idx_pengeluaran_operasional_tanggal_gudang
  ON public.pengeluaran_operasional (tanggal DESC, gudang_id);

CREATE INDEX IF NOT EXISTS idx_penjualan_member_tanggal
  ON public.penjualan (member_id, tanggal DESC)
  WHERE member_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pembelian_supplier_tanggal
  ON public.pembelian (supplier_id, tanggal DESC);

CREATE INDEX IF NOT EXISTS idx_pembelian_items_inventory_pembelian
  ON public.pembelian_items (inventory_id, pembelian_id);

CREATE INDEX IF NOT EXISTS idx_pembelian_return_supplier_tanggal
  ON public.pembelian_return (supplier_id, tanggal DESC);

CREATE INDEX IF NOT EXISTS idx_promosi_tanggal
  ON public.promosi (tanggal_mulai, tanggal_selesai);

-- ============================================================
-- 2. Enhance get_analytics_dashboard_v2 (jsonb, backward-compatible)
--    Standardized on p.tanggal (date) for cross-tab reconciliation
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
    v_days NUMERIC;
    v_prev_days INTEGER;
    v_prev_start DATE;
    v_prev_end DATE;
    v_categories JSONB;
    v_payments JSONB;
    v_atv JSONB;
    v_top_profit_item JSONB;
    v_fast_moving JSONB;
    v_slow_moving JSONB;
    v_kpi JSONB;
    v_previous_kpi JSONB := NULL;
    v_alerts JSONB;
    v_min_tanggal DATE;
    -- KPI variables
    v_gross_sales NUMERIC := 0;
    v_return_value NUMERIC := 0;
    v_net_sales NUMERIC := 0;
    v_gross_cogs NUMERIC := 0;
    v_return_cogs NUMERIC := 0;
    v_net_cogs NUMERIC := 0;
    v_gross_profit NUMERIC := 0;
    v_gross_margin_pct NUMERIC := 0;
    v_op_expense NUMERIC := 0;
    v_central_op_expense NUMERIC := 0;
    v_net_op_profit NUMERIC := 0;
    v_net_op_margin_pct NUMERIC := 0;
    v_tx_count BIGINT := 0;
    v_return_count BIGINT := 0;
    v_return_rate_pct NUMERIC := 0;
    v_total_items NUMERIC := 0;
    v_total_discount NUMERIC := 0;
    v_avg_tx_val NUMERIC := 0;
    v_items_per_ticket NUMERIC := 0;
    -- Previous KPI variables
    v_p_gross_sales NUMERIC := 0;
    v_p_return_value NUMERIC := 0;
    v_p_net_sales NUMERIC := 0;
    v_p_gross_cogs NUMERIC := 0;
    v_p_return_cogs NUMERIC := 0;
    v_p_net_cogs NUMERIC := 0;
    v_p_gross_profit NUMERIC := 0;
    v_p_gross_margin_pct NUMERIC := 0;
    v_p_op_expense NUMERIC := 0;
    v_p_net_op_profit NUMERIC := 0;
    v_p_net_op_margin_pct NUMERIC := 0;
    v_p_tx_count BIGINT := 0;
    v_p_return_count BIGINT := 0;
    v_p_return_rate_pct NUMERIC := 0;
    v_p_total_items NUMERIC := 0;
    v_p_avg_tx_val NUMERIC := 0;
    v_p_items_per_ticket NUMERIC := 0;
    -- Alert variables
    v_critical_candidates JSONB;
    v_dead_stock_count BIGINT := 0;
    v_dead_stock_capital NUMERIC := 0;
    v_zero_cost_stock_count BIGINT := 0;
    v_low_margin_skus JSONB;
    v_top_return_reason TEXT := NULL;
    v_top_return_reason_count INTEGER := 0;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Dasbor analitik hanya untuk Admin atau Finance';
    END IF;

    IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL THEN
        v_days := GREATEST(1.0, (p_end_date - p_start_date + 1)::NUMERIC);
    ELSE
        SELECT MIN(p.tanggal)
        INTO v_min_tanggal
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id);

        v_days := GREATEST(
            1.0,
            (COALESCE(p_end_date, (NOW() AT TIME ZONE 'Asia/Jakarta')::date)
             - COALESCE(p_start_date, v_min_tanggal, (NOW() AT TIME ZONE 'Asia/Jakarta')::date) + 1)::NUMERIC
        );
    END IF;

    -- 1. Current Period Sales, Payments, ATV, Discount
    WITH tx AS (
        SELECT
            p.id,
            COALESCE(p.total, 0) AS total,
            GREATEST(0, COALESCE(p.cash_amount, 0) - COALESCE(p.kembalian, 0)) AS net_cash,
            COALESCE(p.qris_amount, 0) AS qris_amount,
            COALESCE(p.diskon_nominal, 0)
              + (COALESCE(p.subtotal_sebelum_diskon, 0) * COALESCE(p.diskon_persen, 0) / 100.0)
              + COALESCE(p.discount_member_amount, 0)
              + COALESCE(p.points_redeemed, 0) AS header_discount
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
    ),
    tx_items AS (
        SELECT
            COALESCE(SUM(pi.qty), 0)::NUMERIC AS total_qty,
            COALESCE(SUM(pi.cost_at_sale * pi.qty), 0)::NUMERIC AS total_cogs,
            COALESCE(SUM(GREATEST(0, COALESCE(pi.diskon, pi.harga_jual - pi.harga_final, 0)) * pi.qty), 0)::NUMERIC AS item_discount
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
        ),
        COALESCE(SUM(tx.total), 0),
        COUNT(tx.id),
        COALESCE((SELECT total_qty FROM tx_items), 0),
        COALESCE((SELECT total_cogs FROM tx_items), 0),
        COALESCE(SUM(tx.header_discount), 0) + COALESCE((SELECT item_discount FROM tx_items), 0),
        COALESCE(ROUND(AVG(tx.total), 2), 0),
        CASE
            WHEN COUNT(tx.id) > 0 THEN ROUND((SELECT total_qty FROM tx_items) / COUNT(tx.id), 2)
            ELSE 0
        END
    INTO
        v_payments,
        v_atv,
        v_gross_sales,
        v_tx_count,
        v_total_items,
        v_gross_cogs,
        v_total_discount,
        v_avg_tx_val,
        v_items_per_ticket
    FROM tx;

    -- Returns in current period
    SELECT
        COALESCE(SUM(pri.harga_final * pri.qty), 0),
        COALESCE(SUM(pri.cost_at_sale * pri.qty), 0),
        COUNT(DISTINCT pr.id)
    INTO v_return_value, v_return_cogs, v_return_count
    FROM public.penjualan_return pr
    JOIN public.penjualan_return_items pri ON pri.penjualan_return_id = pr.id
    WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id);

    -- Operational expenses in current period
    SELECT
        COALESCE(SUM(po.nominal), 0),
        COALESCE(SUM(po.nominal) FILTER (WHERE po.gudang_id IS NULL), 0)
    INTO v_op_expense, v_central_op_expense
    FROM public.pengeluaran_operasional po
    WHERE (p_start_date IS NULL OR po.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR po.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR po.gudang_id = p_gudang_id);

    v_net_sales := v_gross_sales - v_return_value;
    v_net_cogs := GREATEST(0, v_gross_cogs - v_return_cogs);
    v_gross_profit := v_net_sales - v_net_cogs;
    v_gross_margin_pct := CASE WHEN v_net_sales > 0 THEN ROUND((v_gross_profit / v_net_sales) * 100, 2) ELSE 0 END;
    v_net_op_profit := v_gross_profit - v_op_expense;
    v_net_op_margin_pct := CASE WHEN v_net_sales > 0 THEN ROUND((v_net_op_profit / v_net_sales) * 100, 2) ELSE 0 END;
    v_return_rate_pct := CASE WHEN v_gross_sales > 0 THEN ROUND((v_return_value / v_gross_sales) * 100, 2) ELSE 0 END;

    v_kpi := jsonb_build_object(
        'gross_sales', ROUND(v_gross_sales, 2),
        'return_value', ROUND(v_return_value, 2),
        'net_sales', ROUND(v_net_sales, 2),
        'gross_cogs', ROUND(v_gross_cogs, 2),
        'return_cogs', ROUND(v_return_cogs, 2),
        'net_cogs', ROUND(v_net_cogs, 2),
        'gross_profit', ROUND(v_gross_profit, 2),
        'gross_margin_pct', v_gross_margin_pct,
        'operational_expense', ROUND(v_op_expense, 2),
        'central_operational_expense', ROUND(v_central_op_expense, 2),
        'net_operating_profit', ROUND(v_net_op_profit, 2),
        'net_operating_margin_pct', v_net_op_margin_pct,
        'transaction_count', v_tx_count,
        'return_count', v_return_count,
        'return_rate_pct', v_return_rate_pct,
        'total_items', v_total_items,
        'total_discount', ROUND(v_total_discount, 2),
        'avg_transaction_value', v_avg_tx_val,
        'items_per_ticket', v_items_per_ticket
    );

    -- 2. Previous Period KPI (only when both start and end dates are provided)
    IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL THEN
        v_prev_days := GREATEST(1, (p_end_date - p_start_date + 1));
        v_prev_start := p_start_date - v_prev_days;
        v_prev_end := p_start_date - 1;

        WITH prev_tx AS (
            SELECT p.id, COALESCE(p.total, 0) AS total
            FROM public.penjualan p
            WHERE p.status IN ('paid', 'completed')
              AND p.tanggal >= v_prev_start
              AND p.tanggal <= v_prev_end
              AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        ),
        prev_items AS (
            SELECT
                COALESCE(SUM(pi.qty), 0)::NUMERIC AS total_qty,
                COALESCE(SUM(pi.cost_at_sale * pi.qty), 0)::NUMERIC AS total_cogs
            FROM public.penjualan_items pi
            JOIN prev_tx ON prev_tx.id = pi.penjualan_id
        )
        SELECT
            COALESCE(SUM(prev_tx.total), 0),
            COUNT(prev_tx.id),
            COALESCE((SELECT total_qty FROM prev_items), 0),
            COALESCE((SELECT total_cogs FROM prev_items), 0),
            COALESCE(ROUND(AVG(prev_tx.total), 2), 0),
            CASE
                WHEN COUNT(prev_tx.id) > 0 THEN ROUND((SELECT total_qty FROM prev_items) / COUNT(prev_tx.id), 2)
                ELSE 0
            END
        INTO
            v_p_gross_sales,
            v_p_tx_count,
            v_p_total_items,
            v_p_gross_cogs,
            v_p_avg_tx_val,
            v_p_items_per_ticket
        FROM prev_tx;

        SELECT
            COALESCE(SUM(pri.harga_final * pri.qty), 0),
            COALESCE(SUM(pri.cost_at_sale * pri.qty), 0),
            COUNT(DISTINCT pr.id)
        INTO v_p_return_value, v_p_return_cogs, v_p_return_count
        FROM public.penjualan_return pr
        JOIN public.penjualan_return_items pri ON pri.penjualan_return_id = pr.id
        WHERE pr.tanggal >= v_prev_start
          AND pr.tanggal <= v_prev_end
          AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id);

        SELECT COALESCE(SUM(po.nominal), 0)
        INTO v_p_op_expense
        FROM public.pengeluaran_operasional po
        WHERE po.tanggal >= v_prev_start
          AND po.tanggal <= v_prev_end
          AND (p_gudang_id IS NULL OR po.gudang_id = p_gudang_id);

        v_p_net_sales := v_p_gross_sales - v_p_return_value;
        v_p_net_cogs := GREATEST(0, v_p_gross_cogs - v_p_return_cogs);
        v_p_gross_profit := v_p_net_sales - v_p_net_cogs;
        v_p_gross_margin_pct := CASE WHEN v_p_net_sales > 0 THEN ROUND((v_p_gross_profit / v_p_net_sales) * 100, 2) ELSE 0 END;
        v_p_net_op_profit := v_p_gross_profit - v_p_op_expense;
        v_p_net_op_margin_pct := CASE WHEN v_p_net_sales > 0 THEN ROUND((v_p_net_op_profit / v_p_net_sales) * 100, 2) ELSE 0 END;
        v_p_return_rate_pct := CASE WHEN v_p_gross_sales > 0 THEN ROUND((v_p_return_value / v_p_gross_sales) * 100, 2) ELSE 0 END;

        v_previous_kpi := jsonb_build_object(
            'gross_sales', ROUND(v_p_gross_sales, 2),
            'return_value', ROUND(v_p_return_value, 2),
            'net_sales', ROUND(v_p_net_sales, 2),
            'gross_profit', ROUND(v_p_gross_profit, 2),
            'gross_margin_pct', v_p_gross_margin_pct,
            'operational_expense', ROUND(v_p_op_expense, 2),
            'net_operating_profit', ROUND(v_p_net_op_profit, 2),
            'net_operating_margin_pct', v_p_net_op_margin_pct,
            'transaction_count', v_p_tx_count,
            'return_count', v_p_return_count,
            'return_rate_pct', v_p_return_rate_pct,
            'total_items', v_p_total_items,
            'avg_transaction_value', v_p_avg_tx_val,
            'items_per_ticket', v_p_items_per_ticket
        );
    END IF;

    -- 3. Categories (enriched with profit & margin, pro-rated net revenue)
    WITH tx_gross AS (
        SELECT pi.penjualan_id, SUM(pi.harga_final * pi.qty) AS gross_total
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.penjualan_id
    )
    SELECT COALESCE(jsonb_agg(t), '[]'::jsonb)
    INTO v_categories
    FROM (
        SELECT
            k.id AS category_id,
            COALESCE(k.nama, 'Uncategorized') AS category_name,
            ROUND(SUM(
                CASE
                    WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                    THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                    ELSE pi.harga_final * pi.qty
                END
            ), 2) AS total_revenue,
            SUM(pi.qty)::BIGINT AS total_items,
            ROUND(SUM(
                (CASE
                    WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                    THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                    ELSE pi.harga_final * pi.qty
                END) - (pi.cost_at_sale * pi.qty)
            ), 2) AS total_profit,
            CASE
                WHEN SUM(pi.harga_final * pi.qty) > 0 THEN ROUND((
                    SUM(
                        (CASE
                            WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                            THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                            ELSE pi.harga_final * pi.qty
                        END) - (pi.cost_at_sale * pi.qty)
                    ) / NULLIF(SUM(
                        CASE
                            WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                            THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                            ELSE pi.harga_final * pi.qty
                        END
                    ), 0)
                ) * 100, 2)
                ELSE 0
            END AS margin_pct
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN tx_gross tg ON tg.penjualan_id = p.id
        JOIN public.inventory i ON i.id = pi.inventory_id
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY k.id, k.nama
        ORDER BY total_revenue DESC
    ) t;

    -- 4. Top Profit Item
    SELECT row_to_json(t)::JSONB
    INTO v_top_profit_item
    FROM (
        SELECT
            i.id AS inventory_id,
            i.nama_barang,
            SUM(pi.qty)::BIGINT AS total_sold,
            ROUND(SUM((pi.harga_final - pi.cost_at_sale) * pi.qty), 2) AS total_profit,
            CASE
                WHEN SUM(pi.harga_final * pi.qty) > 0
                THEN ROUND((SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) / SUM(pi.harga_final * pi.qty)) * 100, 2)
                ELSE 0
            END AS profit_margin
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY i.id, i.nama_barang
        HAVING SUM(pi.qty) > 0
        ORDER BY total_profit DESC
        LIMIT 1
    ) t;

    -- 5. Fast Moving, Slow Moving & Alerts (full active SKU scan inside period)
    WITH sales_agg AS (
        SELECT
            pi.inventory_id,
            SUM(pi.qty)::BIGINT AS total_sold,
            SUM(pi.harga_final * pi.qty)::NUMERIC AS total_revenue,
            SUM((pi.harga_final - pi.cost_at_sale) * pi.qty)::NUMERIC AS total_profit,
            BOOL_OR(COALESCE(pi.cost_at_sale, 0) <= 0) AS sold_zero_cost
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.inventory_id
    ),
    stock_base AS (
        SELECT
            i.id AS inventory_id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            COALESCE(sa.total_sold, 0)::BIGINT AS total_sold,
            COALESCE(sa.total_revenue, 0)::NUMERIC AS total_revenue,
            COALESCE(sa.total_profit, 0)::NUMERIC AS total_profit,
            COALESCE(sa.sold_zero_cost, false) AS sold_zero_cost,
            ROUND((COALESCE(sa.total_sold, 0) / v_days)::NUMERIC, 2) AS sales_velocity,
            ROUND((COALESCE(sa.total_revenue, 0) / v_days)::NUMERIC, 2) AS daily_revenue,
            CASE
                WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0)
                ELSE COALESCE(i.stok, 0)
            END::INTEGER AS current_stock,
            COALESCE(i.harga_beli_terakhir, 0)::NUMERIC AS harga_beli,
            COALESCE(i.harga_jual, 0)::NUMERIC AS harga_jual,
            (CASE
                WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0)
                ELSE COALESCE(i.stok, 0)
            END * COALESCE(i.harga_beli_terakhir, 0))::NUMERIC AS capital_tied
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
            sb.inventory_id,
            sb.barcode,
            sb.nama_barang,
            sb.total_sold,
            sb.sales_velocity,
            sb.current_stock,
            CASE
                WHEN sb.sales_velocity > 0 THEN ROUND((sb.current_stock / sb.sales_velocity)::NUMERIC, 1)
                ELSE NULL
            END AS days_of_supply,
            sb.daily_revenue,
            sb.harga_beli,
            sb.harga_jual
        FROM stock_base sb
        WHERE sb.total_sold > 0
        ORDER BY sb.sales_velocity DESC, sb.total_sold DESC, sb.nama_barang ASC
        LIMIT 10
    ),
    slow AS (
        SELECT
            sb.inventory_id,
            sb.barcode,
            sb.nama_barang,
            sb.total_sold,
            sb.sales_velocity,
            sb.current_stock,
            sb.harga_beli,
            ROUND(sb.capital_tied, 2) AS capital_tied,
            v_days::INTEGER AS period_days
        FROM stock_base sb
        WHERE sb.current_stock > 0
          AND NOT EXISTS (SELECT 1 FROM fast f WHERE f.inventory_id = sb.inventory_id)
        ORDER BY sb.total_sold ASC, sb.capital_tied DESC, sb.current_stock DESC, sb.nama_barang ASC
        LIMIT 10
    ),
    critical_candidates AS (
        SELECT
            sb.inventory_id,
            sb.barcode,
            sb.nama_barang,
            sb.current_stock,
            sb.sales_velocity,
            ROUND((sb.current_stock / NULLIF(sb.sales_velocity, 0))::NUMERIC, 1) AS days_of_supply,
            sb.daily_revenue
        FROM stock_base sb
        WHERE sb.sales_velocity > 0
          AND (sb.current_stock / NULLIF(sb.sales_velocity, 0)) <= 30
        ORDER BY (sb.current_stock / NULLIF(sb.sales_velocity, 0)) ASC, sb.daily_revenue DESC
        LIMIT 50
    ),
    low_margin AS (
        SELECT
            sb.inventory_id,
            sb.barcode,
            sb.nama_barang,
            CASE
                WHEN sb.total_revenue > 0 THEN ROUND((sb.total_profit / sb.total_revenue) * 100, 2)
                ELSE 0
            END AS margin_pct,
            ROUND(sb.total_profit, 2) AS total_profit,
            ROUND(sb.total_revenue, 2) AS total_sales,
            sb.sold_zero_cost AS has_zero_cost
        FROM stock_base sb
        WHERE sb.total_sold > 0
          AND (
              sb.sold_zero_cost
              OR (sb.total_revenue > 0 AND ((sb.total_profit / sb.total_revenue) * 100) < 25)
          )
        ORDER BY sb.sold_zero_cost DESC, margin_pct ASC, sb.total_revenue DESC
        LIMIT 50
    )
    SELECT
        COALESCE((SELECT jsonb_agg(row_to_json(fast)) FROM fast), '[]'::jsonb),
        COALESCE((SELECT jsonb_agg(row_to_json(slow)) FROM slow), '[]'::jsonb),
        COALESCE((SELECT jsonb_agg(row_to_json(critical_candidates)) FROM critical_candidates), '[]'::jsonb),
        COALESCE((SELECT COUNT(*) FROM stock_base WHERE current_stock > 0 AND total_sold = 0), 0),
        COALESCE((SELECT ROUND(SUM(capital_tied), 2) FROM stock_base WHERE current_stock > 0 AND total_sold = 0), 0),
        COALESCE((SELECT COUNT(*) FROM stock_base WHERE current_stock > 0 AND harga_beli <= 0), 0),
        COALESCE((SELECT jsonb_agg(row_to_json(low_margin)) FROM low_margin), '[]'::jsonb)
    INTO
        v_fast_moving,
        v_slow_moving,
        v_critical_candidates,
        v_dead_stock_count,
        v_dead_stock_capital,
        v_zero_cost_stock_count,
        v_low_margin_skus;

    -- Top return reason in current period
    SELECT
        COALESCE(NULLIF(TRIM(pr.note), ''), 'Tanpa Alasan'),
        COUNT(DISTINCT pr.id)::INTEGER
    INTO v_top_return_reason, v_top_return_reason_count
    FROM public.penjualan_return pr
    WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
    GROUP BY COALESCE(NULLIF(TRIM(pr.note), ''), 'Tanpa Alasan')
    ORDER BY COUNT(DISTINCT pr.id) DESC
    LIMIT 1;

    v_alerts := jsonb_build_object(
        'critical_stock_candidates', v_critical_candidates,
        'dead_stock_count', v_dead_stock_count,
        'dead_stock_capital', v_dead_stock_capital,
        'zero_cost_stock_count', v_zero_cost_stock_count,
        'low_margin_skus', v_low_margin_skus,
        'top_return_reason', v_top_return_reason,
        'top_return_reason_count', COALESCE(v_top_return_reason_count, 0)
    );

    RETURN jsonb_build_object(
        'categories', COALESCE(v_categories, '[]'::jsonb),
        'payments', COALESCE(v_payments, '{"total_cash":0,"total_qris":0,"transaction_count":0}'::jsonb),
        'atv', COALESCE(v_atv, '{"avg_transaction_value":0,"items_per_ticket":0}'::jsonb),
        'top_profit_item', v_top_profit_item,
        'fast_moving', v_fast_moving,
        'slow_moving', v_slow_moving,
        'kpi', v_kpi,
        'previous_kpi', v_previous_kpi,
        'alerts', v_alerts,
        'period_days', v_days::INTEGER
    );
END;
$function$;

-- ============================================================
-- 3. Enhance get_analytics_sales_trend_v2 (fill missing hours/days + p.tanggal consistency)
-- ============================================================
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
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Tren penjualan hanya untuk Admin atau Finance';
    END IF;

    IF p_group_by = 'day' THEN
        RETURN QUERY
        WITH days AS (
            SELECT
                gs AS dow,
                CASE gs
                    WHEN 1 THEN 'Monday'
                    WHEN 2 THEN 'Tuesday'
                    WHEN 3 THEN 'Wednesday'
                    WHEN 4 THEN 'Thursday'
                    WHEN 5 THEN 'Friday'
                    WHEN 6 THEN 'Saturday'
                    WHEN 7 THEN 'Sunday'
                END AS day_name
            FROM generate_series(1, 7) AS gs
        ),
        agg AS (
            SELECT
                EXTRACT(ISODOW FROM COALESCE(p.created_at, p.tanggal::timestamptz) AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::INTEGER AS dow,
                COUNT(p.id)::BIGINT AS tx_count,
                COALESCE(SUM(p.total), 0)::NUMERIC AS rev
            FROM public.penjualan p
            WHERE p.status IN ('paid', 'completed')
              AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
              AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
              AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
            GROUP BY 1
        )
        SELECT
            d.day_name AS label_waktu,
            COALESCE(a.tx_count, 0)::BIGINT AS transaction_count,
            COALESCE(a.rev, 0)::NUMERIC AS total_revenue
        FROM days d
        LEFT JOIN agg a ON a.dow = d.dow
        ORDER BY d.dow ASC;
    ELSIF p_group_by = 'date' THEN
        RETURN QUERY
        SELECT
            to_char(p.tanggal, 'YYYY-MM-DD') AS label_waktu,
            COUNT(p.id)::BIGINT AS transaction_count,
            COALESCE(SUM(p.total), 0)::NUMERIC AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY p.tanggal
        ORDER BY p.tanggal ASC;
    ELSE
        RETURN QUERY
        WITH hours AS (
            SELECT gs AS hr FROM generate_series(0, 23) AS gs
        ),
        agg AS (
            SELECT
                EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::INTEGER AS hr,
                COUNT(p.id)::BIGINT AS tx_count,
                COALESCE(SUM(p.total), 0)::NUMERIC AS rev
            FROM public.penjualan p
            WHERE p.status IN ('paid', 'completed')
              AND p.created_at IS NOT NULL
              AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
              AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
              AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
            GROUP BY 1
        )
        SELECT
            LPAD(h.hr::TEXT, 2, '0') || ':00' AS label_waktu,
            COALESCE(a.tx_count, 0)::BIGINT AS transaction_count,
            COALESCE(a.rev, 0)::NUMERIC AS total_revenue
        FROM hours h
        LEFT JOIN agg a ON a.hr = h.hr
        ORDER BY h.hr ASC;
    END IF;
END;
$function$;

-- ============================================================
-- 4. New: get_analytics_heatmap_v1 (7 Days × 24 Hours WIB)
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_analytics_heatmap_v1(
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
    v_result JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Heatmap analitik hanya untuk Admin atau Finance';
    END IF;

    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_result
    FROM (
        SELECT
            EXTRACT(ISODOW FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::INTEGER AS day_of_week,
            EXTRACT(HOUR FROM p.created_at AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Jakarta')::INTEGER AS hour,
            COUNT(p.id)::BIGINT AS transaction_count,
            ROUND(COALESCE(SUM(p.total), 0), 2) AS total_revenue
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND p.created_at IS NOT NULL
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY 1, 2
        ORDER BY 1 ASC, 2 ASC
    ) t;

    RETURN v_result;
END;
$function$;

-- ============================================================
-- 5. New: get_profit_reconciliation_v1 (Waterfall + Operational + Margin Audit)
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_profit_reconciliation_v1(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid,
    p_gudang_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_gross_sales NUMERIC := 0;
    v_gross_cogs NUMERIC := 0;
    v_return_value NUMERIC := 0;
    v_return_cogs NUMERIC := 0;
    v_net_sales NUMERIC := 0;
    v_net_cogs NUMERIC := 0;
    v_gross_profit NUMERIC := 0;
    v_gross_margin_pct NUMERIC := 0;
    v_op_expense NUMERIC := 0;
    v_central_op_expense NUMERIC := 0;
    v_net_op_profit NUMERIC := 0;
    v_net_op_margin_pct NUMERIC := 0;
    v_op_breakdown JSONB;
    v_category_profit JSONB;
    v_low_margin_items JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Rekonsiliasi profit hanya untuk Admin atau Finance';
    END IF;

    -- Sales & COGS (pro-rated when filtered or generally per item)
    WITH tx_gross AS (
        SELECT pi.penjualan_id, SUM(pi.harga_final * pi.qty) AS gross_total
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.penjualan_id
    ),
    filtered_sales AS (
        SELECT
            CASE
                WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                ELSE pi.harga_final * pi.qty
            END AS item_revenue,
            (pi.cost_at_sale * pi.qty) AS item_cogs
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN tx_gross tg ON tg.penjualan_id = p.id
        JOIN public.inventory i ON i.id = pi.inventory_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
    )
    SELECT
        COALESCE(SUM(item_revenue), 0),
        COALESCE(SUM(item_cogs), 0)
    INTO v_gross_sales, v_gross_cogs
    FROM filtered_sales;

    -- Returns (filtered by category if specified)
    SELECT
        COALESCE(SUM(pri.harga_final * pri.qty), 0),
        COALESCE(SUM(pri.cost_at_sale * pri.qty), 0)
    INTO v_return_value, v_return_cogs
    FROM public.penjualan_return pr
    JOIN public.penjualan_return_items pri ON pri.penjualan_return_id = pr.id
    JOIN public.inventory i ON i.id = pri.inventory_id
    WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
      AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
      AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id);

    -- Operational expenses (note: not per-category, always period + gudang scoped)
    SELECT
        COALESCE(SUM(po.nominal), 0),
        COALESCE(SUM(po.nominal) FILTER (WHERE po.gudang_id IS NULL), 0)
    INTO v_op_expense, v_central_op_expense
    FROM public.pengeluaran_operasional po
    WHERE (p_start_date IS NULL OR po.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR po.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR po.gudang_id = p_gudang_id);

    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_op_breakdown
    FROM (
        SELECT
            COALESCE(NULLIF(TRIM(po.kategori), ''), 'Lainnya') AS kategori,
            ROUND(SUM(po.nominal), 2) AS nominal
        FROM public.pengeluaran_operasional po
        WHERE (p_start_date IS NULL OR po.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR po.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR po.gudang_id = p_gudang_id)
        GROUP BY 1
        ORDER BY nominal DESC
    ) t;

    v_net_sales := v_gross_sales - v_return_value;
    v_net_cogs := GREATEST(0, v_gross_cogs - v_return_cogs);
    v_gross_profit := v_net_sales - v_net_cogs;
    v_gross_margin_pct := CASE WHEN v_net_sales > 0 THEN ROUND((v_gross_profit / v_net_sales) * 100, 2) ELSE 0 END;
    v_net_op_profit := v_gross_profit - (CASE WHEN p_category_id IS NULL THEN v_op_expense ELSE 0 END);
    v_net_op_margin_pct := CASE WHEN v_net_sales > 0 THEN ROUND((v_net_op_profit / v_net_sales) * 100, 2) ELSE 0 END;

    -- Category profit breakdown
    WITH tx_gross AS (
        SELECT pi.penjualan_id, SUM(pi.harga_final * pi.qty) AS gross_total
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.penjualan_id
    )
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_category_profit
    FROM (
        SELECT
            k.id AS category_id,
            COALESCE(k.nama, 'Uncategorized') AS category_name,
            ROUND(SUM(
                CASE
                    WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                    THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                    ELSE pi.harga_final * pi.qty
                END
            ), 2) AS sales,
            ROUND(SUM(pi.cost_at_sale * pi.qty), 2) AS cogs,
            ROUND(SUM(
                (CASE
                    WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                    THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                    ELSE pi.harga_final * pi.qty
                END) - (pi.cost_at_sale * pi.qty)
            ), 2) AS profit,
            CASE
                WHEN SUM(pi.harga_final * pi.qty) > 0 THEN ROUND((
                    SUM(
                        (CASE
                            WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                            THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                            ELSE pi.harga_final * pi.qty
                        END) - (pi.cost_at_sale * pi.qty)
                    ) / NULLIF(SUM(
                        CASE
                            WHEN tg.gross_total > 0 AND p.total IS NOT NULL
                            THEN (pi.harga_final * pi.qty) * (p.total / NULLIF(tg.gross_total, 0))
                            ELSE pi.harga_final * pi.qty
                        END
                    ), 0)
                ) * 100, 2)
                ELSE 0
            END AS margin_pct
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN tx_gross tg ON tg.penjualan_id = p.id
        JOIN public.inventory i ON i.id = pi.inventory_id
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY k.id, k.nama
        ORDER BY profit DESC
    ) t;

    -- Low / negative / zero-cost margin audit items (top 30)
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_low_margin_items
    FROM (
        SELECT
            i.id AS inventory_id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            COALESCE(k.nama, '-') AS kategori,
            SUM(pi.qty)::BIGINT AS total_qty,
            ROUND(SUM(pi.harga_final * pi.qty), 2) AS total_sales,
            ROUND(SUM(pi.cost_at_sale * pi.qty), 2) AS total_cogs,
            ROUND(SUM((pi.harga_final - pi.cost_at_sale) * pi.qty), 2) AS total_profit,
            CASE
                WHEN SUM(pi.harga_final * pi.qty) > 0
                THEN ROUND((SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) / SUM(pi.harga_final * pi.qty)) * 100, 2)
                ELSE 0
            END AS margin_pct,
            BOOL_OR(COALESCE(pi.cost_at_sale, 0) <= 0) AS has_zero_cost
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
        HAVING SUM(pi.qty) > 0
           AND (
               BOOL_OR(COALESCE(pi.cost_at_sale, 0) <= 0)
               OR (SUM(pi.harga_final * pi.qty) > 0 AND (SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) / SUM(pi.harga_final * pi.qty)) * 100 < 25)
           )
        ORDER BY has_zero_cost DESC, margin_pct ASC, total_sales DESC
        LIMIT 30
    ) t;

    RETURN jsonb_build_object(
        'waterfall', jsonb_build_object(
            'gross_sales', ROUND(v_gross_sales, 2),
            'return_value', ROUND(v_return_value, 2),
            'net_sales', ROUND(v_net_sales, 2),
            'gross_cogs', ROUND(v_gross_cogs, 2),
            'return_cogs', ROUND(v_return_cogs, 2),
            'net_cogs', ROUND(v_net_cogs, 2),
            'gross_profit', ROUND(v_gross_profit, 2),
            'gross_margin_pct', v_gross_margin_pct,
            'operational_expense', ROUND(v_op_expense, 2),
            'central_operational_expense', ROUND(v_central_op_expense, 2),
            'net_operating_profit', ROUND(v_net_op_profit, 2),
            'net_operating_margin_pct', v_net_op_margin_pct,
            'is_category_filtered', (p_category_id IS NOT NULL)
        ),
        'operational_breakdown', v_op_breakdown,
        'category_profit', v_category_profit,
        'low_margin_items', v_low_margin_items
    );
END;
$function$;

-- ============================================================
-- 6. New: get_top_selling_items_v3 (search, stock filter, margin, share, DoS)
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_top_selling_items_v3(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_category_id uuid DEFAULT NULL::uuid,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_sort_by text DEFAULT 'qty'::text,
    p_search text DEFAULT NULL::text,
    p_stock_filter text DEFAULT 'all'::text,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 50
)
RETURNS TABLE(
    inventory_id uuid, barcode text, nama_barang text, kategori text,
    current_stock integer, total_qty bigint, total_sales numeric, total_profit numeric,
    margin_pct numeric, revenue_share_pct numeric, days_of_supply numeric, has_zero_cost boolean,
    total_count bigint, grand_total_qty bigint, grand_total_sales numeric, grand_total_profit numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 50)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
    v_sort TEXT := CASE
        WHEN LOWER(COALESCE(p_sort_by, 'qty')) IN ('profit', 'sales') THEN LOWER(p_sort_by)
        ELSE 'qty'
    END;
    v_search TEXT := NULLIF(TRIM(COALESCE(p_search, '')), '');
    v_stock_filter TEXT := CASE
        WHEN LOWER(COALESCE(p_stock_filter, 'all')) IN ('low', 'out') THEN LOWER(p_stock_filter)
        ELSE 'all'
    END;
    v_days NUMERIC;
    v_min_tanggal DATE;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan top items hanya untuk Admin atau Finance';
    END IF;

    IF p_start_date IS NOT NULL AND p_end_date IS NOT NULL THEN
        v_days := GREATEST(1.0, (p_end_date - p_start_date + 1)::NUMERIC);
    ELSE
        SELECT MIN(p.tanggal)
        INTO v_min_tanggal
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id);

        v_days := GREATEST(
            1.0,
            (COALESCE(p_end_date, (NOW() AT TIME ZONE 'Asia/Jakarta')::date)
             - COALESCE(p_start_date, v_min_tanggal, (NOW() AT TIME ZONE 'Asia/Jakarta')::date) + 1)::NUMERIC
        );
    END IF;

    RETURN QUERY
    WITH agg AS (
        SELECT
            i.id AS inventory_id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            COALESCE(k.nama, '-') AS kategori,
            CASE
                WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0)
                ELSE COALESCE(i.stok, 0)
            END::INTEGER AS current_stock,
            COALESCE(i.minimum_stock, 5)::INTEGER AS min_stock,
            SUM(pi.qty)::BIGINT AS total_qty,
            ROUND(SUM(pi.harga_final * pi.qty), 2) AS total_sales,
            ROUND(SUM((pi.harga_final - pi.cost_at_sale) * pi.qty), 2) AS total_profit,
            CASE
                WHEN SUM(pi.harga_final * pi.qty) > 0
                THEN ROUND((SUM((pi.harga_final - pi.cost_at_sale) * pi.qty) / SUM(pi.harga_final * pi.qty)) * 100, 2)
                ELSE 0
            END AS margin_pct,
            CASE
                WHEN SUM(pi.qty) > 0
                THEN ROUND((
                    (CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0) ELSE COALESCE(i.stok, 0) END)::NUMERIC
                    / NULLIF(SUM(pi.qty)::NUMERIC / v_days, 0)
                ), 1)
                ELSE NULL
            END AS days_of_supply,
            BOOL_OR(COALESCE(pi.cost_at_sale, 0) <= 0) AS has_zero_cost
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        JOIN public.inventory i ON i.id = pi.inventory_id
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        LEFT JOIN public.inventory_stocks s
          ON p_gudang_id IS NOT NULL
         AND s.inventory_id = i.id
         AND s.gudang_id = p_gudang_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY i.id, i.kode_barcode, i.nama_barang, k.nama, s.stok, i.stok, i.minimum_stock
    ),
    total_pool AS (
        SELECT COALESCE(SUM(a.total_sales), 0) AS pool_sales FROM agg a
    ),
    filtered AS (
        SELECT
            a.inventory_id,
            a.barcode,
            a.nama_barang,
            a.kategori,
            a.current_stock,
            a.total_qty,
            a.total_sales,
            a.total_profit,
            a.margin_pct,
            CASE
                WHEN tp.pool_sales > 0 THEN ROUND((a.total_sales / tp.pool_sales) * 100, 2)
                ELSE 0
            END AS revenue_share_pct,
            a.days_of_supply,
            a.has_zero_cost
        FROM agg a
        CROSS JOIN total_pool tp
        WHERE (v_search IS NULL OR a.nama_barang ILIKE '%' || v_search || '%' OR a.barcode ILIKE '%' || v_search || '%')
          AND (
              v_stock_filter = 'all'
              OR (v_stock_filter = 'out' AND a.current_stock <= 0)
              OR (v_stock_filter = 'low' AND a.current_stock > 0 AND (a.current_stock <= a.min_stock OR (a.days_of_supply IS NOT NULL AND a.days_of_supply < 14)))
          )
    )
    SELECT
        f.inventory_id,
        f.barcode,
        f.nama_barang,
        f.kategori,
        f.current_stock,
        f.total_qty,
        f.total_sales,
        f.total_profit,
        f.margin_pct,
        f.revenue_share_pct,
        f.days_of_supply,
        f.has_zero_cost,
        COUNT(*) OVER()::BIGINT AS total_count,
        SUM(f.total_qty) OVER()::BIGINT AS grand_total_qty,
        SUM(f.total_sales) OVER()::NUMERIC AS grand_total_sales,
        SUM(f.total_profit) OVER()::NUMERIC AS grand_total_profit
    FROM filtered f
    ORDER BY
        CASE
            WHEN v_sort = 'profit' THEN f.total_profit
            WHEN v_sort = 'sales' THEN f.total_sales
            ELSE f.total_qty::NUMERIC
        END DESC,
        f.total_qty DESC,
        f.nama_barang ASC
    LIMIT v_limit OFFSET v_offset;
END;
$function$;

-- ============================================================
-- 7. New: Inventory Valuation v2 (Summary + Paginated List)
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_inventory_valuation_summary_v2(
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_category_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_total_items BIGINT := 0;
    v_total_stok BIGINT := 0;
    v_total_cost NUMERIC := 0;
    v_total_retail NUMERIC := 0;
    v_potential_profit NUMERIC := 0;
    v_potential_margin_pct NUMERIC := 0;
    v_zero_cost_count BIGINT := 0;
    v_by_category JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Ringkasan valuasi inventaris hanya untuk Admin atau Finance';
    END IF;

    WITH base AS (
        SELECT
            i.id,
            COALESCE(k.nama, 'Uncategorized') AS category_name,
            CASE
                WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0)
                ELSE COALESCE(i.stok, 0)
            END::BIGINT AS stok,
            COALESCE(i.harga_beli_terakhir, 0)::NUMERIC AS harga_beli,
            COALESCE(i.harga_jual, 0)::NUMERIC AS harga_jual
        FROM public.inventory i
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        LEFT JOIN public.inventory_stocks s
          ON p_gudang_id IS NOT NULL
         AND s.inventory_id = i.id
         AND s.gudang_id = p_gudang_id
        WHERE i.is_discontinued = false
          AND (p_gudang_id IS NULL OR s.inventory_id IS NOT NULL)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
    )
    SELECT
        COUNT(*)::BIGINT,
        COALESCE(SUM(stok), 0)::BIGINT,
        ROUND(COALESCE(SUM(stok * harga_beli), 0), 2),
        ROUND(COALESCE(SUM(stok * harga_jual), 0), 2),
        COUNT(*) FILTER (WHERE stok > 0 AND harga_beli <= 0)::BIGINT
    INTO
        v_total_items,
        v_total_stok,
        v_total_cost,
        v_total_retail,
        v_zero_cost_count
    FROM base;

    v_potential_profit := v_total_retail - v_total_cost;
    v_potential_margin_pct := CASE WHEN v_total_retail > 0 THEN ROUND((v_potential_profit / v_total_retail) * 100, 2) ELSE 0 END;

    WITH base AS (
        SELECT
            COALESCE(k.nama, 'Uncategorized') AS category_name,
            CASE
                WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0)
                ELSE COALESCE(i.stok, 0)
            END::BIGINT AS stok,
            COALESCE(i.harga_beli_terakhir, 0)::NUMERIC AS harga_beli,
            COALESCE(i.harga_jual, 0)::NUMERIC AS harga_jual
        FROM public.inventory i
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        LEFT JOIN public.inventory_stocks s
          ON p_gudang_id IS NOT NULL
         AND s.inventory_id = i.id
         AND s.gudang_id = p_gudang_id
        WHERE i.is_discontinued = false
          AND (p_gudang_id IS NULL OR s.inventory_id IS NOT NULL)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
    )
    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_by_category
    FROM (
        SELECT
            category_name,
            SUM(stok)::BIGINT AS total_stok,
            ROUND(SUM(stok * harga_beli), 2) AS cost_value,
            ROUND(SUM(stok * harga_jual), 2) AS retail_value
        FROM base
        GROUP BY category_name
        ORDER BY cost_value DESC
        LIMIT 8
    ) t;

    RETURN jsonb_build_object(
        'total_items', v_total_items,
        'total_stok', v_total_stok,
        'total_cost_value', v_total_cost,
        'total_retail_value', v_total_retail,
        'potential_profit', ROUND(v_potential_profit, 2),
        'potential_margin_pct', v_potential_margin_pct,
        'zero_cost_items_count', v_zero_cost_count,
        'by_category', v_by_category
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_inventory_value_v2(
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_category_id uuid DEFAULT NULL::uuid,
    p_search text DEFAULT NULL::text,
    p_sort_by text DEFAULT 'value_desc'::text,
    p_page integer DEFAULT 1,
    p_limit integer DEFAULT 50
)
RETURNS TABLE(
    id uuid, barcode text, nama_barang text, kategori text,
    stok integer, harga_beli numeric, harga_jual numeric,
    total_value numeric, total_retail_value numeric, potential_profit numeric,
    has_zero_cost boolean, total_count bigint
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_limit INTEGER := LEAST(1000, GREATEST(1, COALESCE(p_limit, 50)));
    v_offset INTEGER := (GREATEST(1, COALESCE(p_page, 1)) - 1) * v_limit;
    v_search TEXT := NULLIF(TRIM(COALESCE(p_search, '')), '');
    v_sort TEXT := CASE
        WHEN LOWER(COALESCE(p_sort_by, 'value_desc')) IN ('value_desc', 'stok_desc', 'margin_desc', 'name_asc')
        THEN LOWER(p_sort_by)
        ELSE 'value_desc'
    END;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan nilai inventaris hanya untuk Admin atau Finance';
    END IF;

    RETURN QUERY
    WITH base AS (
        SELECT
            i.id,
            COALESCE(i.kode_barcode, '') AS barcode,
            i.nama_barang,
            COALESCE(k.nama, '-') AS kategori,
            CASE
                WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0)
                ELSE COALESCE(i.stok, 0)
            END::INTEGER AS stok,
            COALESCE(i.harga_beli_terakhir, 0)::NUMERIC AS harga_beli,
            COALESCE(i.harga_jual, 0)::NUMERIC AS harga_jual,
            ROUND((
                CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0) ELSE COALESCE(i.stok, 0) END
                * COALESCE(i.harga_beli_terakhir, 0)
            )::NUMERIC, 2) AS total_value,
            ROUND((
                CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0) ELSE COALESCE(i.stok, 0) END
                * COALESCE(i.harga_jual, 0)
            )::NUMERIC, 2) AS total_retail_value,
            ROUND((
                CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0) ELSE COALESCE(i.stok, 0) END
                * (COALESCE(i.harga_jual, 0) - COALESCE(i.harga_beli_terakhir, 0))
            )::NUMERIC, 2) AS potential_profit,
            (
                (CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(s.stok, 0) ELSE COALESCE(i.stok, 0) END) > 0
                AND COALESCE(i.harga_beli_terakhir, 0) <= 0
            ) AS has_zero_cost
        FROM public.inventory i
        LEFT JOIN public.kategori k ON k.id = i.id_kategori
        LEFT JOIN public.inventory_stocks s
          ON p_gudang_id IS NOT NULL
         AND s.inventory_id = i.id
         AND s.gudang_id = p_gudang_id
        WHERE i.is_discontinued = false
          AND (p_gudang_id IS NULL OR s.inventory_id IS NOT NULL)
          AND (p_category_id IS NULL OR i.id_kategori = p_category_id)
          AND (
              v_search IS NULL
              OR i.nama_barang ILIKE '%' || v_search || '%'
              OR COALESCE(i.kode_barcode, '') ILIKE '%' || v_search || '%'
          )
    )
    SELECT
        b.id,
        b.barcode,
        b.nama_barang,
        b.kategori,
        b.stok,
        b.harga_beli,
        b.harga_jual,
        b.total_value,
        b.total_retail_value,
        b.potential_profit,
        b.has_zero_cost,
        COUNT(*) OVER()::BIGINT AS total_count
    FROM base b
    ORDER BY
        CASE WHEN v_sort = 'value_desc' THEN b.total_value ELSE NULL END DESC NULLS LAST,
        CASE WHEN v_sort = 'stok_desc' THEN b.stok ELSE NULL END DESC NULLS LAST,
        CASE WHEN v_sort = 'margin_desc' THEN b.potential_profit ELSE NULL END DESC NULLS LAST,
        b.nama_barang ASC,
        b.id ASC
    LIMIT v_limit OFFSET v_offset;
END;
$function$;

-- ============================================================
-- 8. New: Stock Mutations Summary v1 & Paginated v2 (uses LIMIT + 1)
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_stock_mutations_summary_v1(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_tipe text DEFAULT NULL::text,
    p_search text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_start_utc TIMESTAMP;
    v_end_utc TIMESTAMP;
    v_tipe TEXT := NULLIF(UPPER(TRIM(COALESCE(p_tipe, ''))), '');
    v_search TEXT := NULLIF(TRIM(COALESCE(p_search, '')), '');
    v_total_in BIGINT := 0;
    v_total_out BIGINT := 0;
    v_adj_count BIGINT := 0;
    v_shrink_qty BIGINT := 0;
    v_shrink_value NUMERIC := 0;
    v_mutation_count BIGINT := 0;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Ringkasan mutasi stok hanya untuk Admin atau Finance';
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

    WITH enriched AS (
        SELECT
            UPPER(COALESCE(sm.tipe, '')) AS raw_tipe,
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
            ABS(COALESCE(sm.qty, 0))::BIGINT AS abs_qty,
            COALESCE(i.harga_beli_terakhir, 0)::NUMERIC AS harga_beli
        FROM public.stock_movements sm
        LEFT JOIN public.inventory i ON i.id = sm.inventory_id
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
          AND (v_tipe IS NULL OR UPPER(COALESCE(sm.tipe, '')) = v_tipe)
          AND (
              v_search IS NULL
              OR COALESCE(i.nama_barang, '') ILIKE '%' || v_search || '%'
              OR COALESCE(i.kode_barcode, '') ILIKE '%' || v_search || '%'
              OR COALESCE(sm.referensi, '') ILIKE '%' || v_search || '%'
          )
    )
    SELECT
        COALESCE(SUM(abs_qty) FILTER (WHERE direction = 'in'), 0)::BIGINT,
        COALESCE(SUM(abs_qty) FILTER (WHERE direction = 'out'), 0)::BIGINT,
        COUNT(*) FILTER (WHERE raw_tipe = 'ADJUSTMENT')::BIGINT,
        COALESCE(SUM(abs_qty) FILTER (WHERE raw_tipe = 'ADJUSTMENT' AND direction = 'out'), 0)::BIGINT,
        ROUND(COALESCE(SUM(abs_qty * harga_beli) FILTER (WHERE raw_tipe = 'ADJUSTMENT' AND direction = 'out'), 0), 2),
        COUNT(*)::BIGINT
    INTO
        v_total_in,
        v_total_out,
        v_adj_count,
        v_shrink_qty,
        v_shrink_value,
        v_mutation_count
    FROM enriched;

    RETURN jsonb_build_object(
        'total_in', v_total_in,
        'total_out', v_total_out,
        'net_change', v_total_in - v_total_out,
        'adjustment_count', v_adj_count,
        'shrinkage_qty', v_shrink_qty,
        'shrinkage_value', v_shrink_value,
        'mutation_count', v_mutation_count
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_stock_mutations_v2(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date,
    p_gudang_id uuid DEFAULT NULL::uuid,
    p_tipe text DEFAULT NULL::text,
    p_search text DEFAULT NULL::text,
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
    v_tipe TEXT := NULLIF(UPPER(TRIM(COALESCE(p_tipe, ''))), '');
    v_search TEXT := NULLIF(TRIM(COALESCE(p_search, '')), '');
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
      AND (v_tipe IS NULL OR UPPER(COALESCE(sm.tipe, '')) = v_tipe)
      AND (
          v_search IS NULL
          OR COALESCE(i.nama_barang, '') ILIKE '%' || v_search || '%'
          OR COALESCE(i.kode_barcode, '') ILIKE '%' || v_search || '%'
          OR COALESCE(sm.referensi, '') ILIKE '%' || v_search || '%'
      )
    ORDER BY sm.created_at DESC, sm.id DESC
    LIMIT (v_limit + 1) OFFSET v_offset;
END;
$function$;

-- ============================================================
-- 9. Enhance get_analytics_returns_v2 (Return Rate %, COGS, Daily Trend)
-- ============================================================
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
    v_total_revenue_returned NUMERIC := 0;
    v_return_cogs NUMERIC := 0;
    v_total_transactions INTEGER := 0;
    v_gross_sales NUMERIC := 0;
    v_total_sales_tx BIGINT := 0;
    v_return_rate_rev NUMERIC := 0;
    v_return_rate_tx NUMERIC := 0;
    v_top_items JSONB;
    v_reasons JSONB;
    v_daily_trend JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Laporan retur hanya untuk Admin atau Finance';
    END IF;

    SELECT
        COALESCE(SUM(pri.harga_final * pri.qty), 0),
        COALESCE(SUM(pri.cost_at_sale * pri.qty), 0),
        COUNT(DISTINCT pr.id)
    INTO v_total_revenue_returned, v_return_cogs, v_total_transactions
    FROM public.penjualan_return pr
    JOIN public.penjualan_return_items pri ON pr.id = pri.penjualan_return_id
    WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id);

    SELECT
        COALESCE(SUM(p.total), 0),
        COUNT(p.id)::BIGINT
    INTO v_gross_sales, v_total_sales_tx
    FROM public.penjualan p
    WHERE p.status IN ('paid', 'completed')
      AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
      AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id);

    v_return_rate_rev := CASE WHEN v_gross_sales > 0 THEN ROUND((v_total_revenue_returned / v_gross_sales) * 100, 2) ELSE 0 END;
    v_return_rate_tx := CASE WHEN v_total_sales_tx > 0 THEN ROUND((v_total_transactions::NUMERIC / v_total_sales_tx) * 100, 2) ELSE 0 END;

    WITH sold_by_item AS (
        SELECT pi.inventory_id, SUM(pi.qty)::BIGINT AS sold_qty
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.inventory_id
    )
    SELECT COALESCE(jsonb_agg(item_agg), '[]'::jsonb)
    INTO v_top_items
    FROM (
        SELECT
            pri.inventory_id,
            COALESCE(i.kode_barcode, '') AS barcode,
            pri.nama_barang,
            SUM(pri.qty)::integer AS total_qty,
            ROUND(SUM(pri.harga_final * pri.qty)::numeric, 2) AS total_value,
            COALESCE(sbi.sold_qty, 0)::BIGINT AS total_sold_qty,
            CASE
                WHEN COALESCE(sbi.sold_qty, 0) > 0
                THEN ROUND((SUM(pri.qty)::NUMERIC / sbi.sold_qty) * 100, 2)
                ELSE NULL
            END AS return_rate_pct
        FROM public.penjualan_return pr
        JOIN public.penjualan_return_items pri ON pr.id = pri.penjualan_return_id
        LEFT JOIN public.inventory i ON i.id = pri.inventory_id
        LEFT JOIN sold_by_item sbi ON sbi.inventory_id = pri.inventory_id
        WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
        GROUP BY pri.inventory_id, i.kode_barcode, pri.nama_barang, sbi.sold_qty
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

    SELECT COALESCE(jsonb_agg(trend_agg), '[]'::jsonb)
    INTO v_daily_trend
    FROM (
        SELECT
            to_char(pr.tanggal, 'YYYY-MM-DD') AS date,
            COUNT(DISTINCT pr.id)::integer AS return_count,
            ROUND(COALESCE(SUM(pri.harga_final * pri.qty), 0)::numeric, 2) AS return_value
        FROM public.penjualan_return pr
        JOIN public.penjualan_return_items pri ON pri.penjualan_return_id = pr.id
        WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
        GROUP BY pr.tanggal
        ORDER BY pr.tanggal ASC
    ) trend_agg;

    RETURN jsonb_build_object(
        'kpi', jsonb_build_object(
            'total_revenue_returned', ROUND(COALESCE(v_total_revenue_returned, 0), 2),
            'return_cogs', ROUND(COALESCE(v_return_cogs, 0), 2),
            'total_transactions', COALESCE(v_total_transactions, 0),
            'gross_sales', ROUND(v_gross_sales, 2),
            'total_sales_transactions', v_total_sales_tx,
            'return_rate_revenue_pct', v_return_rate_rev,
            'return_rate_tx_pct', v_return_rate_tx
        ),
        'top_items', v_top_items,
        'reasons', v_reasons,
        'daily_trend', v_daily_trend
    );
END;
$function$;

-- ============================================================
-- 10. New RPCs for "Insight Bisnis" Tab (Branches, Members, Promos, Suppliers)
-- ============================================================

-- 10a. Branch Leaderboard (with central_operational_expense reconciliation)
CREATE OR REPLACE FUNCTION public.get_analytics_branches_v1(
    p_start_date date DEFAULT NULL::date,
    p_end_date date DEFAULT NULL::date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
    v_branches JSONB;
    v_central_op_expense NUMERIC := 0;
    v_totals JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Perbandingan cabang hanya untuk Admin atau Finance';
    END IF;

    SELECT COALESCE(SUM(po.nominal), 0)
    INTO v_central_op_expense
    FROM public.pengeluaran_operasional po
    WHERE po.gudang_id IS NULL
      AND (p_start_date IS NULL OR po.tanggal >= p_start_date)
      AND (p_end_date IS NULL OR po.tanggal <= p_end_date);

    WITH sales_by_g AS (
        SELECT
            p.gudang_id,
            COALESCE(SUM(p.total), 0)::NUMERIC AS gross_sales,
            COUNT(p.id)::BIGINT AS tx_count
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
        GROUP BY p.gudang_id
    ),
    cogs_by_g AS (
        SELECT
            p.gudang_id,
            COALESCE(SUM(pi.cost_at_sale * pi.qty), 0)::NUMERIC AS gross_cogs
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
        GROUP BY p.gudang_id
    ),
    ret_by_g AS (
        SELECT
            pr.gudang_id,
            COALESCE(SUM(pri.harga_final * pri.qty), 0)::NUMERIC AS return_value,
            COALESCE(SUM(pri.cost_at_sale * pri.qty), 0)::NUMERIC AS return_cogs
        FROM public.penjualan_return pr
        JOIN public.penjualan_return_items pri ON pri.penjualan_return_id = pr.id
        WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
        GROUP BY pr.gudang_id
    ),
    op_by_g AS (
        SELECT
            po.gudang_id,
            COALESCE(SUM(po.nominal), 0)::NUMERIC AS operational_expense
        FROM public.pengeluaran_operasional po
        WHERE po.gudang_id IS NOT NULL
          AND (p_start_date IS NULL OR po.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR po.tanggal <= p_end_date)
        GROUP BY po.gudang_id
    ),
    inv_by_g AS (
        SELECT
            s.gudang_id,
            COALESCE(SUM(s.stok * COALESCE(i.harga_beli_terakhir, 0)), 0)::NUMERIC AS inventory_value
        FROM public.inventory_stocks s
        JOIN public.inventory i ON i.id = s.inventory_id
        WHERE i.is_discontinued = false
        GROUP BY s.gudang_id
    ),
    branch_rows AS (
        SELECT
            g.id AS gudang_id,
            g.kode_gudang,
            g.nama AS nama_gudang,
            g.tipe::TEXT AS tipe_gudang,
            ROUND(COALESCE(s.gross_sales, 0), 2) AS gross_sales,
            ROUND(COALESCE(r.return_value, 0), 2) AS return_value,
            ROUND(COALESCE(s.gross_sales, 0) - COALESCE(r.return_value, 0), 2) AS net_sales,
            ROUND(
                (COALESCE(s.gross_sales, 0) - COALESCE(r.return_value, 0))
                - GREATEST(0, COALESCE(c.gross_cogs, 0) - COALESCE(r.return_cogs, 0)),
                2
            ) AS gross_profit,
            CASE
                WHEN (COALESCE(s.gross_sales, 0) - COALESCE(r.return_value, 0)) > 0
                THEN ROUND((
                    (
                        (COALESCE(s.gross_sales, 0) - COALESCE(r.return_value, 0))
                        - GREATEST(0, COALESCE(c.gross_cogs, 0) - COALESCE(r.return_cogs, 0))
                    ) / (COALESCE(s.gross_sales, 0) - COALESCE(r.return_value, 0))
                ) * 100, 2)
                ELSE 0
            END AS margin_pct,
            ROUND(COALESCE(o.operational_expense, 0), 2) AS operational_expense,
            ROUND(
                (
                    (COALESCE(s.gross_sales, 0) - COALESCE(r.return_value, 0))
                    - GREATEST(0, COALESCE(c.gross_cogs, 0) - COALESCE(r.return_cogs, 0))
                ) - COALESCE(o.operational_expense, 0),
                2
            ) AS net_operating_profit,
            COALESCE(s.tx_count, 0)::BIGINT AS transaction_count,
            CASE
                WHEN COALESCE(s.tx_count, 0) > 0
                THEN ROUND(COALESCE(s.gross_sales, 0) / s.tx_count, 2)
                ELSE 0
            END AS atv,
            ROUND(COALESCE(inv.inventory_value, 0), 2) AS inventory_value,
            CASE
                WHEN COALESCE(s.gross_sales, 0) > 0
                THEN ROUND((COALESCE(r.return_value, 0) / s.gross_sales) * 100, 2)
                ELSE 0
            END AS return_rate_pct
        FROM public.gudang g
        LEFT JOIN sales_by_g s ON s.gudang_id = g.id
        LEFT JOIN cogs_by_g c ON c.gudang_id = g.id
        LEFT JOIN ret_by_g r ON r.gudang_id = g.id
        LEFT JOIN op_by_g o ON o.gudang_id = g.id
        LEFT JOIN inv_by_g inv ON inv.gudang_id = g.id
        WHERE g.is_active = true
        ORDER BY net_sales DESC, g.nama ASC
    )
    SELECT
        COALESCE(jsonb_agg(row_to_json(br)), '[]'::jsonb),
        jsonb_build_object(
            'gross_sales', ROUND(COALESCE(SUM(br.gross_sales), 0), 2),
            'return_value', ROUND(COALESCE(SUM(br.return_value), 0), 2),
            'net_sales', ROUND(COALESCE(SUM(br.net_sales), 0), 2),
            'gross_profit', ROUND(COALESCE(SUM(br.gross_profit), 0), 2),
            'operational_expense', ROUND(COALESCE(SUM(br.operational_expense), 0) + v_central_op_expense, 2),
            'net_operating_profit', ROUND(COALESCE(SUM(br.gross_profit), 0) - (COALESCE(SUM(br.operational_expense), 0) + v_central_op_expense), 2),
            'transaction_count', COALESCE(SUM(br.transaction_count), 0)::BIGINT,
            'inventory_value', ROUND(COALESCE(SUM(br.inventory_value), 0), 2)
        )
    INTO v_branches, v_totals
    FROM branch_rows br;

    RETURN jsonb_build_object(
        'branches', v_branches,
        'central_operational_expense', ROUND(v_central_op_expense, 2),
        'totals', v_totals
    );
END;
$function$;

-- 10b. Member & Loyalty Analytics
CREATE OR REPLACE FUNCTION public.get_analytics_members_v1(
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
    v_by_tier JSONB;
    v_top_members JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik member hanya untuk Admin atau Finance';
    END IF;

    WITH tx AS (
        SELECT
            p.id,
            p.member_id,
            COALESCE(p.total, 0) AS total,
            COALESCE(p.discount_member_amount, 0) AS member_discount,
            COALESCE(p.points_earned, 0) AS points_earned,
            COALESCE(p.points_redeemed, 0) AS points_redeemed
        FROM public.penjualan p
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
    ),
    member_visits AS (
        SELECT member_id, COUNT(*) AS visits
        FROM tx
        WHERE member_id IS NOT NULL
        GROUP BY member_id
    )
    SELECT jsonb_build_object(
        'member_sales', ROUND(COALESCE(SUM(total) FILTER (WHERE member_id IS NOT NULL), 0), 2),
        'non_member_sales', ROUND(COALESCE(SUM(total) FILTER (WHERE member_id IS NULL), 0), 2),
        'member_tx', COUNT(*) FILTER (WHERE member_id IS NOT NULL)::BIGINT,
        'non_member_tx', COUNT(*) FILTER (WHERE member_id IS NULL)::BIGINT,
        'member_atv', ROUND(COALESCE(AVG(total) FILTER (WHERE member_id IS NOT NULL), 0), 2),
        'non_member_atv', ROUND(COALESCE(AVG(total) FILTER (WHERE member_id IS NULL), 0), 2),
        'member_share_pct', CASE
            WHEN COALESCE(SUM(total), 0) > 0
            THEN ROUND((COALESCE(SUM(total) FILTER (WHERE member_id IS NOT NULL), 0) / SUM(total)) * 100, 2)
            ELSE 0
        END,
        'active_members_count', COALESCE((SELECT COUNT(*) FROM member_visits), 0)::BIGINT,
        'repeat_members_count', COALESCE((SELECT COUNT(*) FROM member_visits WHERE visits >= 2), 0)::BIGINT,
        'repeat_rate_pct', CASE
            WHEN COALESCE((SELECT COUNT(*) FROM member_visits), 0) > 0
            THEN ROUND((
                COALESCE((SELECT COUNT(*) FROM member_visits WHERE visits >= 2), 0)::NUMERIC
                / (SELECT COUNT(*) FROM member_visits)
            ) * 100, 2)
            ELSE 0
        END,
        'total_member_discount', ROUND(COALESCE(SUM(member_discount), 0), 2),
        'points_earned', COALESCE(SUM(points_earned), 0)::BIGINT,
        'points_redeemed', COALESCE(SUM(points_redeemed), 0)::BIGINT
    )
    INTO v_summary
    FROM tx;

    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_by_tier
    FROM (
        SELECT
            COALESCE(mt.name, 'Tanpa Tier') AS tier_name,
            COUNT(DISTINCT m.id)::BIGINT AS member_count,
            COUNT(p.id)::BIGINT AS tx_count,
            ROUND(COALESCE(SUM(p.total), 0), 2) AS total_sales,
            ROUND(COALESCE(AVG(p.total), 0), 2) AS atv
        FROM public.penjualan p
        JOIN public.members m ON m.id = p.member_id
        LEFT JOIN public.member_tiers mt ON mt.id = m.tier_id
        WHERE p.status IN ('paid', 'completed')
          AND p.member_id IS NOT NULL
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY mt.id, mt.name
        ORDER BY total_sales DESC
    ) t;

    SELECT COALESCE(jsonb_agg(row_to_json(t)), '[]'::jsonb)
    INTO v_top_members
    FROM (
        SELECT
            m.id AS member_id,
            m.name,
            m.whatsapp_number,
            COALESCE(mt.name, 'Reguler') AS tier_name,
            COUNT(p.id)::BIGINT AS tx_count,
            ROUND(COALESCE(SUM(p.total), 0), 2) AS total_sales,
            COALESCE(m.points, 0)::BIGINT AS points
        FROM public.penjualan p
        JOIN public.members m ON m.id = p.member_id
        LEFT JOIN public.member_tiers mt ON mt.id = m.tier_id
        WHERE p.status IN ('paid', 'completed')
          AND p.member_id IS NOT NULL
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY m.id, m.name, m.whatsapp_number, mt.name, m.points
        ORDER BY total_sales DESC, tx_count DESC
        LIMIT 10
    ) t;

    RETURN jsonb_build_object(
        'summary', v_summary,
        'by_tier', v_by_tier,
        'top_members', v_top_members
    );
END;
$function$;

-- 10c. Promo & Discount Analytics (transparent separation + uplift)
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

    -- Exact actual discounts (no promosi fan-out)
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

    -- Estimated campaign performance (each campaign isolated, comparing during vs prior window)
    SELECT COALESCE(jsonb_agg(row_to_json(c_agg)), '[]'::jsonb)
    INTO v_campaigns
    FROM (
        SELECT
            pr.id AS promosi_id,
            pr.nama,
            pr.status,
            pr.is_member_only,
            pr.tanggal_mulai,
            pr.tanggal_selesai,
            (SELECT COUNT(*)::INTEGER FROM public.promosi_items pi_cnt WHERE pi_cnt.promosi_id = pr.id) AS item_count,
            COALESCE(during.sold_qty, 0)::BIGINT AS sold_qty,
            ROUND(COALESCE(during.net_revenue, 0), 2) AS net_revenue,
            ROUND(COALESCE(during.discount_given, 0), 2) AS discount_given,
            ROUND(COALESCE(during.profit_after_discount, 0), 2) AS profit_after_discount,
            CASE
                WHEN COALESCE(during.net_revenue, 0) > 0
                THEN ROUND((during.profit_after_discount / during.net_revenue) * 100, 2)
                ELSE 0
            END AS margin_pct,
            ROUND((COALESCE(during.sold_qty, 0)::NUMERIC / GREATEST(1, (LEAST(COALESCE(p_end_date, pr.tanggal_selesai), pr.tanggal_selesai) - GREATEST(COALESCE(p_start_date, pr.tanggal_mulai), pr.tanggal_mulai) + 1))), 2) AS avg_daily_qty_during,
            ROUND((COALESCE(prior.sold_qty, 0)::NUMERIC / GREATEST(1, (pr.tanggal_selesai - pr.tanggal_mulai + 1))), 2) AS avg_daily_qty_before,
            CASE
                WHEN COALESCE(prior.sold_qty, 0) > 0 THEN ROUND(
                    (
                        (COALESCE(during.sold_qty, 0)::NUMERIC / GREATEST(1, (LEAST(COALESCE(p_end_date, pr.tanggal_selesai), pr.tanggal_selesai) - GREATEST(COALESCE(p_start_date, pr.tanggal_mulai), pr.tanggal_mulai) + 1)))
                        - (prior.sold_qty::NUMERIC / GREATEST(1, (pr.tanggal_selesai - pr.tanggal_mulai + 1)))
                    ) / (prior.sold_qty::NUMERIC / GREATEST(1, (pr.tanggal_selesai - pr.tanggal_mulai + 1))) * 100,
                    1
                )
                ELSE NULL
            END AS uplift_pct
        FROM public.promosi pr
        LEFT JOIN LATERAL (
            SELECT
                SUM(pi.qty)::BIGINT AS sold_qty,
                SUM(pi.harga_final * pi.qty)::NUMERIC AS net_revenue,
                SUM(GREATEST(0, COALESCE(pi.diskon, pi.harga_jual - pi.harga_final, 0)) * pi.qty)::NUMERIC AS discount_given,
                SUM((pi.harga_final - pi.cost_at_sale) * pi.qty)::NUMERIC AS profit_after_discount
            FROM public.promosi_items pmi
            JOIN public.penjualan_items pi ON pi.inventory_id = pmi.inventory_id
            JOIN public.penjualan p ON p.id = pi.penjualan_id
            WHERE pmi.promosi_id = pr.id
              AND p.status IN ('paid', 'completed')
              AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
              AND p.tanggal >= GREATEST(pr.tanggal_mulai, COALESCE(p_start_date, pr.tanggal_mulai))
              AND p.tanggal <= LEAST(pr.tanggal_selesai, COALESCE(p_end_date, pr.tanggal_selesai))
        ) during ON true
        LEFT JOIN LATERAL (
            SELECT
                SUM(pi.qty)::BIGINT AS sold_qty
            FROM public.promosi_items pmi
            JOIN public.penjualan_items pi ON pi.inventory_id = pmi.inventory_id
            JOIN public.penjualan p ON p.id = pi.penjualan_id
            WHERE pmi.promosi_id = pr.id
              AND p.status IN ('paid', 'completed')
              AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
              AND p.tanggal >= (pr.tanggal_mulai - GREATEST(1, (pr.tanggal_selesai - pr.tanggal_mulai + 1)))
              AND p.tanggal < pr.tanggal_mulai
        ) prior ON true
        WHERE (p_start_date IS NULL OR pr.tanggal_selesai >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal_mulai <= p_end_date)
        ORDER BY pr.tanggal_mulai DESC, net_revenue DESC
        LIMIT 30
    ) c_agg;

    -- Top 15 discounted items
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

-- 10d. Supplier Performance (includes pembelian_return & unmapped manual bucket)
CREATE OR REPLACE FUNCTION public.get_analytics_suppliers_v1(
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
    v_suppliers JSONB;
    v_summary JSONB;
BEGIN
    IF current_setting('role', true) <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND NOT public.is_finance_or_admin() THEN
        RAISE EXCEPTION 'Akses ditolak: Analitik supplier hanya untuk Admin atau Finance';
    END IF;

    WITH latest_item_supplier AS (
        SELECT DISTINCT ON (pbi.inventory_id)
            pbi.inventory_id,
            pb.supplier_id
        FROM public.pembelian_items pbi
        JOIN public.pembelian pb ON pb.id = pbi.pembelian_id
        WHERE pb.supplier_id IS NOT NULL
        ORDER BY pbi.inventory_id, pb.tanggal DESC, pb.created_at DESC NULLS LAST
    ),
    purchases_by_sup AS (
        SELECT
            pb.supplier_id,
            COUNT(pb.id)::BIGINT AS purchase_count,
            COALESCE(SUM(COALESCE(pb.total_supplier, pb.total_sistem, 0)), 0)::NUMERIC AS gross_purchase_total
        FROM public.pembelian pb
        WHERE pb.supplier_id IS NOT NULL
          AND (p_start_date IS NULL OR pb.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pb.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR pb.gudang_id = p_gudang_id)
        GROUP BY pb.supplier_id
    ),
    purchase_ret_by_sup AS (
        SELECT
            pr.supplier_id,
            COALESCE(SUM(pri.qty), 0)::BIGINT AS purchase_return_qty,
            COALESCE(SUM(pri.harga_final * pri.qty), 0)::NUMERIC AS purchase_return_total
        FROM public.pembelian_return pr
        JOIN public.pembelian_return_items pri ON pri.pembelian_return_id = pr.id
        WHERE pri.voided_at IS NULL
          AND (p_start_date IS NULL OR pr.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
        GROUP BY pr.supplier_id
    ),
    sales_by_item AS (
        SELECT
            pi.inventory_id,
            SUM(pi.qty)::BIGINT AS sold_qty,
            SUM(pi.harga_final * pi.qty)::NUMERIC AS sales_revenue,
            SUM((pi.harga_final - pi.cost_at_sale) * pi.qty)::NUMERIC AS gross_profit
        FROM public.penjualan_items pi
        JOIN public.penjualan p ON p.id = pi.penjualan_id
        WHERE p.status IN ('paid', 'completed')
          AND (p_start_date IS NULL OR p.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR p.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR p.gudang_id = p_gudang_id)
        GROUP BY pi.inventory_id
    ),
    cust_ret_by_item AS (
        SELECT
            pri.inventory_id,
            SUM(pri.qty)::BIGINT AS cust_ret_qty,
            SUM(pri.harga_final * pri.qty)::NUMERIC AS cust_ret_value
        FROM public.penjualan_return pr
        JOIN public.penjualan_return_items pri ON pri.penjualan_return_id = pr.id
        WHERE (p_start_date IS NULL OR pr.tanggal >= p_start_date)
          AND (p_end_date IS NULL OR pr.tanggal <= p_end_date)
          AND (p_gudang_id IS NULL OR pr.gudang_id = p_gudang_id)
        GROUP BY pri.inventory_id
    ),
    item_rollup AS (
        SELECT
            lis.supplier_id,
            COALESCE(SUM(si.sales_revenue), 0)::NUMERIC AS sales_revenue,
            COALESCE(SUM(si.gross_profit), 0)::NUMERIC AS gross_profit,
            COALESCE(SUM(cri.cust_ret_qty), 0)::BIGINT AS customer_return_qty,
            COALESCE(SUM(cri.cust_ret_value), 0)::NUMERIC AS customer_return_value,
            COUNT(*) FILTER (
                WHERE (CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(ist.stok, 0) ELSE COALESCE(i.stok, 0) END) > 0
                  AND COALESCE(si.sold_qty, 0) = 0
            )::BIGINT AS dead_stock_count,
            COALESCE(SUM(
                CASE
                    WHEN (CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(ist.stok, 0) ELSE COALESCE(i.stok, 0) END) > 0
                     AND COALESCE(si.sold_qty, 0) = 0
                    THEN (CASE WHEN p_gudang_id IS NOT NULL THEN COALESCE(ist.stok, 0) ELSE COALESCE(i.stok, 0) END) * COALESCE(i.harga_beli_terakhir, 0)
                    ELSE 0
                END
            ), 0)::NUMERIC AS dead_stock_capital
        FROM public.inventory i
        LEFT JOIN latest_item_supplier lis ON lis.inventory_id = i.id
        LEFT JOIN sales_by_item si ON si.inventory_id = i.id
        LEFT JOIN cust_ret_by_item cri ON cri.inventory_id = i.id
        LEFT JOIN public.inventory_stocks ist
          ON p_gudang_id IS NOT NULL
         AND ist.inventory_id = i.id
         AND ist.gudang_id = p_gudang_id
        WHERE i.is_discontinued = false
        GROUP BY lis.supplier_id
    ),
    sup_rows AS (
        -- Known suppliers
        SELECT
            s.id AS supplier_id,
            s.nama AS supplier_nama,
            s.is_active,
            COALESCE(pb.purchase_count, 0)::BIGINT AS purchase_count,
            ROUND(COALESCE(pb.gross_purchase_total, 0), 2) AS gross_purchase_total,
            COALESCE(prt.purchase_return_qty, 0)::BIGINT AS purchase_return_qty,
            ROUND(COALESCE(prt.purchase_return_total, 0), 2) AS purchase_return_total,
            ROUND(GREATEST(0, COALESCE(pb.gross_purchase_total, 0) - COALESCE(prt.purchase_return_total, 0)), 2) AS net_purchase_total,
            ROUND(COALESCE(ir.sales_revenue, 0), 2) AS sales_revenue,
            ROUND(COALESCE(ir.gross_profit, 0), 2) AS gross_profit,
            CASE
                WHEN COALESCE(ir.sales_revenue, 0) > 0
                THEN ROUND((ir.gross_profit / ir.sales_revenue) * 100, 2)
                ELSE 0
            END AS margin_pct,
            COALESCE(ir.customer_return_qty, 0)::BIGINT AS customer_return_qty,
            ROUND(COALESCE(ir.customer_return_value, 0), 2) AS customer_return_value,
            COALESCE(ir.dead_stock_count, 0)::BIGINT AS dead_stock_count,
            ROUND(COALESCE(ir.dead_stock_capital, 0), 2) AS dead_stock_capital,
            false AS is_unmapped
        FROM public.supplier s
        LEFT JOIN purchases_by_sup pb ON pb.supplier_id = s.id
        LEFT JOIN purchase_ret_by_sup prt ON prt.supplier_id = s.id
        LEFT JOIN item_rollup ir ON ir.supplier_id = s.id
        WHERE COALESCE(pb.purchase_count, 0) > 0
           OR COALESCE(prt.purchase_return_qty, 0) > 0
           OR COALESCE(ir.sales_revenue, 0) > 0
           OR COALESCE(ir.dead_stock_count, 0) > 0

        UNION ALL

        -- Unmapped manual-input items bucket
        SELECT
            NULL::UUID AS supplier_id,
            'Tanpa Riwayat Pembelian / Manual'::TEXT AS supplier_nama,
            true AS is_active,
            0::BIGINT AS purchase_count,
            0::NUMERIC AS gross_purchase_total,
            0::BIGINT AS purchase_return_qty,
            0::NUMERIC AS purchase_return_total,
            0::NUMERIC AS net_purchase_total,
            ROUND(ir.sales_revenue, 2) AS sales_revenue,
            ROUND(ir.gross_profit, 2) AS gross_profit,
            CASE
                WHEN ir.sales_revenue > 0 THEN ROUND((ir.gross_profit / ir.sales_revenue) * 100, 2)
                ELSE 0
            END AS margin_pct,
            ir.customer_return_qty,
            ROUND(ir.customer_return_value, 2) AS customer_return_value,
            ir.dead_stock_count,
            ROUND(ir.dead_stock_capital, 2) AS dead_stock_capital,
            true AS is_unmapped
        FROM item_rollup ir
        WHERE ir.supplier_id IS NULL
          AND (ir.sales_revenue > 0 OR ir.dead_stock_count > 0 OR ir.customer_return_qty > 0)
    ),
    ordered AS (
        SELECT * FROM sup_rows
        ORDER BY is_unmapped ASC, sales_revenue DESC, net_purchase_total DESC, supplier_nama ASC
    )
    SELECT
        COALESCE((SELECT jsonb_agg(row_to_json(o)) FROM ordered o), '[]'::jsonb),
        jsonb_build_object(
            'active_suppliers', COALESCE((SELECT COUNT(*) FROM ordered WHERE NOT is_unmapped), 0)::BIGINT,
            'total_gross_purchase', ROUND(COALESCE((SELECT SUM(gross_purchase_total) FROM ordered), 0), 2),
            'total_purchase_return', ROUND(COALESCE((SELECT SUM(purchase_return_total) FROM ordered), 0), 2),
            'total_net_purchase', ROUND(COALESCE((SELECT SUM(net_purchase_total) FROM ordered), 0), 2),
            'best_margin_supplier', (
                SELECT supplier_nama FROM ordered
                WHERE NOT is_unmapped AND sales_revenue > 0
                ORDER BY margin_pct DESC, gross_profit DESC
                LIMIT 1
            ),
            'highest_return_supplier', (
                SELECT supplier_nama FROM ordered
                WHERE NOT is_unmapped AND (purchase_return_total + customer_return_value) > 0
                ORDER BY (purchase_return_total + customer_return_value) DESC
                LIMIT 1
            )
        )
    INTO v_suppliers, v_summary;

    RETURN jsonb_build_object(
        'summary', v_summary,
        'suppliers', v_suppliers
    );
END;
$function$;

-- ============================================================
-- 11. Explicit Grants (Strictly authenticated Admin/Finance + service_role)
-- ============================================================
REVOKE ALL ON FUNCTION public.get_analytics_dashboard_v2(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_dashboard_v2(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_sales_trend_v2(date, date, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_sales_trend_v2(date, date, text, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_heatmap_v1(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_heatmap_v1(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_profit_reconciliation_v1(date, date, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_profit_reconciliation_v1(date, date, uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_top_selling_items_v3(date, date, uuid, uuid, text, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_top_selling_items_v3(date, date, uuid, uuid, text, text, text, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_inventory_valuation_summary_v2(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inventory_valuation_summary_v2(uuid, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_inventory_value_v2(uuid, uuid, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_inventory_value_v2(uuid, uuid, text, text, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_stock_mutations_summary_v1(date, date, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_stock_mutations_summary_v1(date, date, uuid, text, text) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_stock_mutations_v2(date, date, uuid, text, text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_stock_mutations_v2(date, date, uuid, text, text, integer, integer) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_returns_v2(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_returns_v2(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_branches_v1(date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_branches_v1(date, date) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_members_v1(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_members_v1(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_promos_v1(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_promos_v1(date, date, uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_analytics_suppliers_v1(date, date, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_analytics_suppliers_v1(date, date, uuid) TO authenticated, service_role;
