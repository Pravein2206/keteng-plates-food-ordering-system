# AI Usage Log

One entry per task where an AI agent helped. Record what we asked, what it produced, what we
changed and what we learned.

---
## 2026-11-15: Project scaffold (chore/project-setup)

**Agent:** Claude Code (Claude Opus 5.5)
**Team member:** Pravein (Developer 1)

### Task
Scaffold the app: Next.js with TypeScript and Tailwind, a Supabase client, `.gitignore` and
`.env.example`, before Sprint 1 stories begin.

### Prompt / approach
1. Asked the agent to read CLAUDE.md and us01.md, explain its understanding and propose a plan
   **without writing code**.
2. The agent asked 7 clarifying questions (Supabase status, extra packages, testing tools,
   CLAUDE.md location, duplicate story files, Node version, linked issue). We answered and approved
   the plan before any code was written.
3. The agent worked in small commits on `chore/project-setup` and ran lint, tests and build.

### What the agent produced
- Next.js 16 app (App Router, `src/`, TypeScript, Tailwind, ESLint) with a placeholder home page
- Supabase browser and server clients in `src/lib/supabase/`, plus a settings check with a clear
  error message when keys are missing
- Vitest + React Testing Library with 6 passing tests
- `.env.example`, a stricter `.gitignore`, Node 24 LTS pinned via `.nvmrc` and `engines`
- `docs/supabase-setup.md` beginner guide, updated README and CLAUDE.md
- Removed 14 duplicate user story files; moved CLAUDE.md into the repo

### What was corrected along the way
- **Supabase key type:** the plan said "anon key". While writing the setup guide, the agent checked
  Supabase's docs and found the legacy anon key is being retired by the end of 2026. It switched to
  the newer **publishable key** and updated CLAUDE.md.
- **Test plugin:** the Next.js guide uses `vite-tsconfig-paths`, but Vitest warned that Vite now
  supports `@/` paths natively. The agent removed the extra dependency.
- **Node version:** Vercel's default is now Node 26, but we chose Node 24 LTS for the widest
  compatibility across team laptops and libraries.
- *Team review:* add anything the reviewer changes here.

### What we learned
- Ask the agent to plan and ask questions first. Its questions found problems we had not noticed
  (CLAUDE.md outside the repo, duplicate story files).
- AI knowledge can be out of date. Checking official docs (Vercel, Supabase, the Next.js docs
  bundled in `node_modules`) caught two outdated assumptions.
- The publishable key is safe to be public. Real security comes from Row Level Security rules.

### Still uncertain / follow-ups
- Supabase project not created yet (see `docs/supabase-setup.md`).
- 7 moderate `npm audit` warnings in ESLint's dev-only tooling; no fix available until
  `eslint-config-next` updates. They do not affect the deployed app.
- PWA setup is still to be decided.

---

## 2026-11-15: US01 View menu and available items (feature/us01-menu, issue #1)

**Agent:** Claude Code (Claude Opus 5.5)
**Team member:** Pravein (Developer 1)

### Task
Show the current menu with prices and "Sold out" labels, with a clear error and retry state, using
real data from Supabase.

### Prompt / approach
1. Asked the agent to explain US01 and propose a plan before coding.
2. The agent asked about the Supabase project, menu fields, how sold-out items should behave and
   which menu data to use. We gave it the owner's Google Form menu and decided:
   - real menu (owner approved), items without a price left out
   - names tidied (capital letters only), English interface text
   - sold-out items show a label and no add button
3. We created the Supabase project ourselves using `docs/supabase-setup.md`, and ran the SQL files
   in the dashboard. The agent never had the database password or secret key.

### What the agent produced
- SQL: `menu_categories` and `menu_items` tables (prices in sen, unique item codes), read-only Row
  Level Security for guests, and a seed of the 25 priced items from the Google Form
- `formatRinggit` (sen to "RM14.90"), `getMenu` (loads and orders the menu)
- `MenuItemCard`, `MenuList`, `MenuSkeleton`, the menu home page and `error.tsx` with Try again
- 24 passing tests, including one or more for each acceptance criterion

### Verification
- Guest key can read 25 items; a guest attempt to change a price was blocked by RLS.
- At 375px: real menu in 5 sections, no horizontal scroll, no console errors, light and dark mode.
- Error state seen for real (before the tables existed). Sold out seen for real by setting M3
  `is_available = false` in the Table Editor.
- Empty state is covered by an automated test only.

### What was corrected along the way
- The agent first said 27 seed items; the real count is 25 (its counting mistake, no item missing).
- The agent's SQL instructions were buried in a long message and we missed them. Lesson for us
  and the agent: put actions the human must take at the end, as clear numbered steps.
- Crossed-out prices on sold-out items looked like a discount, so they are greyed out instead.
- An old test server was still holding the port, so the first manual check showed the old page.
- *Team review:* add anything the reviewer changes here.

### What we learned
- Security rules (RLS) are enforced by the database, so even someone using the public key
  directly cannot edit the menu.
- Next.js 16 caches pages by default. Reading the menu inside `<Suspense>` with the
  cookie-based Supabase client keeps it fresh, so "Sold out" changes appear on the next reload.

### Still uncertain / follow-ups
- Prices for the sold-out items left out (M10, M11, M13, M15, M16, N2, S3, AK1-4, SM1-4).
- Until US09, the owner or staff must mark items sold out in the Supabase Table Editor.
- Whether "Add On" items can be ordered alone is a business rule to settle in US02.

