-- US05: payment receipt uploads and staff payment review.
-- Run in Supabase SQL Editor after 0004.
--
-- What this adds:
--   1. Short, random, unique order references (KP-XXXX-XXXX-XXXX).
--   2. A payment status on every order, plus the receipt and review details.
--   3. A PRIVATE storage bucket for receipts. Guests may only upload into the
--      folder of an order that is still waiting for its receipt. Only staff can read.
--   4. Two functions: one for guests to attach a receipt, one for staff to review.

-- ---------------------------------------------------------------------------
-- 1. Order references
-- ---------------------------------------------------------------------------

-- 12 random characters from a 32-character alphabet (about 10^18 possible codes).
-- The alphabet leaves out 0/O and 1/I so customers cannot mix them up.
-- Randomness comes from gen_random_uuid(), which uses Postgres' secure random
-- generator. A version-4 UUID has fixed bits only in bytes 6 and 8, so we take
-- bytes 0-5 and 9-14, which are fully random.
create function public.generate_order_reference()
returns text
language plpgsql
volatile
set search_path = ''
as $function$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_byte_positions constant integer[] := array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12, 13, 14];
  v_bytes bytea;
  v_code text;
  v_position integer;
  v_attempt integer := 0;
begin
  loop
    v_attempt := v_attempt + 1;
    v_bytes := pg_catalog.uuid_send(pg_catalog.gen_random_uuid());
    v_code := '';
    foreach v_position in array v_byte_positions loop
      -- 256 is a multiple of 32, so "& 31" picks every character equally often.
      v_code := v_code || pg_catalog.substr(v_alphabet, (pg_catalog.get_byte(v_bytes, v_position) & 31) + 1, 1);
    end loop;
    v_code := 'KP-' || pg_catalog.substr(v_code, 1, 4)
      || '-' || pg_catalog.substr(v_code, 5, 4)
      || '-' || pg_catalog.substr(v_code, 9, 4);

    -- A repeat is astronomically unlikely, but if it happens we simply try again.
    -- The unique constraint on orders.reference is the final guarantee.
    exit when not exists (
      select 1 from public.orders as orders where orders.reference = v_code
    );
    if v_attempt >= 5 then
      raise exception 'Could not generate a unique order reference';
    end if;
  end loop;

  return v_code;
end;
$function$;

revoke all on function public.generate_order_reference() from public, anon, authenticated;

-- New orders get the short format. Existing orders keep their old references.
alter table public.orders
  alter column reference set default public.generate_order_reference();

-- ---------------------------------------------------------------------------
-- 2. Payment status and review details
-- ---------------------------------------------------------------------------

alter table public.orders
  add column payment_status text not null default 'awaiting_receipt'
    check (payment_status in ('awaiting_receipt', 'pending_review', 'verified', 'rejected')),
  add column receipt_path text,
  add column receipt_uploaded_at timestamptz,
  -- As the customer typed it (shown to staff), and a cleaned-up copy
  -- (letters and digits only, uppercase) for matching later.
  add column payment_reference text
    check (payment_reference is null or pg_catalog.length(payment_reference) <= 40),
  add column payment_reference_normalized text,
  add column reviewed_at timestamptz,
  add column reviewed_by uuid,
  add column rejection_reason text
    check (
      rejection_reason is null
      or rejection_reason in ('wrong_amount', 'payment_not_received', 'unclear_receipt', 'other')
    ),
  add column rejection_note text
    check (rejection_note is null or pg_catalog.length(rejection_note) <= 300),
  add constraint orders_receipt_matches_status
    check ((payment_status = 'awaiting_receipt') = (receipt_path is null)),
  add constraint orders_rejection_matches_status
    check ((payment_status = 'rejected') = (rejection_reason is not null)),
  add constraint orders_other_reason_needs_note
    check (rejection_reason is distinct from 'other' or rejection_note is not null);

create index orders_payment_status_idx on public.orders (payment_status, created_at desc);
create index orders_payment_reference_normalized_idx on public.orders (payment_reference_normalized);

-- ---------------------------------------------------------------------------
-- 3. Private receipt storage
-- ---------------------------------------------------------------------------

-- Private bucket: files are never public. Max 5 MB, JPG/PNG/PDF only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-receipts',
  'payment-receipts',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'application/pdf']
)
on conflict (id) do nothing;

