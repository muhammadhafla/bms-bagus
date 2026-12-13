-- ==========================================================
-- Migration: 20261213124500_add_cancelled_status_to_print_jobs.sql
-- Description:
--   Menambahkan status 'Cancelled' pada CHECK constraint public.print_jobs
--   agar antrean cetak yang stuck di Pending / Printing dapat dibatalkan.
-- ==========================================================

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'print_jobs_status_check'
      AND conrelid = 'public.print_jobs'::regclass
  ) THEN
    ALTER TABLE public.print_jobs DROP CONSTRAINT print_jobs_status_check;
  END IF;
END $$;

ALTER TABLE public.print_jobs
  ADD CONSTRAINT print_jobs_status_check
  CHECK (status IN ('Pending', 'Printing', 'Done', 'Failed', 'Cancelled'))
  NOT VALID;

ALTER TABLE public.print_jobs
  VALIDATE CONSTRAINT print_jobs_status_check;
