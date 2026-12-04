-- ===========================================================================
-- REMOVE SAMPLE ORDERS (development database only)
--
-- Deletes only the orders added by sample-orders.sql (marked {"sample": true}).
-- Other orders are kept. This cannot be undone.
--
-- How to run: Supabase dashboard > SQL Editor > paste this file > Run.
-- ===========================================================================

delete from public.orders
where idempotency_payload ->> 'sample' = 'true';
