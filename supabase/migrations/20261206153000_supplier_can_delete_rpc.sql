-- Add RPC to check whether a supplier has related pembelian or pembelian_return transactions

CREATE OR REPLACE FUNCTION public.check_supplier_can_delete(p_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_pembelian_count BIGINT := 0;
  v_return_count BIGINT := 0;
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin_or_lead_warehouse() THEN
    RAISE EXCEPTION 'Forbidden: Anda tidak memiliki akses memeriksa transaksi supplier.';
  END IF;

  SELECT COUNT(*) INTO v_pembelian_count
  FROM public.pembelian
  WHERE supplier_id = p_id;

  SELECT COUNT(*) INTO v_return_count
  FROM public.pembelian_return
  WHERE supplier_id = p_id;

  RETURN jsonb_build_object(
    'can_delete', (v_pembelian_count + v_return_count) = 0,
    'pembelian_count', v_pembelian_count,
    'return_count', v_return_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.check_supplier_can_delete(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_supplier_can_delete(UUID) TO authenticated;