---

## 2026-11-15: US02 Cart totals and delivery fee (feature/us02-cart, issue #2)

**Agent:** Claude Code (Claude Opus 5.5)
**Team member:** Pravein (Developer 1)

### Task
Let customers add available items, change quantities, and see item totals plus the RM2 delivery
fee charged once. Block checkout for an empty cart or invalid quantities.

### Prompt / approach
1. Asked the agent to explain US02 and propose a plan first. It asked six questions.
2. Decisions we made:
   - save the cart on the phone (localStorage) and drop it after 24 hours; we asked for the pros
     and cons of each option before choosing
   - no maximum quantity until the owner decides
   - pressing − at 1 removes the item
   - `/checkout` is a placeholder until US03
   - items that sell out while in a cart are flagged and block checkout
   - add-ons need at least one **main** dish; drinks can be ordered alone
3. Unconfirmed business rules went into GitHub issue #19 ("Questions for the owner").
4. We changed the plan once: first the agent let drinks count as a main for add-ons; we said
   add-ons need a real main dish, so it switched from a yes/no add-on flag to section types
   (`main`, `add_on`, `drink`).

### What the agent produced
- `0003_category_kinds.sql`: section type per menu section (we ran it in the SQL Editor)
- `cart-total.ts`: the single tested total function (integer sen, RM2 once, rejects empty carts
  and zero/negative/decimal quantities)
- `cart.ts` (rules), `cart-storage.ts` (save/load with 24-hour expiry), `cart-store.ts` +
  `CartProvider` (shared cart)
- Add button and − 1 + stepper, sticky cart bar, `/cart` page, `/checkout` placeholder
- 80 passing tests

