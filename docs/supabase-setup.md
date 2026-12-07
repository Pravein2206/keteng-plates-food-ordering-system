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
3. Upload the screenshot with a made-up payment reference. You see "Receipt received".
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
receipt. Guests still cannot upload a receipt to a rejected order.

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

## Good to know

- **Free projects pause after about a week with no activity.** Restoring takes one click in the
  dashboard, but check that the project is awake before any owner demo.
- **Vercel:** when the app is deployed, add the same two variables under
  *Vercel project > Settings > Environment Variables*.
- If the app shows **"Supabase is not configured"**, one of the two values in `.env.local` is
  missing or empty.