-- True when a guest may upload this file: it must sit directly inside the folder
-- of an order that is still waiting for its receipt, have an allowed extension,
-- and that folder must hold fewer than 5 files (stops someone filling storage).
create function public.can_upload_payment_receipt(p_object_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    pg_catalog.array_length(storage.foldername(p_object_name), 1) = 1
    and pg_catalog.lower(storage.extension(p_object_name)) in ('jpg', 'png', 'pdf')
    and exists (
      select 1
      from public.orders as orders
      where orders.reference = (storage.foldername(p_object_name))[1]
        and orders.payment_status = 'awaiting_receipt'
    )
    and (
      select pg_catalog.count(*)
      from storage.objects as objects
      where objects.bucket_id = 'payment-receipts'
        and pg_catalog.starts_with(objects.name, (storage.foldername(p_object_name))[1] || '/')
    ) < 5;
$function$;

revoke all on function public.can_upload_payment_receipt(text) from public;
grant execute on function public.can_upload_payment_receipt(text) to anon, authenticated;

create policy "Guests can upload a receipt for an order awaiting payment"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'payment-receipts'
    and public.can_upload_payment_receipt(name)
  );

create policy "Staff can read payment receipts"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'payment-receipts'
    and (select auth.jwt() -> 'app_metadata' ->> 'role') = 'staff'
  );

-- ---------------------------------------------------------------------------
-- 4a. Guest: attach an uploaded receipt to the order
-- ---------------------------------------------------------------------------

create function public.attach_payment_receipt(
  p_order_reference text,
  p_receipt_path text,
  p_payment_reference text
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
begin
  v_payment_reference := nullif(pg_catalog.btrim(p_payment_reference), '');
  v_normalized := pg_catalog.upper(
    pg_catalog.regexp_replace(coalesce(v_payment_reference, ''), '[^A-Za-z0-9]', '', 'g')
  );

  if p_order_reference is null
    or p_receipt_path is null
    or v_payment_reference is null
    or pg_catalog.length(v_payment_reference) > 40
    or v_payment_reference !~ '^[A-Za-z0-9 ./#-]+$'
    or pg_catalog.length(v_normalized) < 4
    or not pg_catalog.starts_with(p_receipt_path, p_order_reference || '/')
  then
    raise exception 'Invalid payment receipt' using errcode = '22023';
  end if;

  select orders.id, orders.payment_status, orders.receipt_path
  into v_order_id, v_status, v_existing_path
  from public.orders as orders
  where orders.reference = p_order_reference
  for update;

  if not found then
    raise exception 'Order not found' using errcode = '22023';
  end if;

  -- Same request sent twice (e.g. the first reply was lost): report success again.
  if v_status = 'pending_review' and v_existing_path = p_receipt_path then
    return v_status;
  end if;

  if v_status <> 'awaiting_receipt' then
    raise exception 'Receipt already received' using errcode = '22023';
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
  set
    payment_status = 'pending_review',
    receipt_path = p_receipt_path,
    receipt_uploaded_at = pg_catalog.now(),
    payment_reference = v_payment_reference,
    payment_reference_normalized = v_normalized
  where id = v_order_id;

  return 'pending_review';
end;
$function$;

revoke all on function public.attach_payment_receipt(text, text, text) from public;
grant execute on function public.attach_payment_receipt(text, text, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4b. Staff: verify, reject or undo
-- ---------------------------------------------------------------------------
-- verify: Needs review -> Verified
-- reject: Needs review -> Rejected (reason required; "other" also needs a note)
-- undo:   Verified or Rejected -> Needs review (clears the decision)

create function public.review_payment(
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
        rejection_note = null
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
        rejection_note = v_note
    where id = p_order_id;
    return 'rejected';
  end if;

  if p_action = 'undo' and v_status in ('verified', 'rejected') then
    update public.orders
    set payment_status = 'pending_review',
        reviewed_at = null,
        reviewed_by = null,
        rejection_reason = null,
        rejection_note = null
    where id = p_order_id;
    return 'pending_review';
  end if;

  raise exception 'Payment status changed' using errcode = '22023';
end;
$function$;

revoke all on function public.review_payment(bigint, text, text, text) from public, anon;
grant execute on function public.review_payment(bigint, text, text, text) to authenticated;
