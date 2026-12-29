-- US09: signed-in staff can change a menu item's price and availability, and
-- customers are never charged a total they did not see.
-- Apply once, after 0010. Agree the timing with the team first.
--
-- The menu tables stay read-only for everyone. These two functions are the only
-- way to edit the menu from the app, and each one changes a single column.
-- The caller also sends the value they saw on screen. If somebody else changed it
-- in the meantime, nothing is saved and the app shows the latest value.
-- Orders keep their own copy of the price, so old orders never change.

create function public.set_menu_item_price(
  p_item_id bigint,
  p_expected_price_sen integer,
  p_price_sen integer
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_current_price_sen integer;
begin
  if auth.uid() is null
    or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff'
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if p_price_sen is null or p_price_sen <= 0 or p_expected_price_sen is null then
    raise exception 'Invalid menu price' using errcode = '22023';
  end if;

  select menu_items.price_sen
  into v_current_price_sen
  from public.menu_items as menu_items
  where menu_items.id = p_item_id
  for update;

  if not found then
    raise exception 'Menu item not found' using errcode = '22023';
  end if;

  if v_current_price_sen <> p_expected_price_sen then
    raise exception 'Menu item changed' using errcode = '22023';
  end if;

  update public.menu_items
  set price_sen = p_price_sen
  where id = p_item_id;

  return p_price_sen;
end;
$function$;

create function public.set_menu_item_availability(
  p_item_id bigint,
  p_expected_is_available boolean,
  p_is_available boolean
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_current_is_available boolean;
begin
  if auth.uid() is null
    or (select auth.jwt() -> 'app_metadata' ->> 'role') is distinct from 'staff'
  then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if p_is_available is null or p_expected_is_available is null then
    raise exception 'Invalid menu availability' using errcode = '22023';
  end if;

  select menu_items.is_available
  into v_current_is_available
  from public.menu_items as menu_items
  where menu_items.id = p_item_id
  for update;

  if not found then
    raise exception 'Menu item not found' using errcode = '22023';
  end if;

  if v_current_is_available <> p_expected_is_available then
    raise exception 'Menu item changed' using errcode = '22023';
  end if;

  update public.menu_items
  set is_available = p_is_available
  where id = p_item_id;

  return p_is_available;
end;
$function$;

revoke all on function public.set_menu_item_price(bigint, integer, integer) from public, anon;
revoke all on function public.set_menu_item_availability(bigint, boolean, boolean) from public, anon;
grant execute on function public.set_menu_item_price(bigint, integer, integer) to authenticated;
grant execute on function public.set_menu_item_availability(bigint, boolean, boolean) to authenticated;

-- Places an order only if the total still matches what the customer saw.
-- The normal order function works out the real total. If a price changed, the error
-- below cancels everything it just saved. A retry of an order that was already saved
-- ("duplicate") is returned as it is, even if prices changed afterwards.
create function public.submit_order_with_expected_total(
  p_idempotency_key uuid,
  p_items jsonb,
  p_delivery jsonb,
  p_customer_access_token text,
  p_expected_total_sen bigint
)
returns table (outcome text, order_reference text, total_sen bigint)
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_result record;
begin
  select submitted.outcome, submitted.order_reference, submitted.total_sen
  into v_result
  from public.submit_order_with_customer_access_token(
    p_idempotency_key, p_items, p_delivery, p_customer_access_token
  ) as submitted;

  if v_result.outcome = 'created' and v_result.total_sen is distinct from p_expected_total_sen then
    raise exception 'Order total changed' using errcode = '22023';
  end if;

  return query select v_result.outcome::text, v_result.order_reference::text, v_result.total_sen::bigint;
end;
$function$;

revoke all on function public.submit_order_with_expected_total(uuid, jsonb, jsonb, text, bigint) from public;
grant execute on function public.submit_order_with_expected_total(uuid, jsonb, jsonb, text, bigint) to anon, authenticated;
