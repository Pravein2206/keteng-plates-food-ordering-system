-- Sprint 3 (#52–#56). Apply after 0009. Keep historical rows and their metadata intact.
begin;

alter table public.orders
  drop constraint orders_fulfillment_status_check,
  add constraint orders_fulfillment_status_check check (
    fulfillment_status in (
      'not_started', 'preparing', 'ready_for_delivery', 'out_for_delivery',
      'received_by_customer', 'delivering', 'delivered'
    )
  );

-- The existing trigger runs on every actual status change, including direct updates.
create or replace function public.check_order_fulfillment_transition()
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

  v_expected_next_status := case
    when old.fulfillment_status in ('not_started', 'preparing', 'ready_for_delivery') then 'delivering'
    when old.fulfillment_status in ('out_for_delivery', 'delivering') then 'delivered'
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

create or replace function public.advance_order_fulfillment(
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

  if p_next_status is null or p_next_status not in ('delivering', 'delivered') then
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

  -- A second request sees the committed state after waiting for the row lock.
  -- Same-state updates would bypass the change trigger, so reject them here.
  if p_next_status = v_fulfillment_status then
    raise exception 'Fulfillment status changed' using errcode = '22023';
  end if;

  update public.orders
  set fulfillment_status = p_next_status
  where id = p_order_id;

  return p_next_status;
end;
$function$;

revoke all on function public.advance_order_fulfillment(bigint, text) from public, anon;
grant execute on function public.advance_order_fulfillment(bigint, text) to authenticated;

commit;
