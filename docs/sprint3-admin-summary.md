# Sprint 3: Order PDF, Sales Dashboard and Menu Editing

Pull request text for `feature/sprint3-admin` (Pravein). Copy everything below the line into the pull request.

---

## Summary

This finishes Pravein's Sprint 3 work: 14 issues in three parts.

- **Order PDF:** customers and staff can download an order as a PDF. For paid orders, the staff copy includes the payment proof.
- **Sales dashboard:** staff see daily, monthly and yearly sales.
- **Menu editing (US09):** staff change prices and availability themselves, without a developer.

It also fixes problems found while testing.

**Please do not merge yet.** Mutallib reviews this first, then builds the remaining Sprint 3 work on top of it.

## Before this goes live

- [x] Run `supabase/migrations/0010_order_reports.sql` in the Supabase SQL Editor (done 28 Dec 2026)
- [x] Then run `supabase/migrations/0011_menu_editing.sql` (done 28 Dec 2026)
- [ ] Do the 5-step check in `docs/supabase-setup.md` ("Sprint 3")
- [ ] Teammates run `npm install` once (new packages: `@react-pdf/renderer` and `pdf-lib`)

The migrations only add functions. They do not change any table, menu item or saved order. They are
already run on the shared Supabase project, so do not run them again there.

## Issues completed

### Order summary PDF

| Issue | What was done |
| --- | --- |
| #47 Data model | One summary built from the prices saved with the order, so later menu price changes do not affect it. |
| #48 Printable PDF | Reference is searchable text. Long names wrap, and long orders continue over several pages with every line and the total. |
| #49 Customer download | **Download PDF** on the payment page, also after reopening a saved order. A failed download can be retried without ordering again. |
| #50 Staff download | **Download PDF** on every order card. Same reference and amounts as the customer copy. An expired session asks staff to sign in. |
| #51 Privacy | Customers need the secret token saved on their phone, so a guessed reference gets nothing. Tokens, receipt paths and review notes are never included. |

Added at Pravein's request: verified orders show **PAID**, the payment reference and the time of verification.
The staff PDF also includes the customer's receipt (photo or PDF). Customers never get the receipt pages.

### Sales dashboard

| Issue | What was done |
| --- | --- |
| #66 Malaysia days | A day runs from midnight to midnight in Malaysia, wherever the server is. |
| #67 Sales totals | Only verified orders count, once each, including the RM2 delivery fee. An empty day shows RM0.00. |
| #68 Order list | Each order shows its reference, time, batch, items, amount and payment status. Delivery status shows once an order is paid, because delivery cannot start before that. |
| #69 Sales page | Opens on today, with a date picker. Unpaid orders are marked "Not counted in sales". Empty days and loading errors look different, and errors have **Try again**. |

Added at the team's request: Monthly and Yearly views, charts and best sellers.

### US09 menu editing (parent story #9)

| Issue | What was done |
| --- | --- |
| #75 Permission | Only signed-in staff can edit, checked by both the website and the database. Only price and availability can change. |
| #76 Prices | Saved exactly in sen. RM0, negative and badly typed prices are refused. If two staff edit the same item, the second sees the latest price instead of overwriting it. |
| #77 Availability | One tap marks an item sold out or available. A failed change keeps the last saved state and can be retried. |
| #78 Menu page | New **Menu** page in the staff header, in menu order, with a clear message after each save. |
| #79 Checkout test | New prices reach the menu and checkout, old orders keep their price, and sold-out items cannot be ordered. |

## Problems found and fixed

- **Checkout takes one tap:** the separate "Review delivery details" button is gone. The total is on the
  **Place order** button, mistakes in the form are pointed out, and pressing Enter never places an order.
- **Price changes during checkout:** the customer now sees the new total and confirms it before ordering.
- **Lost connection after ordering:** trying again finds the saved order instead of wrongly reporting a price change.
- **Repeated "Needs review" label:** removed from the order card because it looked like a button.
- **Two items called "Ayam Cheesy" (M2 and MY2):** menu codes now show in Sales, the PDF, order cards and the customer's saved order.
- **Phone layout:** large sales amounts and chart labels no longer split or overlap.

## How it was tested (28 Dec 2026)

- 480 automated tests passed. ESLint and TypeScript found no problems.
- A clean install and production build succeeded.
- All 11 migrations ran in order on a test copy of the database, and 48 database checks passed. Guests, riders
  and customers could not change the menu.
- 100 checks passed on a running practice site with about 53,000 made-up orders.
- Customer and staff pages were checked at phone size, and monthly and yearly sales at computer size.

All test data was made up. No real customer data was used.

## Not tested yet

- The full 5-step check on the real Supabase project. The new functions are there, and they refuse visitors who
  are not signed in.
- Receipts from real banks.

## Known limits

- A locked, damaged or very large receipt cannot be added to the PDF. A note tells staff to use **View receipt**.
- Only the first 10 pages of a PDF receipt are included.
- The PDF cannot print emoji or Chinese and Tamil letters. They appear as "?".
- Orders placed before customer tokens existed have no customer PDF. Staff can still download them.

## Not part of this work

Sequential references, simpler tracking, rider search, US08 delivery groups (#52-65, #71-74) and the final
integration check (#70) are Mutallib's part. He builds them on top of this branch.

## Definition of Done

- [x] Acceptance criteria are satisfied.
- [x] Relevant tests or checks have been run and recorded.
- [x] Mobile screen behaviour has been checked.
- [x] No obvious personal-data leakage is present.
- [ ] Code has been reviewed by at least one reviewer.
- [ ] Checked on the real Supabase project after the migrations.
- [x] Issue or story evidence is linked to the work.

## Closes

GitHub closes these when the work is merged into `main`. If Mutallib opens the final pull request, copy these
lines into it.

Closes #47, closes #48, closes #49, closes #50, closes #51
Closes #66, closes #67, closes #68, closes #69
Closes #75, closes #76, closes #77, closes #78, closes #79
Closes #9
