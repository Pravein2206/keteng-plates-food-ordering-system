-- US05 follow-up: remember when staff messaged the customer on WhatsApp about a
-- rejected payment, so every staff member can see it has been done.
-- Run in Supabase SQL Editor after 0005, once.
--
-- Note: the app only knows that staff OPENED WhatsApp with the message. It cannot
-- know whether they pressed send inside WhatsApp.

alter table public.orders
  add column customer_messaged_at timestamptz,
  add constraint orders_messaged_only_when_rejected
    check (customer_messaged_at is null or payment_status = 'rejected');

-- Staff only: record (or update) the time the customer was messaged.
create function public.mark_customer_messaged(p_order_id bigint)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_messaged_at timestamptz;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  update public.orders
  set customer_messaged_at = pg_catalog.now()
  where id = p_order_id
    and payment_status = 'rejected'
  returning customer_messaged_at into v_messaged_at;

  if v_messaged_at is null then
    raise exception 'Payment status changed' using errcode = '22023';
  end if;

  return v_messaged_at;
end;
$function$;

revoke all on function public.mark_customer_messaged(bigint) from public, anon;
grant execute on function public.mark_customer_messaged(bigint) to authenticated;

-- Same as in 0005, but every decision now also clears customer_messaged_at,
-- so an undone or new rejection starts as "not messaged yet".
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
  v_note text;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  v_note := nullif(pg_catalog.btrim(p_note), '');
  if v_note is not null and pg_catalog.length(v_note) > 300 then
    raise exception 'Invalid review' using errcode = '22023';
  end if;

  select orders.payment_status
  into v_status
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

  if p_action = 'reject' and v_status = 'pending_review' then
    if p_reason is null
      or p_reason not in ('wrong_amount', 'payment_not_received', 'unclear_receipt', 'other')
      or (p_reason = 'other' and v_note is null)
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
    update public.orders
    set payment_status = 'pending_review',
        reviewed_at = null,
        reviewed_by = null,
        rejection_reason = null,
        rejection_note = null,
        customer_messaged_at = null
    where id = p_order_id;
    return 'pending_review';
  end if;

  raise exception 'Payment status changed' using errcode = '22023';
end;
$function$;
