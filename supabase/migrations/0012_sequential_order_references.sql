-- Sprint 3 (#62–#65). Apply after 0009 and only after clients accept both formats.
-- The first numeric reference must be 0001. Stop if a previous rollout used numbers.
begin;

lock table public.orders in access exclusive mode;

do $preconditions$
begin
  if pg_catalog.to_regprocedure('public.submit_order_with_customer_access_token(uuid,jsonb,jsonb,text)') is null
    or pg_catalog.to_regprocedure('public.get_customer_order_tracking(text,text)') is null
  then
    raise exception 'Apply secure checkout and tracking migrations through 0009 first';
  end if;

  if exists (select 1 from public.orders where reference ~ '^[0-9]+$') then
    raise exception 'Numeric order references already exist. Reconcile the counter before rollout';
  end if;
end;
$preconditions$;

-- A single transactional row serializes allocation. Unlike nextval(), the
-- increment rolls back if order items or customer access registration fail.
create table public.order_reference_counter (
  singleton boolean primary key default true check (singleton),
  last_number bigint not null check (last_number >= 0)
);
alter table public.order_reference_counter enable row level security;
revoke all on public.order_reference_counter from public, anon, authenticated;
insert into public.order_reference_counter (last_number) values (0);

create function public.assign_order_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_number bigint;
begin
  if new.reference is not null then
    raise exception 'Order references are assigned by the database' using errcode = '22023';
  end if;

  select last_number into strict v_number
  from public.order_reference_counter
  where singleton
  for update;

  -- Two requests can pass submit_order's first lookup together. After waiting
  -- for the lock, skip a duplicate insert so its existing fallback verifies
  -- the payload and returns the original reference and total without a gap.
  if exists (select 1 from public.orders where idempotency_key = new.idempotency_key) then
    return null;
  end if;

  v_number := v_number + 1;
  update public.order_reference_counter set last_number = v_number where singleton;
  new.reference := pg_catalog.lpad(v_number::text, greatest(4, pg_catalog.length(v_number::text)), '0');
  return new;
end;
$function$;

revoke all on function public.assign_order_reference() from public, anon, authenticated;

-- Keep the existing NOT NULL and UNIQUE constraints and all historical rows.
alter table public.orders alter column reference drop default;
drop function public.generate_order_reference();
create trigger assign_order_reference
before insert on public.orders
for each row execute function public.assign_order_reference();

commit;
