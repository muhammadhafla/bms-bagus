-- Add atomic, admin-only batch discontinue/reactivate RPC for inventory catalog

CREATE OR REPLACE FUNCTION public.set_inventory_discontinued_batch(
  p_ids UUID[],
  p_is_discontinued BOOLEAN
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_user_id UUID;
  v_unique_ids UUID[];
  v_total_found INT := 0;
  v_updated_count INT := 0;
  v_skipped_count INT := 0;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL OR NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized: Hanya admin yang memiliki hak akses mengubah status discontinue barang.';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT u_id), ARRAY[]::UUID[])
  INTO v_unique_ids
  FROM unnest(COALESCE(p_ids, ARRAY[]::UUID[])) AS u_id
  WHERE u_id IS NOT NULL;

  IF COALESCE(array_length(v_unique_ids, 1), 0) = 0 THEN
    RETURN jsonb_build_object(
      'success', true,
      'updated_count', 0,
      'skipped_count', 0,
      'is_discontinued', p_is_discontinued
    );
  END IF;

  SELECT COUNT(*)
  INTO v_total_found
  FROM public.inventory
  WHERE id = ANY(v_unique_ids);

  UPDATE public.inventory
  SET is_discontinued = p_is_discontinued,
      discontinued_at = CASE WHEN p_is_discontinued THEN NOW() ELSE NULL END,
      discontinued_by = CASE WHEN p_is_discontinued THEN v_user_id ELSE NULL END,
      updated_by = v_user_id,
      updated_at = NOW()
  WHERE id = ANY(v_unique_ids)
    AND COALESCE(is_discontinued, false) IS DISTINCT FROM p_is_discontinued;

  GET DIAGNOSTICS v_updated_count = ROW_COUNT;
  v_skipped_count := GREATEST(v_total_found - v_updated_count, 0);

  RETURN jsonb_build_object(
    'success', true,
    'updated_count', v_updated_count,
    'skipped_count', v_skipped_count,
    'is_discontinued', p_is_discontinued
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_inventory_discontinued_batch(UUID[], BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_inventory_discontinued_batch(UUID[], BOOLEAN) TO authenticated;
