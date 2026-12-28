# Supabase setup guide

A beginner's guide to connecting the app to Supabase. It takes about 15 minutes.

## What Supabase is (in one paragraph)

Supabase gives us a hosted **Postgres database**, **login for staff**, and **file storage** for
payment receipts, all managed from a website dashboard. Our Next.js app talks to it using two values:
the **Project URL** and the **publishable key**. Security comes from **Row Level Security (RLS)**
rules written in the database, not from hiding the key. The publishable key is designed to be public.

## Part 1: one person creates the project

Only one teammate does this part (suggested: the Scrum Master).

1. Go to [supabase.com](https://supabase.com) and sign up. Signing in with GitHub is the easiest.
2. Create an **organization** (e.g. `G07 SLURPEE`) on the **Free** plan.
3. Click **New project**:
   - **Name:** `keteng-plates-dev`
   - **Database password:** click *Generate*, then save it in a password manager. Do not post it in
     WhatsApp, GitHub or chat. We rarely need it, but it cannot be shown again.
   - **Region:** **Southeast Asia (Singapore)**. This is the closest region to Malaysia, so the app
     responds faster.
   - Leave the other options at their defaults. Keep any Row Level Security option **on**.
4. Wait a minute or two for the project to start.
5. Invite the team: **Organization settings > Team > Invite**, using each member's email.

## Part 2: everyone connects their own laptop

Each teammate does this once.

1. In the dashboard, open the project, then **Project Settings > API Keys** (the **Connect** button at
   the top also shows these values).
2. Copy two values:
   - **Project URL**, e.g. `https://abcdefgh.supabase.co`
   - **Publishable key**, starting with `sb_publishable_`
3. In the project folder, copy the template and fill it in:

   ```bash
   cp .env.example .env.local
   ```

   ```
   NEXT_PUBLIC_SUPABASE_URL=https://abcdefgh.supabase.co
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

4. Restart `npm run dev` so Next.js picks up the new values.

`.env.local` is ignored by git, so it never reaches GitHub.

## Rules that keep us safe

- **Never** use the **secret key** (`sb_secret_...`) or the legacy **service_role** key in this app.
  They bypass all security rules. If one is ever committed or shared, rotate it in the dashboard
  straight away.
- Supabase is retiring the legacy **anon** key. Use the **publishable** key instead.
- **Every table must have RLS enabled** with explicit rules (see CLAUDE.md, *Security and Privacy*).
- Use **synthetic test data only** until the owner approves the real menu. Never put real customer
  names, phone numbers or addresses in this project.

## How we will change the database

For now we skip the Supabase CLI and Docker. They are useful but add setup work we do not need yet.

1. Write each change as a numbered SQL file in `supabase/migrations/`, e.g.
   `0001_create_menu_items.sql`, and commit it with the feature.
2. After the PR is reviewed, paste the SQL into the dashboard's **SQL Editor** and run it.

This keeps every schema change reviewed and in git. We can switch to the Supabase CLI later
without rewriting anything.

### US04 order submission and staff access

After review, run `supabase/migrations/0004_create_orders.sql` in the SQL Editor after migrations
0001–0003. The migration seeds the four current delivery batches into `delivery_batches`, creates
the order tables, enables Row Level Security, and grants guests read-only access to batch settings
and access to the order-submission function. Customer names, phone numbers, addresses and order
items are readable only by authenticated users whose trusted `app_metadata.role` is `staff`.

The checkout page and the database submission function both use `delivery_batches` as the source
for batch labels, enabled status and optional cut-offs. A project admin may update those rows after
the restaurant confirms the schedule. Cut-off dates and times are Malaysia local time; leave both
cut-off columns empty until a cut-off is confirmed.

Create staff accounts through the Supabase Auth admin workflow. Assign `role: "staff"` in the
account's **app metadata** using a trusted admin environment; never put the role in user-editable
metadata, add a staff signup form, or expose a service-role key in the app. A normal customer
account must not be assigned the staff role.

The customer order form itself does not take payment. Payment is checked manually by staff (see
US05 below). Orders use database menu prices and the configured RM2
delivery fee. Configure and verify the Supabase project before accepting real customer orders.

### US05 payment receipts and payment review

After review, run `supabase/migrations/0005_payment_review.sql` in the SQL Editor, after 0004.
Run it **once**: it creates functions and policies, so a second run stops with "already exists".

What it does:

- **Shorter order references.** New orders get `KP-XXXX-XXXX-XXXX` (12 random characters, no
  `0/O` or `1/I`). Existing orders keep their old long references.
- **Payment status** on every order: `awaiting_receipt` → `pending_review` → `verified` or
  `rejected` (staff can undo back to `pending_review`). Existing orders start as `awaiting_receipt`.
- **Private `payment-receipts` storage bucket** (JPG/PNG/PDF, max 5 MB). Guests can only upload
  into the folder of an order that is still awaiting its receipt (at this stage, max 5 files per
  order). Migration 0008 later replaces that lifetime file cap with a rolling upload-attempt limit.
  Only staff can view receipts, through links that expire after 5 minutes.
- **`attach_payment_receipt`** (guests) and **`review_payment`** (staff only) database functions.
  Staff have no direct UPDATE rights on orders; every status change goes through these checks.

After running it, check in the dashboard:

1. **Storage** shows a `payment-receipts` bucket marked **Private**.
2. **Database > Functions** lists `generate_order_reference`, `can_upload_payment_receipt`,
   `attach_payment_receipt` and `review_payment`.

Then test end to end with **fake data only** (a made-up name and a screenshot of any page as the
"receipt"):

1. Place an order. The reference looks like `KP-7HQ4-K9MX-2RTD` and you land on `/payment`.
2. Reload the page: you return to the upload step.
3. Upload the screenshot with a made-up payment reference. You see **Payment Under Review**.
4. Sign in as staff: the order shows **Needs review**. Open **View receipt**.
5. Reject with "Wrong amount" using **Reject and message customer**: WhatsApp opens with the
   message, and the card shows "Customer messaged on WhatsApp" with the time. Then **Undo** and
   **Verify**.

### US05 follow-up: customer messaged time

Run `supabase/migrations/0006_customer_messaged.sql` once, after 0005. **The staff queue shows an
error until it is run**, because the page reads the new column.

It adds `orders.customer_messaged_at` (when staff opened WhatsApp for a rejected payment), a
staff-only `mark_customer_messaged` function, and updates `review_payment` so that Verify, a new
Reject and Undo all clear that time. The app only knows WhatsApp was opened, not whether staff
pressed send.

### Rejecting unpaid orders (added during US06)

Run `supabase/migrations/0007_reject_unpaid_orders.sql` once, after 0006. Until it is run, rejecting
an Awaiting receipt order shows an error (the rest of the app still works).

It lets "Rejected" exist without a receipt, adds three reasons (No payment received in time,
Delivery time has passed, Customer asked to cancel) and updates `review_payment`: Reject is allowed
from Awaiting receipt with those reasons (or Other), and Undo sends such an order back to Awaiting
receipt. An order rejected before a receipt was uploaded cannot accept a receipt while rejected.
Migration 0008 lets the original customer replace a receipt rejected during payment review.

**Test it:** run `supabase/dev/sample-orders.sql`, then on an Awaiting receipt order press Reject,
pick "No payment received in time" and "Reject without message". The card turns red. Press Undo and
it goes back to Awaiting receipt (blue).

### Sample orders for testing (development database only)

`supabase/dev/` holds helper scripts. They are **not migrations**: never run them on the real shop
database.

- `sample-orders.sql` **deletes every order**, then adds 12 fake orders for today: for each batch,
  1 Verified, 1 Needs review and 1 Awaiting receipt. Run it again any time to reset.
- `remove-sample-orders.sql` deletes only those sample orders.

Run them in the SQL Editor like a migration. The last query in `sample-orders.sql` should show 12
orders, 3 per batch. Sample orders have no real receipt picture, so "View receipt" shows an error
for them.

### Migration ordering: US06 and secure receipt replacement

The US06 branch `feature/us06-kitchen-totals` adds
`supabase/migrations/0007_reject_unpaid_orders.sql`. Migration 0008 is a follow-up on this US05
branch. It checks for the 0006 column and the 0007 rejection constraint before changing the schema.

**Branch and database order:**

1. Review and merge the US06 PR containing migration 0007 into `main` first.
2. Update this US05 feature branch from the updated `main`; do not edit Pravein's original branches.
   Confirm the merged tree contains migrations 0005, 0006 and 0007 before reviewing/merging 0008.
3. In the database, apply migrations in order: 0005, 0006, 0007, then 0008. Never apply 0008 first.
4. Coordinate the 0008 database migration and the matching application deployment in a planned
   maintenance window. The new app calls the token-based RPCs and 0008 revokes the old guest RPCs;
   the old and new app/database contracts are not interchangeable. Have customers reload the app
   after deployment. If a zero-downtime rollout is required, design separate expand/contract
   migrations before scheduling production.

Migration 0008 preserves existing order and payment rows. A new customer token is generated with
secure browser randomness and retained with the saved order on that device. The original token is
sent only in HTTPS request/RPC bodies. PostgreSQL security-definer functions hash it with SHA-256
before comparing it to the digest in a private table. The browser never receives or sends the
stored digest as a credential. Do not log request bodies or tokens; the token is not returned in
responses, URLs, receipt paths, or staff views. The table has no guest or staff read policy.
Customer RPCs reveal only limited payment status and rejection details.

Receipt uploads use a short-lived, single-object storage grant. Its random grant ID, not the
customer token or digest, appears in the private storage path. A customer may request at most five
upload grants per order during any rolling 24-hour period, including initial and corrected receipt
attempts. Each grant issuance counts, even if the transfer is interrupted. The payment page tells
customers to contact the shop if they reach the limit; staff can explain the limit but cannot use
the order reference alone to grant customer access.

No receipt files are automatically deleted. Expired upload-grant metadata older than 24 hours may
be pruned by the grant function, but receipt objects remain private in Storage. The owner must
decide a receipt-retention period and approve any future file cleanup before a migration deletes
receipt objects.

Historical orders are not assigned credentials. Customers with no saved token cannot refresh
status or upload from the payment page; the order reference alone is not enough. For later
consideration, a safe recovery option is a staff-issued, short-lived, single-use code after staff
verifies the customer through an owner-approved private channel. The customer would enter the code
in a form (not a URL), and the database would store only its hash. This recovery flow is deferred;
do not add a reference-only fallback.

After review, test with synthetic data only: place an order, upload a receipt, reject it as staff,
refresh the customer page, upload a corrected receipt, and confirm it returns to **Needs review**.
Also test that a stored digest alone, an invalid token, a different customer's token, and a legacy
order without a token cannot access the order. Verify that only staff can read private receipts or
verify payment. Do not use a service-role key.

### US07 customer order tracking and fulfillment (migration 0009)

Migration 0009 has been prepared locally. Schedule database testing and rollout separately. Apply
`supabase/migrations/0009_order_tracking.sql` once after migrations 0005 (payment review), 0006
(customer messaging), 0007 (unpaid-order rejection) and 0008 (secure guest payment and receipt
replacement). For full US07 availability, apply 0009 before releasing tracking. While a database
is still at 0008, the app uses the existing token-protected payment lookup and staff payment queue.
The timeline and fulfillment actions become available when the new function and column are available.

Migration 0009 preserves existing orders and payments and initializes fulfillment to `not_started`.
The staff-only `advance_order_fulfillment` function locks the order before updating it. A PostgreSQL
trigger requires verified payment and enforces Preparing → Ready for Delivery → Out for Delivery →
Received by Customer. It records the staff account and time of the latest change. Repeating the
current stage leaves the metadata intact. A separate trigger blocks payment undo once preparation
begins. Staff update order progress on the Orders dashboard and record delivery updates reported by
riders.

The `get_customer_order_tracking` function requires the reference and the original US05 token in
the RPC body. PostgreSQL hashes the token for comparison. Keep tokens out of URLs and logs. The
response contains payment and fulfillment statuses, the customer-facing rejection reason when
applicable, and receipt upload eligibility. The typed reason for **Other** is customer-facing.
Receipt files, payment references, optional staff notes and customer contact and delivery details
stay outside the response. The QR payment and private receipt upload continue through US05.

**After approval, verify in a non-production project with synthetic orders.**

1. Verify the menu link and `/payment` on the same phone. Check valid and mismatched tokens, a stored
   digest supplied as a token, and an older saved order without a token. Inspect the response for
   customer and receipt privacy.
2. Upload and reject a receipt, then upload a corrected receipt. Verify that only staff can view
   receipts or confirm payment, and that the kitchen sums verified orders by menu item and batch
   at 12 PM, 2 PM, 6 PM and 8–10 PM and for the whole day.
3. Verify that unpaid, under-review and rejected orders cannot enter preparation. Advance a verified
   order through each stage and refresh the customer timeline. Test duplicate, skipped, reverse and
   post-receipt transitions. Confirm that a non-staff caller cannot advance fulfillment and that
   payment undo succeeds before preparation and fails after it starts.

### Sprint 3: order PDF, sales totals and menu editing (migrations 0010 and 0011)

**Shared Supabase:** PR #80 reports that 0010 and 0011 were applied on 28 December 2026.
Do not rerun either file there. For a new isolated project, run these once after 0009:

1. `supabase/migrations/0010_order_reports.sql` adds two read-only functions: the customer's own
   order summary for the PDF, and sales totals for a month or year.
2. `supabase/migrations/0011_menu_editing.sql` adds a function that refuses an order when its total
   is not the one the customer saw, and two staff-only functions: change one item's price,
   and change one item's availability. The menu tables stay read-only for everyone.

They do not change any table or saved order. Until 0010 is run, the customer PDF and the Monthly and
Yearly sales views show an error (staff PDFs and Daily sales work). Until 0011 is run, saving a menu
change shows an error.

**Check afterwards, in the development project:**

1. Place an order and press **Download PDF** on the payment page. Compare it with the staff copy.
2. Change that item's price in **Menu**. The old order's PDF must keep the old price, and a new order
   must use the new price.
3. Open checkout on a phone, change the price as staff, then place the order. The customer must see
   the new total before ordering.
4. Mark an item sold out, check that it cannot be ordered, then restore it.
5. Verify a payment. Check that the total on **Sales** goes up by exactly that order's total.

## Sequential order references (Sprint 3)

The order reference is a string. Keep existing `KP-` codes, including the original UUID
format. New references start at `0001`, use at least four digits and grow past `9999`.
Use the stored value directly in receipts, tracking, rider search and PDF exports.
The bank transaction reference remains separate. Customer access still requires the
matching token and staff review still uses the internal order ID.

Before applying `0012_sequential_order_references.sql`, verify the live schema and
functions through 0011, including the expected-total checkout RPC. Ensure all checkout
clients accept both formats. Check the live numeric range with a read-only query.

```sql
select count(*) as numeric_references
from public.orders
where reference ~ '^[0-9]+$';
```

The migration stops if the count is nonzero. Reconcile any existing numeric references
before proceeding. The counter increments in the order transaction and rolls back on
failure. The existing unique constraint remains in force.

## Simplified delivery tracking (Sprint 3)

Migration `0013_simplified_delivery_tracking.sql` updates the transition rules from 0009.
Coordinate the database and staff application rollout so both accept the new actions.
Verified orders advance from `not_started` directly to `delivering` and then `delivered`.
Staff can request these updates. After 0014, assigned riders can also update their orders.
A duplicate or stale request returns a conflict
and refreshes the staff queue. Payment verification and receipt review remain separate.

The migration preserves original rows, timestamps and actors. The app shows `preparing`
and `ready_for_delivery` as Awaiting dispatch, `out_for_delivery` as Delivering and
`received_by_customer` as Delivered. Only a subsequent valid transition updates the
last fulfillment timestamp and actor. Existing payment undo restrictions still apply.

## Rider deliveries (Sprint 3)

Apply `0014_rider_deliveries.sql` after 0013. Each rider signs in at `/rider/login`
with an individual Supabase Auth account whose trusted `app_metadata.role` is
`rider`. The server checks the session and role on the page and every request.
The database checks the same role, token expiry and assignment before returning
delivery details. Keep staff access separate.

US08 assigns and reassigns `orders.rider_id` using the rider's Auth user ID.
Existing orders start unassigned. Only verified orders assigned to the signed-in
rider are visible by exact reference. Missing, unpaid and out-of-scope orders all
return the same result. The database limits each rider to 15 lookups and updates
combined per minute. Delivery completion requires explicit confirmation.

The shared fulfillment trigger records the last actor and time. The private
`rider_delivery_events` table retains each successful rider action. Payment review,
receipt access and menu changes remain staff-only.

## Staff dispatch (US08)

Apply `0015_staff_dispatch.sql` after 0014. Staff use `/staff/dispatch` to select
a Malaysia calendar day. The dashboard groups verified, undelivered orders by
saved batch ID and trimmed address. It retains the original address, instructions
and batch label. The rider list uses active Auth accounts with the trusted rider
role and shows their email to staff.

The assignment RPC locks eligible orders and checks the expected order IDs,
riders and delivery states before updating only `orders.rider_id`. A changed
group or stale assignment requires a refresh. Riders gain or lose access on
their next request. Verify the live Auth schema and both staff and rider accounts
before rollout.

For local verification, install the `pg` client outside the app and make it available
through `NODE_PATH`. Set `PGPORT` to a disposable loopback PostgreSQL cluster with
`pgcrypto` and run the following with Node 24. Each suite creates and drops a test
database with synthetic orders and simulated Supabase auth and storage interfaces.

```sh
node --test supabase/dev/test-order-references.mjs supabase/dev/test-delivery-tracking.mjs supabase/dev/test-rider-deliveries.mjs supabase/dev/test-staff-dispatch.mjs supabase/dev/test-sprint3-integration.mjs
```

## Good to know

- **Free projects pause after about a week with no activity.** Restoring takes one click in the
  dashboard, but check that the project is awake before any owner demo.
- **Vercel:** when the app is deployed, add the same two variables under
  *Vercel project > Settings > Environment Variables*.
- If the app shows **"Supabase is not configured"**, one of the two values in `.env.local` is
  missing or empty.
