-- Sprint 3: order summary PDF (customer copy) and monthly / yearly sales totals.
-- Apply once, after 0009. Agree the timing with the team first.
-- This only adds two read-only functions. No table or saved order changes.

do $migration_preconditions$
begin
  if pg_catalog.to_regclass('public.order_customer_access') is null
    or pg_catalog.to_regprocedure('public.get_customer_order_tracking(text,text)') is null
  then
    raise exception 'Apply migrations 0001 through 0009 before migration 0010';
  end if;
end;
$migration_preconditions$;

-- The saved order for the customer's own PDF. Needs BOTH the reference and the secret
-- token kept on their phone, so a guessed reference returns nothing.
-- Leaves out receipt paths, tokens and review notes. The payment reference (typed in by
-- this customer) and the review time are only returned once the payment is verified.
create function public.get_customer_order_summary(
  p_order_reference text,
  p_customer_access_token text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_customer_access_token_hash text;
  v_summary jsonb;
begin
  if p_customer_access_token is null
    or p_customer_access_token !~ '^[0-9a-f]{64}$'
  then
    return null;
  end if;

  v_customer_access_token_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(p_customer_access_token, 'UTF8'), 'sha256'),
    'hex'
  );

  select pg_catalog.jsonb_build_object(
    'reference', orders.reference,
    'created_at', orders.created_at,
    'customer_full_name', orders.customer_full_name,
    'phone_number', orders.phone_number,
    'delivery_address', orders.delivery_address,
    'delivery_batch_label', orders.delivery_batch_label,
    'payment_status', orders.payment_status,
    'payment_reference', case when orders.payment_status = 'verified' then orders.payment_reference end,
    'reviewed_at', case when orders.payment_status = 'verified' then orders.reviewed_at end,
    'total_sen', orders.total_sen,
    'order_items', (
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'item_code', items.item_code,
          'item_name', items.item_name,
          'unit_price_sen', items.unit_price_sen,
          'quantity', items.quantity,
          'line_total_sen', items.line_total_sen
        )
        order by items.id
      )
      from public.order_items as items
      where items.order_id = orders.id
    )
  )
  into v_summary
  from public.orders as orders
  join public.order_customer_access as access on access.order_id = orders.id
  where orders.reference = p_order_reference
    and access.token_hash = v_customer_access_token_hash;

  return v_summary;
end;
$function$;

revoke all on function public.get_customer_order_summary(text, text) from public;
grant execute on function public.get_customer_order_summary(text, text) to anon, authenticated;

-- Sales totals for a month (one row per day) or a year (one row per month).
-- The database adds them up because a busy month has thousands of orders.
-- Only verified orders count as sales. Dates are Malaysia dates.
-- "security invoker": the staff-only Row Level Security rules still apply.
create function public.get_staff_sales_totals(
  p_start timestamptz,
  p_end timestamptz,
  p_group_by text
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  v_date_format text;
begin
  if auth.uid() is null
    or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff'
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  v_date_format := case p_group_by when 'day' then 'YYYY-MM-DD' when 'month' then 'YYYY-MM' end;
  if v_date_format is null
    or p_start is null
    or p_end is null
    or p_end <= p_start
    or p_end > p_start + interval '366 days'
  then
    raise exception 'Invalid sales period' using errcode = '22023';
  end if;

  return (
    with period_orders as (
      select
        orders.id,
        orders.payment_status,
        orders.total_sen,
        pg_catalog.to_char(
          pg_catalog.timezone('Asia/Kuala_Lumpur', orders.created_at), v_date_format
        ) as period
      from public.orders as orders
      where orders.created_at >= p_start
        and orders.created_at < p_end
    ),
    sales_by_period as (
      select
        period,
        pg_catalog.count(*) as paid_orders,
        pg_catalog.sum(total_sen) as sales_sen
      from period_orders
      where payment_status = 'verified'
      group by period
    ),
    orders_by_status as (
      select payment_status, pg_catalog.count(*) as order_count
      from period_orders
      group by payment_status
    ),
    sold_items as (
      select
        items.menu_item_id,
        -- Code first: a set and an add-on can share a name.
        pg_catalog.max(items.item_code) || ' ' || pg_catalog.max(items.item_name) as item_name,
        pg_catalog.sum(items.quantity) as quantity,
        pg_catalog.sum(items.line_total_sen) as sales_sen
      from period_orders
      join public.order_items as items on items.order_id = period_orders.id
      where period_orders.payment_status = 'verified'
      group by items.menu_item_id
    )
    select pg_catalog.jsonb_build_object(
      'periods', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'period', period, 'paid_orders', paid_orders, 'sales_sen', sales_sen
          ) order by period
        ) from sales_by_period
      ), '[]'::jsonb),
      'statuses', coalesce((
        select pg_catalog.jsonb_object_agg(payment_status, order_count) from orders_by_status
      ), '{}'::jsonb),
      'food_sen', coalesce((select pg_catalog.sum(sales_sen) from sold_items), 0),
      'top_items', coalesce((
        select pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object('name', item_name, 'quantity', quantity)
          order by quantity desc, item_name
        )
        from (select * from sold_items order by quantity desc, item_name limit 5) as best
      ), '[]'::jsonb)
    )
  );
end;
$function$;

revoke all on function public.get_staff_sales_totals(timestamptz, timestamptz, text) from public, anon;
grant execute on function public.get_staff_sales_totals(timestamptz, timestamptz, text) to authenticated;
