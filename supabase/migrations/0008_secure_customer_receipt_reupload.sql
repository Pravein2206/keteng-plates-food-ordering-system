-- US05 follow-up: secure customer status checks and receipt replacement.
-- Apply after 0007_reject_unpaid_orders.sql. Do not apply before reviewing the
-- complete US05/US06 migration sequence.
--
-- The browser sends the original random customer token over HTTPS in RPC/POST
-- bodies. Trusted database functions hash it before matching the stored digest.
-- Storage uploads use short-lived grant IDs, never the token or its digest.

do $migration_preconditions$
declare
  v_receipt_constraint text;
begin
  select pg_catalog.pg_get_constraintdef(constraints.oid)
  into v_receipt_constraint
  from pg_catalog.pg_constraint as constraints
  where constraints.conrelid = 'public.orders'::regclass
    and constraints.conname = 'orders_receipt_matches_status';

  if v_receipt_constraint is null
    or pg_catalog.strpos(v_receipt_constraint, 'rejected') = 0
  then
    raise exception 'Apply migration 0007_reject_unpaid_orders.sql before migration 0008';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_attribute as attributes
    where attributes.attrelid = 'public.orders'::regclass
      and attributes.attname = 'customer_messaged_at'
      and not attributes.attisdropped
  ) then
    raise exception 'Apply migration 0006_customer_messaged.sql before migration 0008';
  end if;
end;
$migration_preconditions$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.order_customer_access (
  order_id bigint primary key references public.orders (id) on delete cascade,
  token_hash text not null unique
    check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default pg_catalog.now()
);

alter table public.order_customer_access enable row level security;
revoke all on public.order_customer_access from public, anon, authenticated;

create table public.customer_receipt_upload_grants (
  upload_grant_id uuid primary key default pg_catalog.gen_random_uuid(),
  order_id bigint not null references public.orders (id) on delete cascade,
  file_extension text not null check (file_extension in ('jpg', 'png', 'pdf')),
  created_at timestamptz not null default pg_catalog.now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  check (expires_at > created_at)
);

alter table public.customer_receipt_upload_grants enable row level security;
revoke all on public.customer_receipt_upload_grants from public, anon, authenticated;

create index customer_receipt_upload_grants_order_created_idx
  on public.customer_receipt_upload_grants (order_id, created_at);

-- New checkouts must register their customer access hash atomically with order
-- creation. The original submit_order remains the internal, ungranted function.
create function public.submit_order_with_customer_access_token(
  p_idempotency_key uuid,
  p_items jsonb,
  p_delivery jsonb,
  p_customer_access_token text
)
returns table (outcome text, order_reference text, total_sen bigint)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_outcome text;
  v_order_reference text;
  v_total_sen bigint;
  v_order_id bigint;
  v_existing_hash text;
  v_customer_access_token_hash text;
begin
  if p_customer_access_token is null
    or p_customer_access_token !~ '^[0-9a-f]{64}$'
  then
    raise exception 'Invalid customer access credential' using errcode = '22023';
  end if;

  v_customer_access_token_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(p_customer_access_token, 'UTF8'), 'sha256'),
    'hex'
  );

  select submitted.outcome, submitted.order_reference, submitted.total_sen
  into v_outcome, v_order_reference, v_total_sen
  from public.submit_order(p_idempotency_key, p_items, p_delivery) as submitted;

  if v_outcome = 'conflict' then
    return query select v_outcome, v_order_reference, v_total_sen;
    return;
  end if;

  select orders.id
  into v_order_id
  from public.orders as orders
  where orders.idempotency_key = p_idempotency_key
    and orders.reference = v_order_reference;

  if v_order_id is null then
    raise exception 'Order could not be confirmed' using errcode = '22023';
  end if;

  if v_outcome = 'created' then
    insert into public.order_customer_access (order_id, token_hash)
    values (v_order_id, v_customer_access_token_hash)
    on conflict (order_id) do nothing;
  end if;

  select access.token_hash
  into v_existing_hash
  from public.order_customer_access as access
  where access.order_id = v_order_id;

  if v_existing_hash is null or v_existing_hash is distinct from v_customer_access_token_hash then
    raise exception 'Customer access is unavailable' using errcode = '42501';
  end if;

  return query select v_outcome, v_order_reference, v_total_sen;
end;
$function$;

