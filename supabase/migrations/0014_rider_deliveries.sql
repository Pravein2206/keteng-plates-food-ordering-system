-- Sprint 3 (#57–#61). Apply after 0013. US08 will assign and reassign this same field.
begin;

alter table public.orders
  add column rider_id uuid references auth.users(id) on delete set null;

-- Only the current assignment grants access. Keep the actor and time of each
-- successful rider action even when the order advances or is reassigned.
create table public.rider_delivery_events (
  order_id bigint not null references public.orders(id) on delete cascade,
  status text not null check (status in ('delivering', 'delivered')),
  rider_id uuid not null,
  occurred_at timestamptz not null,
  primary key (order_id, status)
);

create table public.rider_search_limits (
  rider_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null check (attempts > 0)
);

alter table public.rider_delivery_events enable row level security;
alter table public.rider_search_limits enable row level security;
revoke all on public.rider_delivery_events, public.rider_search_limits from public, anon, authenticated;

-- Staff and riders share the same transition rules. The staff RPC still checks
-- for the staff role. Riders may act only through the scoped RPC below.
create or replace function public.check_order_fulfillment_transition()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_role text := auth.jwt() -> 'app_metadata' ->> 'role';
  v_expected_next_status text;
begin
  if v_actor is null or v_role is null or v_role not in ('staff', 'rider')
    or (v_role = 'rider' and old.rider_id is distinct from v_actor)
  then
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
  new.fulfillment_updated_by := v_actor;
  return new;
end;
$function$;

revoke all on function public.check_order_fulfillment_transition() from public, anon, authenticated;

-- A null target is a lookup. All requests, including misses, count against
-- the same account-wide limit even when a client calls PostgREST directly.
create function public.rider_delivery(
  p_reference text,
  p_next_status text default null,
  p_confirmed boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rider uuid := auth.uid();
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_attempts integer;
  v_order public.orders%rowtype;
begin
  if v_rider is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'rider'
    or coalesce((auth.jwt() ->> 'exp')::bigint, 0) <= extract(epoch from v_now)
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  insert into public.rider_search_limits as limits (rider_id, window_start, attempts)
  values (v_rider, v_now, 1)
  on conflict (rider_id) do update
  set attempts = case when limits.window_start <= v_now - interval '1 minute'
                      then 1 else least(limits.attempts + 1, 16) end,
      window_start = case when limits.window_start <= v_now - interval '1 minute'
                          then v_now else limits.window_start end
  returning attempts into v_attempts;

  if v_attempts > 15 then
    return '{"result":"limited"}'::jsonb;
  end if;

  if p_next_status is not null and (
    p_next_status not in ('delivering', 'delivered')
    or (p_next_status = 'delivered' and p_confirmed is distinct from true)
  ) then
    return '{"result":"invalid"}'::jsonb;
  end if;

  -- Lock the same row US08 changes. A concurrent reassignment or payment
  -- reversal must take effect before an update can proceed.
  select * into v_order
  from public.orders
  where reference = p_reference and rider_id = v_rider and payment_status = 'verified'
  for update;

  if not found then
    return '{"result":"missing"}'::jsonb;
  end if;

  if p_next_status is not null then
    if v_order.fulfillment_status = p_next_status then
      return '{"result":"conflict"}'::jsonb;
    end if;

    begin
      update public.orders
      set fulfillment_status = p_next_status
      where id = v_order.id
      returning * into v_order;
    exception when sqlstate '22023' then
      -- The transition trigger rejected a skipped, stale or backward action.
      return '{"result":"conflict"}'::jsonb;
    end;

    insert into public.rider_delivery_events (order_id, status, rider_id, occurred_at)
    values (v_order.id, v_order.fulfillment_status, v_order.fulfillment_updated_by, v_order.fulfillment_updated_at);
  end if;

  return pg_catalog.jsonb_build_object(
    'result', 'found',
    'reference', v_order.reference,
    'address', v_order.delivery_address,
    'batch', v_order.delivery_batch_label,
    'fulfillmentStatus', v_order.fulfillment_status
  );
end;
$function$;

revoke all on function public.rider_delivery(text, text, boolean) from public, anon;
grant execute on function public.rider_delivery(text, text, boolean) to authenticated;

commit;
