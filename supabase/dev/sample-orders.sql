-- ===========================================================================
-- SAMPLE ORDERS FOR TESTING (development database only)
--
-- !!! NEVER RUN THIS ON THE REAL SHOP DATABASE !!!
-- It DELETES EVERY ORDER (and its items), then adds 12 fake orders for today.
-- This cannot be undone.
--
-- What you get (all created today, Malaysia time):
--   For each delivery batch (Lunch 1, Lunch 2, Dinner 1, Dinner 2):
--     1 Verified, 1 Needs review, 1 Awaiting receipt
--   Each order has mains, add-ons and drinks from the current menu.
--   Totals = menu prices + RM2 delivery fee.
--
-- Notes:
--   - Customers are obviously fake ("Sample Customer 1", +60120000901, ...).
--   - Sample orders have no real receipt picture, so "View receipt" on them
--     shows an error. That is expected.
--   - Old receipt files stay in Storage > payment-receipts. Delete them there
--     by hand if you want (Supabase does not allow deleting them from SQL).
--   - Running this again resets everything to the same 12 orders for today.
--   - To remove only the sample orders, run remove-sample-orders.sql.
--
-- How to run: Supabase dashboard > SQL Editor > paste this file > Run.
-- ===========================================================================

begin;

-- 1. Remove every existing order. order_items are removed with them (on delete cascade).
delete from public.orders;

-- 2. Add the sample orders.
do $sample$
declare
  -- One row per sample order: batch, payment status, items as "CODE:quantity".
  v_plan constant jsonb := '[
    {"batch": "lunch-1",  "status": "verified",         "items": ["M4:2", "N1:1", "A1:2"]},
    {"batch": "lunch-1",  "status": "pending_review",   "items": ["M1:1", "MY5:1", "A2:1"]},
    {"batch": "lunch-1",  "status": "awaiting_receipt", "items": ["M7:1", "F2:1"]},
    {"batch": "lunch-2",  "status": "verified",         "items": ["M5:1", "M8:1", "S1:2", "A1:2"]},
    {"batch": "lunch-2",  "status": "pending_review",   "items": ["M2:2", "A2:2"]},
    {"batch": "lunch-2",  "status": "awaiting_receipt", "items": ["M14:1", "S2:1"]},
    {"batch": "dinner-1", "status": "verified",         "items": ["M9:1", "F1:1", "A1:1"]},
    {"batch": "dinner-1", "status": "pending_review",   "items": ["M6:2", "MY3:1", "A2:2"]},
    {"batch": "dinner-1", "status": "awaiting_receipt", "items": ["M17:1", "S4:1", "A1:1"]},
    {"batch": "dinner-2", "status": "verified",         "items": ["M3:1", "M4:1", "F3:1", "A2:2"]},
    {"batch": "dinner-2", "status": "pending_review",   "items": ["M7:3", "N1:2"]},
    {"batch": "dinner-2", "status": "awaiting_receipt", "items": ["M1:1", "MY1:2", "A1:1"]}
  ]';
  v_delivery_fee_sen constant integer := 200; -- RM2, added once per order
  -- Start of today in Malaysia, so no sample order lands on yesterday.
  v_day_start constant timestamptz :=
    (pg_catalog.date_trunc('day', pg_catalog.now() at time zone 'Asia/Kuala_Lumpur')) at time zone 'Asia/Kuala_Lumpur';
  v_entry jsonb;
  v_item text;
  v_number integer := 0;
  v_status text;
  v_batch_label text;
  v_order_id bigint;
  v_menu record;
  v_quantity integer;
  v_subtotal_sen bigint;
  v_payment_reference text;
begin
  for v_entry in select value from pg_catalog.jsonb_array_elements(v_plan)
  loop
    v_number := v_number + 1;
    v_status := v_entry ->> 'status';
    v_payment_reference := 'SAMPLE-' || pg_catalog.lpad(v_number::text, 4, '0');

    select label into strict v_batch_label
    from public.delivery_batches where id = v_entry ->> 'batch';

    insert into public.orders (
      idempotency_key, idempotency_payload,
      customer_full_name, phone_number, delivery_address,
      delivery_batch_id, delivery_batch_label, total_sen, created_at,
      payment_status, receipt_path, receipt_uploaded_at,
      payment_reference, payment_reference_normalized, reviewed_at
    )
    values (
      pg_catalog.gen_random_uuid(),
      '{"sample": true}', -- marks it as sample data (used by remove-sample-orders.sql)
      'Sample Customer ' || v_number,
      '+60120000' || (900 + v_number),
      v_number || ' Jalan Contoh, Taman Ujian (sample address)',
      v_entry ->> 'batch',
      v_batch_label,
      1, -- placeholder, the real total is set below
      -- Spread over the last hour, newest = Sample Customer 12, never before today.
      greatest(v_day_start + pg_catalog.make_interval(secs => v_number),
               pg_catalog.now() - pg_catalog.make_interval(mins => (13 - v_number) * 5)),
      v_status,
      case when v_status <> 'awaiting_receipt' then 'sample/' || v_payment_reference || '.jpg' end,
      case when v_status <> 'awaiting_receipt' then pg_catalog.now() end,
      case when v_status <> 'awaiting_receipt' then v_payment_reference end,
      case when v_status <> 'awaiting_receipt' then pg_catalog.replace(v_payment_reference, '-', '') end,
      case when v_status = 'verified' then pg_catalog.now() end
    )
    returning id into v_order_id;

    v_subtotal_sen := 0;
    for v_item in select value from pg_catalog.jsonb_array_elements_text(v_entry -> 'items')
    loop
      select id, code, name, price_sen into strict v_menu
      from public.menu_items where code = pg_catalog.split_part(v_item, ':', 1);
      v_quantity := pg_catalog.split_part(v_item, ':', 2)::integer;

      insert into public.order_items
        (order_id, menu_item_id, item_code, item_name, unit_price_sen, quantity, line_total_sen)
      values
        (v_order_id, v_menu.id, v_menu.code, v_menu.name, v_menu.price_sen, v_quantity, v_menu.price_sen * v_quantity);

      v_subtotal_sen := v_subtotal_sen + v_menu.price_sen * v_quantity;
    end loop;

    update public.orders set total_sen = v_subtotal_sen + v_delivery_fee_sen where id = v_order_id;
  end loop;
end
$sample$;

commit;

-- 3. Check: should list 12 orders, 3 per batch.
select delivery_batch_label, payment_status, count(*) as orders
from public.orders
group by delivery_batch_label, payment_status
order by delivery_batch_label, payment_status;
