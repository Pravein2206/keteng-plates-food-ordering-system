-- US08 (#71–#74). Apply after 0014. Assignment changes only orders.rider_id.
begin;

-- Shared eligibility rules for both reads and writes. The view is private to
-- the staff RPCs, and keeps the original address and saved batch label.
create view public.dispatch_candidates with (security_invoker = true) as
select id, reference, created_at, delivery_batch_id, delivery_batch_label, delivery_address,
       payment_status, fulfillment_status, rider_id,
       (created_at at time zone 'Asia/Kuala_Lumpur')::date as local_day,
       pg_catalog.regexp_replace(delivery_address, '^[[:space:]]+|[[:space:]]+$', '', 'g') as stop_address
from public.orders
where payment_status = 'verified'
  and fulfillment_status not in ('delivered', 'received_by_customer');

revoke all on public.dispatch_candidates from public, anon, authenticated;

create function public.get_staff_dispatch(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff'
    or coalesce((auth.jwt() ->> 'exp')::bigint, 0) <= extract(epoch from pg_catalog.now())
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  return pg_catalog.jsonb_build_object(
    'orders', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', id, 'reference', reference, 'createdAt', created_at,
        'batchId', delivery_batch_id, 'batchLabel', delivery_batch_label,
        'address', delivery_address, 'paymentStatus', payment_status,
        'status', fulfillment_status, 'riderId', rider_id
      ) order by delivery_batch_id, id)
      from public.dispatch_candidates where local_day = p_date
    ), '[]'::jsonb),
    'riders', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id', id, 'label', coalesce(email, id::text)
      ) order by email, id)
      from auth.users
      where raw_app_meta_data ->> 'role' = 'rider'
        and deleted_at is null and (banned_until is null or banned_until <= pg_catalog.now())
    ), '[]'::jsonb)
  );
end;
$function$;

create function public.assign_dispatch_rider(
  p_date date,
  p_batch_id text,
  p_address text,
  p_rider_id uuid,
  p_expected jsonb,
  p_order_id bigint default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_snapshot jsonb;
  v_ids bigint[];
begin
  if auth.uid() is null or (auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff'
    or coalesce((auth.jwt() ->> 'exp')::bigint, 0) <= extract(epoch from pg_catalog.now())
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  -- Lock the account against role changes or deletion until the assignment commits.
  perform 1 from auth.users
  where id = p_rider_id and raw_app_meta_data ->> 'role' = 'rider'
    and deleted_at is null and (banned_until is null or banned_until <= pg_catalog.now())
  for share;
  if not found then return 'invalid_rider'; end if;

  -- Lock the whole current stop, or one explicitly selected order, in ID order.
  -- Compare the complete snapshot after waiting so stale requests never partially apply.
  select pg_catalog.array_agg(id), pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id', id, 'riderId', rider_id, 'status', fulfillment_status
  ) order by id)
  into v_ids, v_snapshot
  from (
    select id, rider_id, fulfillment_status from public.dispatch_candidates
    where local_day = p_date and delivery_batch_id = p_batch_id and stop_address = p_address
      and (p_order_id is null or id = p_order_id)
    order by id for update
  ) as locked;

  if v_ids is null or v_snapshot is distinct from p_expected then return 'conflict'; end if;

  update public.orders set rider_id = p_rider_id
  where id = any(v_ids) and rider_id is distinct from p_rider_id;
  return 'assigned';
end;
$function$;

revoke all on function public.get_staff_dispatch(date) from public, anon;
revoke all on function public.assign_dispatch_rider(date,text,text,uuid,jsonb,bigint) from public, anon;
grant execute on function public.get_staff_dispatch(date) to authenticated;
grant execute on function public.assign_dispatch_rider(date,text,text,uuid,jsonb,bigint) to authenticated;

commit;