-- Prevent guest clients from bypassing the access-hash registration wrapper.
revoke all on function public.submit_order(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.submit_order_with_customer_access_token(uuid, jsonb, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.submit_order_with_customer_access_token(uuid, jsonb, jsonb, text)
  to anon, authenticated;

-- Disable the original reference-only attachment RPC from 0005.
revoke all on function public.attach_payment_receipt(text, text, text)
  from public, anon, authenticated;

-- Only an order's capability holder can ask for its payment status. The result
-- deliberately excludes delivery details, contact details and payment data.
create function public.get_customer_payment_status(
  p_order_reference text,
  p_customer_access_token text
)
returns table (
  payment_status text,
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
    case when orders.receipt_path is not null then orders.rejection_reason else null end,
    case
      when orders.receipt_path is not null and orders.rejection_reason = 'other'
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

revoke all on function public.get_customer_payment_status(text, text) from public;
grant execute on function public.get_customer_payment_status(text, text) to anon, authenticated;

-- Create a short-lived, single-object upload grant after verifying the customer
-- capability. The grant ID is not the customer token and expires after 10 min.
create function public.create_customer_receipt_upload_grant(
  p_order_reference text,
  p_customer_access_token text,
  p_file_extension text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id bigint;
  v_payment_status text;
  v_receipt_path text;
  v_now timestamptz := pg_catalog.now();
  v_upload_grant_id uuid;
  v_customer_access_token_hash text;
  v_upload_attempts bigint;
begin
  if p_customer_access_token is null
    or p_customer_access_token !~ '^[0-9a-f]{64}$'
    or p_file_extension is null
    or p_file_extension not in ('jpg', 'png', 'pdf')
  then
    raise exception 'Invalid receipt upload request' using errcode = '22023';
  end if;

  v_customer_access_token_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(p_customer_access_token, 'UTF8'), 'sha256'),
    'hex'
  );

  select orders.id, orders.payment_status, orders.receipt_path
  into v_order_id, v_payment_status, v_receipt_path
  from public.orders as orders
  join public.order_customer_access as access on access.order_id = orders.id
  where orders.reference = p_order_reference
    and access.token_hash = v_customer_access_token_hash;

  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select orders.payment_status, orders.receipt_path
  into v_payment_status, v_receipt_path
  from public.orders as orders
  where orders.id = v_order_id
  for update;

  if not (
    (v_payment_status = 'awaiting_receipt' and v_receipt_path is null)
    or (v_payment_status = 'rejected' and v_receipt_path is not null)
  ) then
    raise exception 'Receipt upload is not available' using errcode = '22023';
  end if;

  -- Prune old grant metadata only; receipt objects are retained.
  delete from public.customer_receipt_upload_grants as grants
  where grants.order_id = v_order_id
    and grants.created_at < v_now - interval '24 hours';

  select pg_catalog.count(*)
  into v_upload_attempts
  from public.customer_receipt_upload_grants as grants
  where grants.order_id = v_order_id
    and grants.created_at >= v_now - interval '24 hours';

  if v_upload_attempts >= 5 then
    raise exception 'Receipt upload limit reached' using errcode = '22023';
  end if;

  insert into public.customer_receipt_upload_grants (
    order_id,
    file_extension,
    expires_at
  )
  values (
    v_order_id,
    p_file_extension,
    v_now + interval '10 minutes'
  )
  returning upload_grant_id into v_upload_grant_id;

  return v_upload_grant_id;
end;
$function$;

revoke all on function public.create_customer_receipt_upload_grant(text, text, text) from public;
grant execute on function public.create_customer_receipt_upload_grant(text, text, text)
  to anon, authenticated;

-- Storage RLS can validate the temporary grant in the object path without
-- receiving the customer's token. The bucket remains private and staff-only
-- reads from 0005 remain unchanged.
create or replace function public.can_upload_payment_receipt(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    pg_catalog.array_length(storage.foldername(p_object_name), 1) = 2
    and pg_catalog.lower(storage.extension(p_object_name)) in ('jpg', 'png', 'pdf')
    and exists (
      select 1
      from public.customer_receipt_upload_grants as grants
      join public.orders as orders on orders.id = grants.order_id
      where grants.upload_grant_id::text = (storage.foldername(p_object_name))[2]
        and orders.reference = (storage.foldername(p_object_name))[1]
        and grants.file_extension = pg_catalog.lower(storage.extension(p_object_name))
        and grants.consumed_at is null
        and grants.expires_at > pg_catalog.now()
        and (
          (orders.payment_status = 'awaiting_receipt' and orders.receipt_path is null)
          or (orders.payment_status = 'rejected' and orders.receipt_path is not null)
        )
    )
    and not exists (
      select 1
      from storage.objects as objects
      where objects.bucket_id = 'payment-receipts'
        and pg_catalog.starts_with(
          objects.name,
          (storage.foldername(p_object_name))[1] || '/'
            || (storage.foldername(p_object_name))[2] || '/'
        )
    );
$function$;

revoke all on function public.can_upload_payment_receipt(text) from public;
grant execute on function public.can_upload_payment_receipt(text) to anon, authenticated;

-- Attach the upload only while the matching grant and customer capability are
-- valid. A replacement clears the old rejection and returns to pending review;
-- customer code has no operation that can mark an order verified.
create function public.attach_customer_payment_receipt(
  p_order_reference text,
  p_receipt_path text,
  p_payment_reference text,
  p_customer_access_token text,
  p_upload_grant_id uuid
)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payment_reference text;
  v_normalized text;
  v_order_id bigint;
  v_status text;
  v_existing_path text;
  v_grant_extension text;
  v_path_folders text[];
  v_customer_access_token_hash text;
begin
  v_payment_reference := nullif(pg_catalog.btrim(p_payment_reference), '');
  v_normalized := pg_catalog.upper(
    pg_catalog.regexp_replace(coalesce(v_payment_reference, ''), '[^A-Za-z0-9]', '', 'g')
  );
  v_path_folders := storage.foldername(p_receipt_path);

  if p_order_reference is null
    or p_receipt_path is null
    or p_upload_grant_id is null
    or p_customer_access_token is null
    or p_customer_access_token !~ '^[0-9a-f]{64}$'
    or v_payment_reference is null
    or pg_catalog.length(v_payment_reference) > 40
    or v_payment_reference !~ '^[A-Za-z0-9 ./#-]+$'
    or pg_catalog.length(v_normalized) < 4
    or pg_catalog.array_length(v_path_folders, 1) <> 2
    or v_path_folders[1] <> p_order_reference
    or v_path_folders[2] <> p_upload_grant_id::text
    or pg_catalog.lower(storage.extension(p_receipt_path)) not in ('jpg', 'png', 'pdf')
  then
    raise exception 'Invalid payment receipt' using errcode = '22023';
  end if;

  v_customer_access_token_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(p_customer_access_token, 'UTF8'), 'sha256'),
    'hex'
  );

  select orders.id
  into v_order_id
  from public.orders as orders
  join public.order_customer_access as access on access.order_id = orders.id
  where orders.reference = p_order_reference
    and access.token_hash = v_customer_access_token_hash;

  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select orders.payment_status, orders.receipt_path
  into v_status, v_existing_path
  from public.orders as orders
  where orders.id = v_order_id
  for update;

  if not found then
    raise exception 'Order not found' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.order_customer_access as access
    where access.order_id = v_order_id
      and access.token_hash = v_customer_access_token_hash
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if v_status = 'pending_review' and v_existing_path = p_receipt_path then
    return v_status;
  end if;

  if not (
    (v_status = 'awaiting_receipt' and v_existing_path is null)
    or (v_status = 'rejected' and v_existing_path is not null)
  ) then
    raise exception 'Receipt upload is not available' using errcode = '22023';
  end if;

  select grants.file_extension
  into v_grant_extension
  from public.customer_receipt_upload_grants as grants
  where grants.upload_grant_id = p_upload_grant_id
    and grants.order_id = v_order_id
    and grants.consumed_at is null
    and grants.expires_at > pg_catalog.now()
  for update;

  if not found
    or v_grant_extension <> pg_catalog.lower(storage.extension(p_receipt_path))
  then
    raise exception 'Receipt upload grant expired' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from storage.objects as objects
    where objects.bucket_id = 'payment-receipts'
      and objects.name = p_receipt_path
  ) then
    raise exception 'Receipt file not found' using errcode = '22023';
  end if;

  update public.orders
  set payment_status = 'pending_review',
      receipt_path = p_receipt_path,
      receipt_uploaded_at = pg_catalog.now(),
      payment_reference = v_payment_reference,
      payment_reference_normalized = v_normalized,
      reviewed_at = null,
      reviewed_by = null,
      rejection_reason = null,
      rejection_note = null,
      customer_messaged_at = null
  where id = v_order_id;

  update public.customer_receipt_upload_grants
  set consumed_at = pg_catalog.now()
  where upload_grant_id = p_upload_grant_id;

  return 'pending_review';
end;
$function$;

revoke all on function public.attach_customer_payment_receipt(text, text, text, text, uuid)
  from public;
grant execute on function public.attach_customer_payment_receipt(text, text, text, text, uuid)
  to anon, authenticated;
