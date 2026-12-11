-- Optimize RLS helper functions by marking them STABLE so Postgres planner
-- can cache their results per statement instead of re-evaluating per row.
DO $$
BEGIN
  IF to_regprocedure('public.is_admin()') IS NOT NULL THEN
    ALTER FUNCTION public.is_admin() STABLE;
  END IF;
  IF to_regprocedure('public.is_finance_or_admin()') IS NOT NULL THEN
    ALTER FUNCTION public.is_finance_or_admin() STABLE;
  END IF;
  IF to_regprocedure('public.has_any_role(text[])') IS NOT NULL THEN
    ALTER FUNCTION public.has_any_role(text[]) STABLE;
  END IF;
  IF to_regprocedure('public.get_auth_user_default_gudang()') IS NOT NULL THEN
    ALTER FUNCTION public.get_auth_user_default_gudang() STABLE;
  END IF;
  IF to_regprocedure('public.is_admin_or_lead_warehouse()') IS NOT NULL THEN
    ALTER FUNCTION public.is_admin_or_lead_warehouse() STABLE;
  END IF;
END $$;
