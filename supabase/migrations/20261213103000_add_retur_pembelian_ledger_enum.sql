-- Add RETUR_PEMBELIAN to public.ledger_sumber enum (must commit in its own transaction before functions/triggers reference it)
ALTER TYPE public.ledger_sumber ADD VALUE IF NOT EXISTS 'RETUR_PEMBELIAN';
