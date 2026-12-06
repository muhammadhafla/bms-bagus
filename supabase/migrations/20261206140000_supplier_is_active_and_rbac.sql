-- Add is_active column to public.supplier and align RLS policies with RBAC

ALTER TABLE public.supplier
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS idx_supplier_is_active_nama
  ON public.supplier (is_active, nama);

ALTER TABLE public.supplier ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "supplier_select_admin" ON public.supplier;
DROP POLICY IF EXISTS "supplier_insert_admin" ON public.supplier;
DROP POLICY IF EXISTS "supplier_update_admin" ON public.supplier;
DROP POLICY IF EXISTS "supplier_delete_admin" ON public.supplier;

DROP POLICY IF EXISTS "supplier_select_authenticated" ON public.supplier;
DROP POLICY IF EXISTS "supplier_insert_lead_or_admin" ON public.supplier;
DROP POLICY IF EXISTS "supplier_update_lead_or_admin" ON public.supplier;
DROP POLICY IF EXISTS "supplier_delete_lead_or_admin" ON public.supplier;

CREATE POLICY "supplier_select_authenticated"
  ON public.supplier
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "supplier_insert_lead_or_admin"
  ON public.supplier
  FOR INSERT
  TO authenticated
  WITH CHECK ((SELECT public.is_admin_or_lead_warehouse()));

CREATE POLICY "supplier_update_lead_or_admin"
  ON public.supplier
  FOR UPDATE
  TO authenticated
  USING ((SELECT public.is_admin_or_lead_warehouse()))
  WITH CHECK ((SELECT public.is_admin_or_lead_warehouse()));

CREATE POLICY "supplier_delete_lead_or_admin"
  ON public.supplier
  FOR DELETE
  TO authenticated
  USING ((SELECT public.is_admin_or_lead_warehouse()));