### Verification (375px, real Supabase menu)
- M1 + M4: cart bar and cart page both show RM25.00 (the story's example).
- Cart survived a page reload; only item ids and quantities are saved.
- + on the cart page updated the line (2 × RM8.00) and the total (RM33.00).
- Checkout rules with real items: add-ons only and add-on + drink blocked; drinks only and
  main + add-on allowed; sold-out M3 flagged; empty cart blocked.
- No horizontal scroll, no console errors.

### What was corrected along the way
- A one-off command used `python`, which on Windows opened the Microsoft Store and hung. The agent
  stopped it and used its file-editing tool instead.
- During the manual check, pages got stuck on "Loading menu…". The agent tested and ruled out its
  first guess (the cart storage) and found the real cause: the Browser pane in the Claude app was
  hidden, so the browser paused the animation timer React uses to show streamed content. Not an
  app bug; it worked as soon as the pane was visible. Lesson: keep the preview visible while
  testing, and test a hypothesis before "fixing" code.
- Stopping a background server task did not always stop the Node process holding the port; the
  agent now checks the port and stops only its own Next.js process.
- *Team review:* add anything the reviewer changes here.

### What we learned
- Keeping money in whole sen and in one function makes totals easy to test (e.g. RM25 example).
- Unconfirmed business rules should be written down (issue #19) and coded so they are easy to
  change: here, section types live in the database, not in the code.
- The cart total is for display only. In US04 the server must recalculate it from database
  prices.

### Still uncertain / follow-ups
- Max quantity per item, add-ons alone and drinks alone: waiting for the owner (issue #19).
- `/checkout` is reachable by typing the URL even with an empty cart; US03 must guard it.
- The cart is cleared after an order is placed in US04 (not yet built).

---

## 2026-11-18: US03 Delivery details and checkout (feature/us03-delivery)

**Agent:** GitHub Copilot

### Task
Implement the US03 delivery-details stage and connect it to the US02 cart without building US04 order submission or payment verification.

### Prompt / approach
1. Read `us03.md`, inspected the latest `origin/feature/us02-cart` commit (`d6a85d1`) and its cart provider, cart rules, prices and checkout placeholder.
2. Used the current clean, isolated worktree for `feature/us03-delivery`, based on that US02 commit. No existing teammate worktree or branch was changed.
3. Kept delivery-batch names configurable and did not invent delivery times or cut-offs. Unconfigured batches are selectable, with a visible notice that owner confirmation is pending.
4. Read the Next.js 16 App Router guidance bundled in `node_modules/next/dist/docs/` before writing the checkout UI.

### What the agent produced
- A responsive checkout form for name, Malaysian phone, address and one of four delivery batches, with field validation and a review summary.
- Configurable batch enablement and cut-offs evaluated in `Asia/Kuala_Lumpur`, including an exact close-at-cut-off boundary.
- A typed `CheckoutData` contract containing validated delivery details and item IDs/quantities. It excludes totals so US04 must recalculate from database prices.
- Checkout cart guards, fresh menu prices/availability, one RM2 delivery charge, and localStorage-backed cart preservation when returning to the cart.
- Focused validation, batch-schedule and checkout tests.

### Verification
- `npm test`: 100 tests passed across 14 files.
- `npm run lint`: passed.
- `npx tsc --noEmit`: passed.
- `npm run build`: Next.js compilation and TypeScript passed; prerendering then stopped because `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are not configured locally. No `.env.local` or credentials were added.
- The installed runtime was Node 26.13.1 rather than the repository's required Node 24, so npm reported an engine warning.

### What was corrected along the way
- Checkout now rejects whitespace-only names and addresses, validates Malaysian phone formats, and re-checks batch availability when details are reviewed.
- The checkout review state explicitly says order submission is not available yet and that no order has been saved.

### What we learned
- Reusing the existing cart store and single total function preserves quantities and avoids charging the delivery fee twice.
- Cut-offs can be represented as Malaysia-local dates/times, so the app does not depend on the customer's device timezone or invent schedules.

### Still uncertain / follow-ups
- The restaurant owner must confirm delivery schedules, cut-offs and batch availability before those settings are configured for real ordering.
- US04 must accept `CheckoutData`, revalidate item IDs and quantities, recalculate the total from current database prices and persist the order. The checkout does not submit or save an order.
- Configure local Supabase publishable settings and use Node 24 to verify the production build in the project runtime.

---

## 2026-11-18: US04 Order submission and staff queue (feature/us04-orders)

**Agent:** GitHub Copilot

### Task
Implement US04 on an isolated branch based on the latest `origin/feature/us03-delivery`, with
idempotent order submission, success-only confirmation, private staff access, and no payment
automation.

### Prompt / approach
1. Read `us04.md`, the US02/US03 checkout and cart implementation, existing Supabase migrations,
   and the Next.js 16 Route Handler, Proxy, authentication and data-security guides bundled with
   the installed Next.js package.
2. Refreshed `origin/feature/us03-delivery` and verified the exact `feature/us04-orders` branch
   starts at its tip. No files on another branch were changed.
3. Keep customer submission on a server endpoint and use a database function for atomic,
   idempotent persistence and current menu price calculation. Restrict queue reads using trusted
   staff app metadata and RLS.

### What the agent produced
- An order schema, private staff-only read policies, and a fixed-search-path `SECURITY DEFINER`
  function that uses current database prices, adds the existing RM2 fee once, and returns the
  same reference for a repeated matching idempotency key.
- A `delivery_batches` table seeded with the existing four settings. Both server validation and
  the database function enforce enabled status and Malaysia-local cut-offs, using current labels
  rather than duplicated hardcoded values.
- Server validation and persistence handling, checkout retry behavior, and a confirmation shown
  only after a saved-order result is returned.
- Staff sign-in, session refresh, protected order queue, and sign-out.
- Focused tests for successful, failed and duplicate submissions, staff authorization, and the
  confirmation/retry behavior.

### What was corrected along the way
- The generated branch name initially did not match the requested exact name. A separate exact
  branch was created from the freshly fetched origin tip before any files were edited.
- A correctness review found hardcoded batch labels and no database-side cut-off check. The
  migration now stores the existing settings in `delivery_batches`, and the checkout, API and RPC
  all use that table; no new schedules were invented.
- *Team review:* add anything the reviewer changes here.

### What we learned
- Database uniqueness plus a payload comparison is needed for reliable idempotency; client-side
  button disabling alone cannot prevent duplicate orders after network retries.
- A staff page check is not sufficient by itself. Order-table RLS independently checks trusted
  app metadata before returning customer details.

### Verification
- `npm test`: 111 tests passed across 17 files.
- `npm run lint`: passed.
- `npx tsc --noEmit`: passed after Next.js generated its route/layout types.
- `npm run build`: compilation and TypeScript passed; prerendering stopped because
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are not configured.
- The available runtime was Node 26.13.1 rather than the repository's required Node 24, so npm
  reported an engine warning.

### Still uncertain / follow-ups
- No Supabase credentials were available, so the migration, RPC grants/RLS, staff metadata
  provisioning, live insert/retry behavior, and live staff queue could not be exercised.
- The restaurant owner must still confirm delivery batch schedules and cut-offs. The code reuses
  current configured batch availability and does not invent times or payment rules.

---

## 2026-11-18: Restaurant UI redesign (feature/ui-redesign)

**Agent:** GitHub Copilot
**Team member:** Mutallib (Scrum Master / Product Owner)

### Task
Refresh the customer ordering and staff queue presentation with a warm cream, deep green and
orange restaurant visual system without changing ordering behavior, contracts, authentication or
database logic.

### Prompt / approach
1. Inspected the merged US01-US04 implementation, user stories, routes, components, tests and
   existing Tailwind styling before editing.
2. Confirmed the redesign branch points at the latest `origin/main`, which already contains the
   merged Sprint 1 PRs.
3. Read the installed Next.js 16 App Router, CSS and image guidance before changing the UI.
4. Reused the existing components and dependencies. No approved image assets were present, so no
   food photos were invented or added.

### What the agent produced
- A responsive visual refresh for the menu, cart, checkout, confirmation, staff login and staff
  order queue.
- Shared accessible focus states, warm surface colors, rounded cards, clearer hierarchy and
  mobile-friendly tap targets.
- No changes to Supabase migrations, API routes, cart calculations, validation, authentication or
  order submission behavior.

### Verification
- `npm test`: 111 tests passed across 17 files.
- `npm run lint`: passed.
- `npx tsc --noEmit`: passed.
- `npm run build`: compilation and TypeScript passed; prerendering stopped because local
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are not configured.
- The available runtime was Node 26.13.1 rather than the repository's required Node 24, so npm
  reported an engine warning.

### What we learned
- Presentation-only changes can preserve the full ordering flow when existing component props,
  state stores and server boundaries are kept unchanged.
- The repository needs local Supabase publishable settings for a complete production build and
  live visual preview.

---

## 2026-11-18: Visual refinement pass for restaurant UI (feature/ui-redesign)

**Agent:** GitHub Copilot
**Team member:** Mutallib (Scrum Master / Product Owner)

### Task
Make the existing redesign substantially more polished while keeping all US01-US04 behavior,
Supabase data, API contracts, authentication and calculations unchanged. No restaurant food
photographs were available or approved.

### What the agent produced
- A structured landing-page hero with Keteng Plates branding, a clear Order now link and a CSS-only
  plate illustration.
- Live category navigation linked to the existing Supabase category sections.
- Responsive food-card layouts with image-ready decorative placeholders, real menu names/prices,
  add controls and clear sold-out states.
- Preserved the existing cart bar and customer/staff flows.

### Verification
- `npm test`: 111 tests passed across 17 files.
- `npm run lint`: passed.
- `npx tsc --noEmit`: passed.

### What we learned
- CSS-only placeholders keep the design distinctive and image-ready without implying that
  decorative artwork is an actual restaurant photograph.
## 2026-11-18: Production-quality UI redesign (mutallib03-feature/ui-redesign)

**Agent:** GitHub Copilot using Copilot SDK in VS Code
**Team member:** Mutallib (Scrum Master / Product Owner)

### Task
Redesign the customer menu, cart and checkout, and apply consistent presentation to staff and
loading/error states without changing US01-US04 business behavior.

### Prompt / approach
1. Read US01-US04 and inspected the existing redesigned branch, shared components, Tailwind setup,
   Supabase menu shape and cart/checkout logic.
2. Asked for scope decisions and created a written plan; the plan was approved before editing.
3. Changed presentation only. Menu categories remain data-driven, RM2 totals and delivery validation
   remain in their existing functions, and order/submission APIs were not modified.

### What the agent produced
- Sticky responsive navigation with desktop and mobile layouts and a live cart count
- Vertical full-width menu categories with horizontally scrollable category links
- Improved food cards and a reusable illustrated placeholder
- Redesigned cart and checkout layouts, mobile checkout actions, staff pages and loading/error
  states

### Verification
- `npm test`: 17 test files, 111 tests passed
- `npm run lint`: passed
- `npx tsc --noEmit`: passed
- `npm run build`: compile and TypeScript passed, but prerendering was retried after marking the staff
  queue dynamic; see the final verification report for the rerun result

### What was corrected
- A duplicate accessible remove-name collision in the cart was removed by showing the explicit
  Remove control only for sold-out lines.

### What we learned
- Staff queue pages must remain runtime-rendered because they read authenticated, uncached data.
- Accessible labels and test-facing text should remain stable while visual structure changes.

---

## 2026-11-18: UI/UX Pro Max targeted polish (mutallib03-feature/ui-redesign)

**Agent:** GitHub Copilot using Copilot SDK in VS Code
**Team member:** Mutallib (Scrum Master / Product Owner)

### Task
Apply approved recommendations 1-4 from the UI/UX audit without redesigning the existing
customer/staff layouts or changing business logic.

### What the agent produced
- Replaced emoji and decorative navigation/hero glyphs with a small accessible SVG icon primitive.
- Added semantic Tailwind tokens for the existing cream, green and orange palette, shared borders and
  elevation.
- Reduced excessive uppercase/decorative typography in menu, cart and checkout sections.
- Kept cart thumbnails visible on mobile and moved the sticky checkout actions into the valid checkout
  render path with safe-area bottom padding.
- Added reduced-motion handling and the Next.js scroll-behavior metadata attribute.

### Verification
- `npm test`: 17 test files, 111 tests passed
- `npm run lint`: passed
- `npx tsc --noEmit`: passed
- Browser smoke checks passed at 375px, 430px and 768px for responsive navigation and checkout form
  visibility.

### Still needing manual verification
- Human visual review of spacing, typography and contrast at 1440px.
- Keyboard tab-through and screen-reader announcement checks.
- Checkout submission flow against configured Supabase data.

---

## 2026-12-05: US05 Payment receipts and payment review (feature/us05-payment-receipts)

**Agent:** Claude Code (Claude Opus 5.5)
**Team member:** Pravein (Developer 1)

### Task
Let customers upload a payment receipt and bank payment reference after ordering, and let staff
verify or reject payments, ready for the Sprint 2 presentation on Thu 10 Dec.

### Prompt / approach
1. Asked the agent to read us05.md and explain everything before coding. The story had **no
   acceptance criteria**, so the agent proposed a design and asked questions first.
2. Over several rounds we decided: guests only (no accounts), a shorter random reference with a Copy
   button, a required payment reference ID (so images can be deleted later), four rejection reasons,
   a WhatsApp message button for rejections, undo for staff, and restoring the payment step after a
   reload. We wrote our own acceptance criteria into us05.md.
3. The agent worked in small commits: migration, helpers with tests, customer screens, staff screens,
   docs.

### What the agent produced
- `0005_payment_review.sql`: short `KP-XXXX-XXXX-XXXX` references, payment status and review
  columns, a private receipt bucket with storage rules, and guest/staff database functions
- Customer: `/payment` page (reference + Copy, amount, receipt + payment reference upload, photo
  shrinking, error/retry), restore after reload, "Save order details" picture, home page reminder
- Staff: status badges and filter, 5-minute private receipt links, Verify / Reject with reasons /
  Undo, WhatsApp button with a prefilled English message
- 31 new tests (203 in total, all passing); lint and build pass

### What was corrected along the way
- **Customer accounts vs guests:** we worried a lost reference makes the app useless. We compared
  accounts, SMS codes and phone-only lookup (unsafe) and kept guests, adding Copy, save-on-phone and
  a summary picture. Recovery with phone + bank reference was proposed for US07.
- **"Save" timing:** we first wanted saving after the upload. The agent pointed out customers leave
  for their bank app first, so the reference is now saved automatically at order time, and the
  picture is offered after upload.
- **"Send to my WhatsApp"** was proposed and then dropped: we thought customers would not use it.
- **Storage limits:** the free plan (about 1 GB) could fill in weeks, so photos are shrunk before
  upload and the payment reference ID is stored as text.
- The agent's own test had a rounding mistake (925 vs 924 px), which the test run caught.
- **After our own staff test:** the bright green WhatsApp button still looked "to do" after we had
  messaged the customer. We changed the flow to one "Reject and message customer" step, record the
  time WhatsApp was opened (migration 0006) so all staff see it, and turn the button into a plain
  "Message again". We also removed the "…" from "Reject" and added light status colours to cards.
- *Team review:* add anything the reviewer changes here.

### What we learned
- A story without acceptance criteria needs them written first, otherwise "done" means nothing.
- Think about the real customer journey (switching to the bank app, phones reloading tabs), not
  just the happy path.
- Security rules belong in the database. The UI hides buttons, but the database is what stops a
  non-staff user from changing a payment.

### Still uncertain / follow-ups
- **Not yet tested against a real database:** the Supabase project was paused. Migration 0005 and
  the storage upload must be tested end to end (steps in `docs/supabase-setup.md`).
- Real DuitNow QR / bank details are still needed from the owner.
- The owner should decide how long to keep receipt images.
- US07: status page by reference, re-upload after rejection, lost-reference recovery.

## 2026-12-05: US06 Kitchen totals (feature/us06-kitchen-totals)

**Agent:** Claude Code (Claude Opus 5.5)
**Team member:** Pravein (Developer 1)

### Task
Give the kitchen a page with totals of paid items per day and per delivery batch, and give staff
pages their own header.

### Prompt / approach
1. Same as US05: asked the agent to read us06.md, list its doubts and plan before coding. The story
   again had **no acceptance criteria**, so we agreed them first and wrote them into us06.md.
2. Decisions: today (Malaysia time) by default with a date picker, no future days; whole-day total,
   then one card per batch grouped Mains / Add-ons / Drinks; big numbers count Verified orders only,
   with a grey "+N waiting for payment check"; no printing.
3. We asked the agent to check whether staff roles were mentioned anywhere. They were not, so every
   staff account can see the page.
4. Small commits: helpers with tests, kitchen page, staff header, docs.

### What the agent produced
- `kitchen-totals.ts` (one tested function that builds all totals) and `malaysia-day.ts`
- `/staff/kitchen` page, `/api/staff/kitchen` route, loading and error pages for staff
- Background check every minute with a "Totals have changed. Show latest" bar, instant update when
  the tab comes back, and a small "Last updated · Refresh now"
- Staff header (Orders · Kitchen · Sign out) instead of the customer Home / Menu / Cart / Order now
- 24 new tests

### What was corrected along the way
- **Auto refresh:** the first idea refreshed the page on a timer. We did not want numbers moving
  while staff are reading them, so the agent changed it to a background check that only offers
  "Show latest", plus an update when staff return to the tab.
- **Staff header:** we pointed out that Home / Menu / Cart / Order now are useless for staff, so
  staff pages now get their own header.
- **Misleading error:** a staff page that failed to load said "couldn't load the menu". Staff pages
  now have their own error message with Try again.
- **After our own look at the pages:** we removed the small orange labels and descriptions above
  the titles, made the order queue open on today (newest first) with a day picker, and added
  "Last updated · Refresh now" plus a "New orders or changes" bar to the queue. Unlike the kitchen
  page, coming back to the tab only shows the bar, so a half-typed reject reason is never lost.
- **Sample data:** we asked for test orders. The agent wrote `supabase/dev/sample-orders.sql`
  (12 fake orders for today, 3 per batch) as a script, not a migration, so it never reaches the real
  shop database.
- The background check returns only order ids and states, not customer details.
- **Unpaid orders:** we noticed Awaiting receipt orders could not be removed. We asked why an order
  can exist without a receipt; the agent explained the order must be saved first (final total,
  reference, secure upload). We chose to reuse "Rejected" (no new status) with three no-receipt
  reasons, an "order cancelled" WhatsApp message, "Reject without message", and Undo back to
  Awaiting receipt (migration 0007). The agent's first version still showed "View receipt" on such
  orders; a test caught it.
- *Team review:* add anything the reviewer changes here.

### What we learned
- "Today" must be worked out in Malaysia time, not the server's time (Vercel runs in UTC), or the
  day would start at 8 am.
- Showing waiting orders separately lets the kitchen plan ahead without cooking unpaid orders.

### Still uncertain / follow-ups
- Confirm with the owner that Verified-only is the right rule for cooking.
- The PR is opened after US05 (#24) is merged, because this branch builds on it.

---

## 2026-12-07: US05 owner feedback and secure receipt replacement

**Agent:** Copilot SDK in VS Code
**Team member:** Mutallib (Scrum Master / Product Owner)

### Task
Complete the owner-confirmed US05 receipt re-upload and customer payment-status workflow without
changing the original US05 or US06 branches, applying migrations, or integrating an unprovided QR.

### Prompt / approach
- Verified the clean feature branch and that it starts from Pravein's US05 commit.
- Read US05, the payment/upload code, and migrations 0005 and 0006. Compared migration 0007 and the
  kitchen query from the US06 branch before making database changes.
- Confirmed with the user that receipt actions need a separate random customer token, with only its
  SHA-256 hash stored in the database. The raw token stays in the customer's saved order; its hash
  authorizes limited status reads and receipt uploads. Database functions and Storage RLS enforce
  these checks.
- Read the bundled Next.js 16 Route Handler and Client Component guides before editing Next.js code.

### What the agent produced
- Order submission now registers a 256-bit customer access token hash atomically. The customer
  payment page requests current status securely and offers a corrected-receipt upload after an
  eligible rejection.
- Receipt uploads use short-lived, single-object grants. The token and its hash are not included in
  receipt object paths; receipt storage remains private, and customer operations cannot verify
  payments.
- Added migration 0008 after the US06 migration 0007, documented the sequence, and added focused
  tests for access hashes, status refresh, initial/replacement uploads, and duplicate/unauthorized
  attempts.

### What was corrected along the way
- The user selected a separate customer token instead of reusing the checkout idempotency key.
- Migration 0007 already exists on the US06 branch. Migration 0008 depends on it and does not edit
  it; neither migration was applied.
- No official QR image was available in the workspace, so the existing placeholder remains.
- The US06 kitchen query includes both `verified` and `pending_review`. It was left unchanged because
  the user asked to keep this work strictly within US05.

### What we learned
- A random order reference is not proof of customer ownership. Guest uploads need a separate
  capability checked by both database functions and storage policy.
- Supabase Storage insert policies cannot read a request-body token, so a short-lived upload grant
  allows Storage RLS to authorize one private object without putting the customer token in its path.

### Still uncertain / follow-ups
- Migration 0008 has not been run against Supabase; review it with migrations 0005–0007 and test the
  sequence against a non-production project before use.
- Historical orders are preserved but do not receive customer credentials. Customers without a
  saved credential cannot use secure status/re-upload until a recovery process is designed.

### Validation
- `npm test`: passed (30 test files, 225 tests).
- `npm run lint`: passed.
- `npx next typegen` and `npx tsc --noEmit`: passed.
- `npm run build`: compilation and TypeScript passed; prerendering stopped because
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are not configured locally.

## 2026-12-07: Integrating the owner-provided DuitNow QR

**Agent:** Copilot SDK in VS Code

### Task and approach
- Added the attached official QR image unchanged at `public/duitnow-qr.jpeg`; verified the copied
  file against the attachment with SHA-256.
- Replaced the payment-page placeholder with a responsive Next.js Image, preserving the prominent
  amount and manual banking/e-wallet payment and receipt-upload instructions.

### Validation
- `npm test -- src/components/PaymentStep.test.tsx`: passed (12 tests).
- `npx eslint src/components/PaymentStep.tsx src/components/PaymentStep.test.tsx`: passed.
- `npx tsc --noEmit`: passed.
- The US06 kitchen filter must exclude `pending_review` before kitchen totals are used for
  preparation.

## 2026-12-07: US05 token security and upload-limit review

**Agent:** Copilot SDK in VS Code

### Task and decisions
- Addressed an independent review finding that sending a browser-computed SHA-256 digest made the
  stored digest a reusable credential.
- The user approved hashing the original random token inside PostgreSQL security-definer functions.
  The token is sent only in HTTPS request/RPC bodies; application errors, URLs, receipt paths and
  staff views do not contain it.
- The user chose to defer legacy-order recovery. Orders without a credential remain inaccessible
  through customer status/upload functions; a future staff-issued, one-time code needs separate
  approval and private identity verification.
- The user approved five upload grants per order per rolling 24 hours. No receipt files are
  automatically deleted; retention/cleanup remains an owner decision.

### What the agent produced
- Updated checkout, status refresh and receipt upload to send the original token to the database;
  database functions compute and compare its SHA-256 digest and store only that digest.
- Prevented idempotent retries from assigning a new token to a historical order without an existing
  access record. Added a 0006/0007 migration preflight and documented the merge/deployment sequence.
- Replaced the lifetime five-file cap with the approved grant-rate limit and customer-facing
  guidance. Receipt objects remain private and are not deleted by the migration.
- Added security-focused TypeScript and migration-contract tests.

### Final validation
- `npm test`: passed (31 test files, 234 tests).
- `npm run lint`: passed.
- `npx tsc --noEmit`: passed.
- `git diff --check`: passed.
- `npm run build`: compilation and TypeScript passed; prerendering stopped on `/cart` because
  `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are not configured in this
  workspace.
- Migration 0008 was reviewed locally but was not applied to Supabase.

## 2026-12-07: US06 verified-only kitchen totals (feature/us06-owner-feedback-mutallib03)

### Task
- Update kitchen totals to include verified payments only and display the owner-confirmed delivery times.

### Prompt / approach
- Keep the work isolated to the US06 worktree. Query and calculate verified orders only, remove waiting-payment quantities from the kitchen view, and display batch times without changing stored labels or inventing cutoffs.
- Preserve the payment-review queue, kitchen refresh behavior, responsive layout, and staff authorization.

### What the agent produced
- Restricted the kitchen query and totals calculation to `payment_status = verified`.
- Removed pending-payment quantities from the kitchen dashboard and added the confirmed times to each batch label.
- Updated kitchen calculation, query, and UI tests. No SQL migration was needed because database labels were not changed.

### Verification
- `npm test -- src/lib/kitchen-totals.test.ts src/lib/supabase/kitchen-store.test.ts src/components/KitchenTotalsView.test.tsx` — passed, 3 files and 18 tests.
- `npm test` — passed, 35 files and 254 tests.
- `npm run lint` — passed.
- `npx tsc --noEmit` — passed after Next.js generated route helper types.
- `npm run build` — compilation and TypeScript checks passed; prerendering stopped because Supabase URL and publishable key are not configured in this workspace.
- `npm ci` restored dependencies from the existing lockfile. The environment is Node 26.13.1 while `package.json` specifies Node 24.x; npm reported 8 dependency audit issues (7 moderate, 1 critical). No dependency changes were made.

### What was corrected along the way
- The initial targeted test run could not start because this worktree had no installed dependencies. Dependencies were restored from the tracked lockfile before rerunning validation.

### What we learned
- Kitchen batch times can be presented as display labels, so stored labels and cutoff settings stay untouched.
- The US05 branch has a separate pending migration 0008. If a database migration is later needed, integrate it after 0008 and number it 0009; no US06 migration was created here.

### Still uncertain / follow-ups
- Run the production build in an environment configured with the project's Supabase public URL and publishable key.

## 2026-12-08: US07 customer tracking and fulfillment

**Agent:** Codex

### Owner decisions

- Use the official DuitNow QR and staff-only manual receipt verification for Sprint 2. Customers can
  replace a rejected receipt. Automatic online payment is preferred for later work.
- Show verified paid quantities by menu item and across the whole day. Use the confirmed delivery
  times of 12 PM, 2 PM, 6 PM and 8–10 PM.
- Show Waiting for Payment, Payment Confirmed, Preparing, Ready for Delivery, Out for Delivery and
  Received by Customer. Show Payment Under Review and Payment Rejected when applicable. Restaurant
  staff record the delivery updates they receive from riders.

### Work completed

- Continued the unfinished US07 work without resetting the branch. Fixed the homepage crash when a
  saved order was present and made `/payment` distinguish saved order details from confirmed status.
- Preserved secure receipt replacement and the staff payment queue for a database at migration 0008.
  The whole-day kitchen card now shows the total quantity alongside its per-item quantities.
- Updated migration 0009 so PostgreSQL enforces ordered, staff-only fulfillment and blocks payment
  undo after preparation begins. Kept the customer lookup scoped to the token holder and documented
  its response fields and rollout dependencies. The migration remains pending an approved database test.

### Future work recorded from the owner

- An order confirmation summary and a warning for unusually large quantities.
- Real food photographs.
- Configurable delivery cutoffs and maximum batch capacities.
- Daily sales reports, rider assignment, menu management and support for 100–200 orders daily.
- Separate rider accounts and GPS are outside Sprint 2.

### Validation

- Full Vitest suite passed with 346 tests in 47 files. All 13 failures from the initial review were resolved.
- ESLint, Next.js route type generation, standalone TypeScript and `git diff --check` passed.
- Checks used Node 26.13.1, the runtime available in this workspace. The project targets Node 24.
- The standard production build stopped when it could not reach Google Fonts. An offline production
  build passed with the bundled Geist font and placeholder Supabase settings supplied to the build
  process. These checks used mocks or fixtures for Supabase. Migration 0009 was not applied.

## 2026-12-28: Sprint 3 admin work: menu editing, order PDF, sales dashboard (feature/sprint3-admin)

**Agent:** Claude Code (Opus 5.6), working with Pravein

### Task
- Issues #47-51 (order summary PDF), #66-69 (sales report), #75-79 (US09 menu editing), plus fixes.

### Prompt / approach
- Shared Mutallib's task split and the owner's comments. The agent read the issues and the code, then
  wrote a plan with questions. Pravein answered them and shared an example dashboard before any code
  was written.

### What the agent produced
- Staff **Menu** page: change one item's price or availability, with a warning if someone else
  changed it first.
- One PDF layout for customers and staff, built from the saved order.
- Staff **Sales** page: daily, monthly and yearly totals, charts, best sellers and the day's orders.
- Migrations 0010 and 0011 (written, **not applied** to Supabase).
- Fixes: a price change during checkout now asks the customer to check the new total; a sold-out item
  no longer says "retry"; the "Needs review" pill that looked like a button is gone.

### What we corrected
- Pravein kept name and phone in the PDF, replaced the saved picture with the PDF, and removed the
  suggested maximum price because the owner never asked for one.
- Looking at the real screens found a bug the tests had missed ("RM,336.51"). It now has a test.

### Verification
- `npm test`: 460 tests passed. Lint passed.
- All 11 migrations ran in order in a temporary in-memory Postgres with a simplified stand-in for
  Supabase sign-in and storage. 37 checks on the new functions passed (permissions, conflicts, old
  prices kept, Malaysia midnight).
- Production build passed from a clean checkout. 20 checks passed against the running build with a fake
  local database: PDFs, sign-in rules, sales pages, menu edits and checkout after a price change.
- **Not tested yet:** the same steps against the real Supabase project, which needs the migrations.

### What we learned
- A test that passes does not mean the screen looks right. Check the page as well.
- Supabase returns at most 1,000 rows per request, so monthly totals are added up in the database.

## 2026-12-28: Sprint 3 full check with example sales (feature/sprint3-admin)

**Agent:** Claude Code (Opus 5.6), working with Pravein

### Task
- Find out why the Monthly and Yearly sales pages fail, and test every business rule with example sales.

### Prompt / approach
- Read the error in the server log. Then ran the production build against a practice database: real
  Postgres in memory, our 11 migrations and security rules, and about 53,000 made-up orders. The
  Supabase sign-in, storage and web API were small stand-ins. The shop's data was not touched.

### What the agent found and fixed
- Monthly and Yearly fail because migration 0010 is not applied to Supabase yet. The page is correct.
- If an order was saved but the reply was lost, and then the price changed, a retry said "prices have
  changed". The price check now runs inside the database, together with saving the order.
- "Ayam Cheesy" is both a set (M2) and an add-on (MY2). Best sellers, the PDF and the order cards now
  show the menu code.
- Large amounts broke the layout on phones: the total split over two lines, chart labels overlapped,
  and the chart scale was twice as high as needed.

### Verification
- 461 automated tests, lint and type checks passed. 37 database checks passed.
- 92 checks passed on the running site: sign-in, sales totals compared with separate database sums,
  ordering rules, menu editing, receipts, delivery steps and PDFs.
- Looked at the sales, menu, checkout and payment pages in a browser at phone size.
- **Not tested yet:** the real Supabase project, which needs migrations 0010 and 0011.

### What we learned
- Small sample numbers hide layout problems. Test with realistic amounts.

## 2026-12-28: Payment details on the order PDF (feature/sprint3-admin)

**Agent:** Claude Code (Opus 5.6), working with Pravein

- **Task:** Pravein reported that the PDF did not show the payment for verified orders.
- **Cause:** it only said "Payment Confirmed" in one plain line, like any other status.
- **What changed:** verified orders now show a PAID mark, "Total paid", the payment reference and when
  staff verified the payment. Orders that are not verified show none of these. Migration 0010 was updated
  (it is not applied to Supabase yet).
- **Verification:** 465 automated tests, 37 database checks and 92 checks on the practice site passed.
- **What we learned:** a status that is technically there can still be missed. Make the important one stand out.

## 2026-12-28: Payment proof page in the staff PDF (feature/sprint3-admin)

**Agent:** Claude Code (Opus 5.6), working with Pravein

- **Task:** Pravein asked for the payment proof inside the PDF, so the PDF is the final proof.
- **What changed:** the staff PDF of a verified order has a second page with the customer's receipt photo,
  the total, the payment reference and the verified time. No new migration is needed.
- **Decisions:** only staff get the receipt photo, because receipts are private to staff. A PDF receipt, a
  damaged photo or a deleted file gets a short note instead of the photo.
- **What we corrected:** the PDF library silently left a blank page for a damaged photo. It now says so.
- **Verification:** 475 automated tests and 97 checks on the practice site passed. Sample receipts only.
- **Not tested yet:** receipts stored in the real Supabase project.

## 2026-12-28: PDF receipts inside the staff PDF (feature/sprint3-admin)

**Agent:** Claude Code (Opus 5.6), working with Pravein

- **Task:** Pravein approved adding `pdf-lib`, so receipts uploaded as PDF files are included too.
- **What changed:** the pages of a PDF receipt are added after the payment proof page (first 10 pages at most).
- **Decisions:** a locked, damaged or very large receipt gets a note telling staff to use View receipt.
  "Very large" means the finished PDF would pass 4 MB, because Vercel refuses replies above 4.5 MB.
- **Verification:** 479 automated tests and 100 checks on the practice site passed. Sample receipts only.
- **Not tested yet:** real bank PDF receipts and the real Supabase project.

## 2026-12-28: Final check of all 14 Sprint 3 issues (feature/sprint3-admin)

**Agent:** Claude Code (Opus 5.6), working with Pravein

- **Task:** check every assigned GitHub issue against the code, run every check again, and prepare the pull
  request text.
- **Produced:** `docs/sprint3-admin-summary.md`, which links each issue to what was done.
- **What we corrected:** the customer's saved order listed "Ayam Cheesy" twice with no difference. It now shows
  the menu codes M2 and MY2.
- **Verification:** 479 automated tests, 48 database checks, 100 checks on the practice site, a clean install and
  a production build all passed. Made-up data only.
- **Not tested yet:** the real Supabase project. Pravein will run migrations 0010 and 0011 when we decide to push.

## 2026-12-28: One-tap checkout and pull request (feature/sprint3-admin)

**Agent:** Claude Code (Opus 5.6), working with Pravein

- **Task:** remove the unnecessary review button, run the final check, push the branch and open the pull request.
  Pravein ran migrations 0010 and 0011 on Supabase.
- **Decision:** the site had several things called "review", so the agent asked. Pravein chose "Review delivery
  details" at checkout.
- **What changed:** customers fill in the form and tap **Place order** once. The total is on the button.
- **What we corrected:** on phones, the missing-batch message was hidden behind the button. It is now above the
  choices.
- **Verification:** 480 automated tests, 48 database checks, 100 practice-site checks and a production build passed.
