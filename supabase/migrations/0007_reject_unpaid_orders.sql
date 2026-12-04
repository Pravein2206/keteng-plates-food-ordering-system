-- Follow-up to US05 (added during US06): staff can reject an order that never got a
-- receipt (e.g. not paid in time, delivery time passed, customer asked to cancel).
-- Run in Supabase SQL Editor after 0006, once.
--
-- What changes:
--   1. "Rejected" no longer needs a receipt. Needs review and Verified still do.
--   2. Three new rejection reasons for orders without a receipt.
--   3. review_payment: Reject is allowed from Awaiting receipt (only with the
--      no-receipt reasons, or Other), and Undo of such a rejection goes back to
--      Awaiting receipt instead of Needs review.
-- Guests still cannot upload a receipt to a rejected order: the storage rule and
-- attach_payment_receipt only accept orders that are Awaiting receipt.

-- 1. A receipt is required for Needs review and Verified, forbidden for Awaiting
--    receipt, and optional for Rejected.
alter table public.orders
  drop constraint orders_receipt_matches_status,
  add constraint orders_receipt_matches_status
    check (
      (payment_status = 'awaiting_receipt' and receipt_path is null)
      or (payment_status in ('pending_review', 'verified') and receipt_path is not null)
      or payment_status = 'rejected'
    );

-- 2. Allowed rejection reasons (the first four come from 0005).
alter table public.orders
  drop constraint orders_rejection_reason_check,
  add constraint orders_rejection_reason_check
    check (
      rejection_reason is null
      or rejection_reason in (
        'wrong_amount', 'payment_not_received', 'unclear_receipt',
        'not_paid_in_time', 'delivery_time_passed', 'customer_cancelled',
        'other'
      )
    );

-- 3. Same as in 0006, plus rejecting orders that have no receipt.
create or replace function public.review_payment(
  p_order_id bigint,
  p_action text,
  p_reason text default null,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_status text;
  v_has_receipt boolean;
  v_note text;
  v_back_to text;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  v_note := nullif(pg_catalog.btrim(p_note), '');
  if v_note is not null and pg_catalog.length(v_note) > 300 then
    raise exception 'Invalid review' using errcode = '22023';
  end if;

  select orders.payment_status, orders.receipt_path is not null
  into v_status, v_has_receipt
  from public.orders as orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found' using errcode = '22023';
  end if;

  if p_action = 'verify' and v_status = 'pending_review' then
    update public.orders
    set payment_status = 'verified',
        reviewed_at = pg_catalog.now(),
        reviewed_by = auth.uid(),
        rejection_reason = null,
        rejection_note = null,
        customer_messaged_at = null
    where id = p_order_id;
    return 'verified';
  end if;

  if p_action = 'reject' and v_status in ('pending_review', 'awaiting_receipt') then
    -- Receipt reasons for orders with a receipt; no-receipt reasons for orders without.
    if p_reason is null
      or (p_reason = 'other' and v_note is null)
      or (v_status = 'pending_review'
          and p_reason not in ('wrong_amount', 'payment_not_received', 'unclear_receipt', 'other'))
      or (v_status = 'awaiting_receipt'
          and p_reason not in ('not_paid_in_time', 'delivery_time_passed', 'customer_cancelled', 'other'))
    then
      raise exception 'Invalid review' using errcode = '22023';
    end if;

    update public.orders
    set payment_status = 'rejected',
        reviewed_at = pg_catalog.now(),
        reviewed_by = auth.uid(),
        rejection_reason = p_reason,
        rejection_note = v_note,
        customer_messaged_at = null
    where id = p_order_id;
    return 'rejected';
  end if;

  if p_action = 'undo' and v_status in ('verified', 'rejected') then
    -- Without a receipt the order goes back to waiting for one.
    v_back_to := case when v_has_receipt then 'pending_review' else 'awaiting_receipt' end;

    update public.orders
    set payment_status = v_back_to,
        reviewed_at = null,
        reviewed_by = null,
        rejection_reason = null,
        rejection_note = null,
        customer_messaged_at = null
    where id = p_order_id;
    return v_back_to;
  end if;

  raise exception 'Payment status changed' using errcode = '22023';
end;
$function$;
