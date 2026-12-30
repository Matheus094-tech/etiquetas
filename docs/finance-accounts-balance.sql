-- Additive migration for persisted account balances and overdraft metadata.
ALTER TABLE public.finance_accounts ADD COLUMN IF NOT EXISTS overdraft_limit_cents bigint CHECK (overdraft_limit_cents >= 0);
ALTER TABLE public.finance_accounts ADD COLUMN IF NOT EXISTS balance_checked_on date;
