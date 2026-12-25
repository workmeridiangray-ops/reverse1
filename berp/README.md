# BERP — multi-company business ERP (SaaS)

Next.js 16 + Supabase (Postgres, Auth, RLS). Trading and service ERP in INR with GST rates:
sales → stock reservation → purchasing → receipt → dispatch → invoice → collection, with a
balanced double-entry ledger underneath. Built from `Modular_Business_ERP_SaaS_Full_Scope`.

## What is built

| Area | Status |
|---|---|
| Public site (home, pricing from the database), sign-up with 14-day trial, sign-in, workspace picker/switcher, help | Built, browser-tested |
| Tenancy: every row carries `tenant_id`; RLS from the caller's *active workspace*; seven roles | Built, tested |
| Plans & entitlements: user/branch/warehouse limits in the DB; downgrade blocked while over limit; trial expiry, 7-day payment grace, suspension | Built, tested |
| Subscription billing: Razorpay checkout + HMAC-verified, idempotent webhook that activates / past-dues / cancels a workspace | Built; **not run against Razorpay** (needs your keys) |
| Masters: customers (credit limit, terms), suppliers, items/services, tax codes, branches, warehouses — retired, never deleted; CSV import (all-or-nothing, 2,000 rows) | Built, tested |
| Sales: draft → confirm (credit check + manager override) → partial dispatch → invoice → cancel; credit notes / customer returns with optional restock | Built, tested |
| Purchasing: shortage → request → approval → PO → partial receipt (idempotent) → three-way-matched bill → supplier payment | Built, tested |
| Inventory: append-only ledger; on-hand/reserved/available; adjustments; warehouse transfers with in-transit stock; backorders auto-reserve | Built, tested |
| Finance: auto-posted balanced journals, trial balance, manual journals + reversal, period close | Built, tested |
| Reports: receivables & payables ageing, stock valuation, sales margin (cost at dispatch), CSV export | Built, tested |
| Projects: budget, time & expense approval (no self-approval), milestone billing through the normal invoice chain, cost summary restricted to managers | Built, tested |
| People: employee records private to owner/manager, leave requests with overlap and self-approval rules, offboarding revokes access | Built, tested |
| Assets & maintenance: register, warranty/service dates, work orders consume spares and post expense, disposal with reason | Built, tested |
| Approval rules: amount thresholds route sales orders / purchase requests to a manager or owner, optionally manager-then-owner (two different people); routing stamped per request; no self-approval; effective-dated; time-boxed delegation (≤ 90 days, no loopholes) | Built, tested |
| Batch / serial tracking with expiry: lots on receipts, adjustments, dispatch (earliest-expiry-first, expired stock refused), returns go back to their original lots; lot history for recalls; expiry report | Built, tested; tracked stock also moves through warehouse transfers and work-order spares |
| Barcodes: item barcodes, Code 128 label sheets for items and lots, scan lookup page (USB/Bluetooth scanners type the code) | Built; encoder verified by an independent decoder |
| Custom fields (text/number/date/choice/yes-no, ≤10 per record type, validated in the database; required-ness never invalidates old records) and versioned, effective-dated document templates with whitelisted placeholders; printable invoice / sales order / delivery note / purchase order with amount in words | Built, tested |
| Accounts: email invitations, role changes, password reset, two-step sign-in (enforced in the database too), device list, notification choices | Built, tested; **not run against real Supabase Auth** |
| Enquiries, versioned quotations → order, order amendments, "2 box" style units, refunds on paid invoices | Built, tested |
| Purchase requests, reorder run, supplier quote comparison, acknowledgement, cancel, supplier returns, several bills per order, supplier performance | Built, tested |
| Bins and putaway, pick → pack → ship, stock counts with manager posting | Built, tested |
| Profit and loss, balance sheet, account ledger, expenses, opening-balance imports, moving-average or fixed cost, revaluation | Built, tested; needs accountant sign-off |
| Project tasks, departments, attendance (form and CSV), roster, joining and exit checklists | Built, tested |
| Notifications in app and by email, file attachments (3 MB each, 200 MB per company), saved views, paging | Built, tested; **email sending not run against Brevo**; files are type-checked, **not virus-scanned** |
| Platform admin with owner / billing / support duties: billing events, coupons, failed jobs, announcements, incidents, demo requests, policy publishing, support view by customer permission | Built, tested |
| Full data export, billing history, workspace closing with a 30-day change of mind | Built, tested |
| Website: features, solutions, contact and demo, status, policy pages | Built, tested |
| Read-only REST API with hashed, revocable, rate-limited keys (`/api/v1/*`) | Built, browser-tested |
| Outbound webhooks: transactional outbox, HMAC-signed, retried with backoff, SSRF-guarded, delivery history and manual retry | Built, tested; **live delivery to a public URL not exercised** (sandbox has no outside network) |
| Platform super-admin; audit trail (append-only) | Built, tested |

## Not built (separate scopes in the source document)

Workspace logo on documents, approval chains beyond manager→owner, a visual template designer, a report builder, SSO,
handheld offline scanning, courier integrations, payroll / attendance devices / recruitment, GST filing and e-invoicing,
bank feeds, native apps, additional languages and currencies, and the manufacturing / restaurant / school / healthcare /
construction packages.

See `docs/LAUNCH.md` (what you must supply) and `docs/OPERATIONS.md` (deploy, backups, incidents). A production `Dockerfile` is included.

## Run locally

```bash
npm install
npx supabase start                  # local Postgres + Auth (needs Docker)
cp .env.example .env.local          # fill from `npx supabase status`
npm run dev
```

## Tests

```bash
npm run typecheck
npm run test:unit   # money/tax rules, CSV validation, billing and webhook signatures, SSRF guards, design-token contrast
npm run test:db     # real PostgreSQL (no Docker): all migrations, then 97 tests
npm run test:e2e    # real PostgreSQL + real PostgREST + the built app + headless Chromium (two journeys side by side, 79 + 38 checks, including an axe-core WCAG 2.1 A/AA scan of 60 pages)
```

`test:e2e` needs a PostgREST binary (`POSTGREST_BIN=/path/to/postgrest`, v12.x). Authentication is the
only simulated piece (`scripts/e2e/stack.mjs` stands in for Supabase Auth); every query, RLS policy,
RPC and form is the real thing. It signs up, runs the whole order-to-cash chain, credit note,
reports, CSV import, projects/people/assets, API key use, tenant isolation and a mobile check.

## Rules that matter

- Money is integer paise. Quantities have ≤ 3 decimals. Rounding is half-up per line (`lib/rules/money.ts` ⇄ `app.line_net/line_tax`).
- Posted data is written only by `SECURITY DEFINER` functions that re-check tenant, role and plan status; clients have no INSERT/UPDATE on ledgers or documents.
- Corrections are reversals, never edits.
