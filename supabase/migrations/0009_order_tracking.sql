-- US07: token-protected customer tracking and staff-only fulfillment progress.
-- Apply once after migrations 0005, 0006, 0007 and 0008.

do $migration_preconditions$
begin
  if pg_catalog.to_regclass('public.order_customer_access') is null
    or pg_catalog.to_regprocedure('public.get_customer_payment_status(text,text)') is null
    or pg_catalog.to_regprocedure('public.review_payment(bigint,text,text,text)') is null
  then
    raise exception 'Apply migrations 0005 through 0008 before migration 0009';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_attribute as attributes
    where attributes.attrelid = 'public.orders'::regclass
      and attributes.attname = 'customer_messaged_at'
      and not attributes.attisdropped
  ) then
    raise exception 'Apply migration 0006_customer_messaged.sql before migration 0009';
  end if;
end;
$migration_preconditions$;

alter table public.orders
  add column fulfillment_status text not null default 'not_started'
    check (
      fulfillment_status in (
        'not_started',
        'preparing',
        'ready_for_delivery',
        'out_for_delivery',
        'received_by_customer'
      )
    ),
  add column fulfillment_updated_at timestamptz,
  add column fulfillment_updated_by uuid,
  add constraint orders_fulfillment_requires_verified_payment
    check (fulfillment_status = 'not_started' or payment_status = 'verified'),
  add constraint orders_fulfillment_metadata_matches_status
    check (
      (fulfillment_status = 'not_started'
        and fulfillment_updated_at is null
        and fulfillment_updated_by is null)
      or
      (fulfillment_status <> 'not_started'
        and fulfillment_updated_at is not null
        and fulfillment_updated_by is not null)
    );

create index orders_fulfillment_status_idx
  on public.orders (fulfillment_status, created_at desc);

-- A verified payment cannot be undone after any fulfillment stage begins,
-- including by another privileged database function or direct SQL update.
create function public.prevent_payment_undo_after_preparation()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if old.fulfillment_status <> 'not_started'
    and old.payment_status = 'verified'
    and new.payment_status is distinct from old.payment_status
  then
    raise exception 'Payment status cannot be undone after preparation starts'
      using errcode = '22023';
  end if;

  return new;
end;
$function$;

revoke all on function public.prevent_payment_undo_after_preparation() from public, anon, authenticated;

create trigger orders_prevent_payment_undo_after_preparation
  before update of payment_status on public.orders
  for each row
  execute function public.prevent_payment_undo_after_preparation();

-- Enforce sequencing even if another database function writes the order row.
-- The database records the actor and time only when the stage actually changes.
create function public.check_order_fulfillment_transition()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_staff_id uuid := auth.uid();
  v_expected_next_status text;
begin
  if v_staff_id is null or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if old.payment_status <> 'verified' or new.payment_status <> 'verified' then
    raise exception 'Order payment is not verified' using errcode = '22023';
  end if;

  v_expected_next_status := case old.fulfillment_status
    when 'not_started' then 'preparing'
    when 'preparing' then 'ready_for_delivery'
    when 'ready_for_delivery' then 'out_for_delivery'
    when 'out_for_delivery' then 'received_by_customer'
    else null
  end;

  if v_expected_next_status is null or new.fulfillment_status is distinct from v_expected_next_status then
    raise exception 'Fulfillment status changed' using errcode = '22023';
  end if;

  new.fulfillment_updated_at := pg_catalog.clock_timestamp();
  new.fulfillment_updated_by := v_staff_id;
  return new;
end;
$function$;

revoke all on function public.check_order_fulfillment_transition() from public, anon, authenticated;

create trigger orders_check_fulfillment_transition
  before update of fulfillment_status on public.orders
  for each row
  when (old.fulfillment_status is distinct from new.fulfillment_status)
  execute function public.check_order_fulfillment_transition();

-- Customer capability lookup: return only statuses and customer-safe rejection
-- information. For Other, the typed reason is customer-facing. Optional notes
-- attached to preset reasons are private.
create function public.get_customer_order_tracking(
  p_order_reference text,
  p_customer_access_token text
)
returns table (
  payment_status text,
  fulfillment_status text,
  rejection_reason text,
  rejection_note text,
  can_upload_receipt boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_customer_access_token_hash text;
begin
  if p_customer_access_token is null
    or p_customer_access_token !~ '^[0-9a-f]{64}$'
  then
    return;
  end if;

  v_customer_access_token_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(p_customer_access_token, 'UTF8'), 'sha256'),
    'hex'
  );

  return query
  select
    orders.payment_status,
    orders.fulfillment_status,
    case
      when orders.receipt_path is not null and orders.payment_status = 'rejected'
        then orders.rejection_reason
      else null
    end,
    case
      when orders.receipt_path is not null
        and orders.payment_status = 'rejected'
        and orders.rejection_reason = 'other'
        then orders.rejection_note
      else null
    end,
    (
      (orders.payment_status = 'awaiting_receipt' and orders.receipt_path is null)
      or (orders.payment_status = 'rejected' and orders.receipt_path is not null)
    )
  from public.orders as orders
  join public.order_customer_access as access on access.order_id = orders.id
  where orders.reference = p_order_reference
    and access.token_hash = v_customer_access_token_hash;
end;
$function$;

revoke all on function public.get_customer_order_tracking(text, text) from public;
grant execute on function public.get_customer_order_tracking(text, text) to anon, authenticated;

-- Lock the order before checking payment or replaying the current stage. On
-- an actual update, the trigger checks the next stage and records metadata.
create function public.advance_order_fulfillment(
  p_order_id bigint,
  p_next_status text
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment_status text;
  v_fulfillment_status text;
begin
  if (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff'
    or auth.uid() is null
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if p_next_status is null or p_next_status not in (
    'preparing',
    'ready_for_delivery',
    'out_for_delivery',
    'received_by_customer'
  ) then
    raise exception 'Invalid fulfillment status' using errcode = '22023';
  end if;

  select orders.payment_status, orders.fulfillment_status
  into v_payment_status, v_fulfillment_status
  from public.orders as orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found' using errcode = '22023';
  end if;

  if v_payment_status <> 'verified' then
    raise exception 'Order payment is not verified' using errcode = '22023';
  end if;

  if p_next_status = v_fulfillment_status then
    return v_fulfillment_status;
  end if;

  update public.orders
  set fulfillment_status = p_next_status
  where id = p_order_id;

  return p_next_status;
end;
$function$;

revoke all on function public.advance_order_fulfillment(bigint, text) from public, anon;
grant execute on function public.advance_order_fulfillment(bigint, text) to authenticated;
