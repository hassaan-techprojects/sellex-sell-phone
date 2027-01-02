# SellEx — Project Improvement Plan

Tracking document for the redesign and production-readiness work, following the
Zelrus Technologies Universal Development Standard (V1.0).

Last updated: 2026-12-27 · Branch: `nextjs-migration`

Status key: **Done ✔** (completed and verified) · **Built ◐** (implemented, not verified)
· **Partial** · **To do** · **Owner** (requires owner action) · **Blocked** · **N/A**

---

## 1. Project discovery (Phase 01)

| Item | Finding |
|---|---|
| Project type | E-commerce **re-commerce** (buy-back) platform: customers sell used phones; staff run a CRM/operations dashboard. Similar business model to Cashify. |
| Users and roles | **Customer** (sells a phone, tracks requests) · **Analyst** (staff, per-feature permissions) · **Admin** (full access, manages staff and catalogue). |
| Core journey | Brand → model → storage → "Get Upto" price → pickup area (Bengaluru PIN) → condition evaluation (27 answers) → sign in / register → final quote → front and back photos → sell request. |
| Old stack | Plain HTML/CSS/JS front end, Express 5 back end, Neon Postgres, Neon S3 bucket for photos, Vercel. |
| New stack | Next.js 16 (App Router, TypeScript, Tailwind 4) in `web/`, same Neon database and bucket. |
| Pricing rule | Fixed deduction percentages taken from the "Get Upto" price, calculated on the server (`web/src/lib/price.ts`, identical to `server/price.js`). |
| Hosting goal | Free tier. Neon free works. Vercel Hobby is non-commercial only, so Netlify or Cloudflare are the free commercial options. |

### Issues found in the old app

| # | Severity | Issue | Plan |
|---|---|---|---|
| 1 | High | `express.static` serves the whole repository (source, migrations, a local `.env`). | Fixed by design in Next.js (only `web/public/` is served). Patch the old app while it stays live. |
| 2 | High | Every minute, unpriced variants get a **random** "Get Upto" price (₹21,800–₹33,600). Customers can be quoted invented prices. | Removed from the old server (server/routes/board.js) on 2026-12-28. On 2026-12-29 the 1,580 generated prices were switched off (is_active=false, nothing deleted; undo list in hidden-generated-prices-2026-12-29.json). Staff must enter real prices. | Completed and Verified |
| 3 | Medium | No brute-force protection on login or registration. | Add rate limiting in the new app before switchover. |
| 4 | Medium | Front-end files duplicated at root and in `public/`, and already out of sync. | Retired by the rebuild. |
| 5 | Medium | Migration numbers 004, 005 and 007 used twice. | Document order; renumber in the new migration setup. |
| 6 | Low | `npm test` is syntax-only. | Add unit and end-to-end tests. |
| 7 | Low | README files out of date. | Rewrite at handover. |
| 8 | Info | No contact details, address, reviews or statistics on the current site. | Do not invent. Owner to supply. |

---

## 2. Phase plan and status

Order follows dependencies: foundations first, visual polish after the core journey works.

| Phase | Scope for SellEx | Status |
|---|---|---|
| 01 Discovery and audit | This document. | Done ✔ |
| 02 Information architecture | Routes: `/`, `/sell`, `/sell/[brand]`, `/sell/[brand]/[model]`, `/sell/[brand]/[model]/[storage]`, `/sell/evaluate`, `/login`, `/account` (customer details, sell requests with status, city, change password, sign out; signed-out visitors go to login). Signed-in view not verified: needs a real customer account. | Built ◐ |
| 03 Premium UI | Hero reveal, scroll reveal, count-up and activity pings only with real data (none available yet: **not used**). No fake reviews or stats. | Partial |
| 04 Design system | Tokens in `web/src/app/globals.css`; components in `web/src/components/ui/`. Brand colours and fonts kept from the current site (wine `#7A1C37`, Manrope + DM Sans). | Built ◐ |
| 05 Responsive | Mobile-first layouts, sticky mobile CTA on price page. | Built ◐ |
| 06 Accessibility | Semantic HTML, labels, focus rings, reduced motion, `aria-pressed` option cards. Manual screen-reader test still needed. | Partial |
| 07 UI states | Loading skeletons, empty, error with retry, not signed in, price not set, no search results, success. Checked in the browser without a database. | Partial |
| 08 Conversion | One primary action per screen, progress saved in the browser during evaluation. | Built ◐ |
| 09 Business logic | Same questions, same report format, same server-side pricing. | Built ◐ |
| 10 SEO | Per-page metadata, sitemap, robots, JSON-LD (Organization + FAQ from existing copy). Evaluate and login pages `noindex`. | Built ◐ |
| 11 Performance | `next/image`, static brand pages, fonts via `next/font`. Lighthouse not yet run. | Partial |
| 12 Essential pages | Home, sell flow, login, 404 built. About, Contact, Privacy, Terms need owner-supplied content. | Partial / Owner |
| 13 Auth | Ported (bcrypt, encrypted session cookie). Rate limiting, password reset to do. | Partial |
| 14 API security | Parameterised SQL, server-side price checks, security headers. Rate limiting and CSRF origin check to do. | Partial |
| 15 File security | Upload route ported: 1 MB limit, real file-type check, private bucket, browser-side photo resizing. Not tested against real storage. | Built ◐ |
| 16 Database | Reuse existing schema. Backups and restore test: owner (Neon console). | Owner |
| 17 Backend reliability | Consistent `{ success, message }` responses, health endpoint. | Partial |
| 19 Payments | No online payments in the product (cash/transfer at pickup handled offline). | N/A |
| 20 Privacy/legal | Privacy policy, terms and grievance contact needed (Indian DPDP Act applies). | Owner |
| 21 Analytics/monitoring | Choose a free analytics tool and uptime monitor. | Owner |
| 22 Code quality | TypeScript strict, ESLint. | Built ◐ |
| 23 Testing | Build, type check, endpoint smoke tests run. Unit/E2E to add. | Partial |
| 24 Hosting/DevOps | Free host choice, CI update for `web/`. | To do |
| 25 Admin dashboard | Same screens and staff functions as the old admin, rebuilt on 2026-12-29 as React pages under /admin (web/src/app/admin, web/src/components/admin); old admin.html, admin*.js and admin*.css deleted, /admin.html redirects to /admin. Staff API unchanged (web/src/legacy/routes via web/src/pages/api/legacy). One login page sends staff to /admin. Type check, lint and signed-out checks pass (all 17 pages load; signed-out visitors go to /login); staff screens not yet tested signed in. Admin users page: Add / Edit form (photo, name, email, phone, temporary password) and an Actions menu (Edit, Disable/Enable, Remove; Remove hides the account and blocks sign-in, history kept), using migration server/migrations/010_admin_user_profile.sql (applied 2026-12-29, additive). Top bar: notifications from due follow-ups and New requests, light/dark theme, profile menu. Sidebar regrouped (Sales, Stock & money, Catalogue & Prices, Reports, collapsible Settings); Sell Flow and City Management removed (old addresses redirect), Users renamed Customers, Orders gained an Area filter. | Implemented but Not Verified |
| 25b Sales section | Orders has List/Board views (old Pipeline page redirects there). 15 statuses became 7 stages (New, Contacting, Interested, Pickup booked, Inspected, Purchased, Closed) with a stage reason; migration `server/migrations/011_sales_stages.sql` applied 2026-12-31, backup in `sales-stages-backup-2026-12-31.json`. Pickup date/time, owner (assign), "Waiting N days" flag, Call and WhatsApp buttons, Calls & tasks inside each order, Leads page with Convert to order, Calls & tasks page, Today's pickups on Dashboard, customer account shows new stages and pickup time. Order statuses page: the 7 stages are protected; adding new statuses there no longer adds board columns. | Implemented but Not Verified (signed-in screens not seen) |
| Dark theme | One light/dark switch for the whole site and admin (header and admin top bar), saved in the browser and applied before the page shows (web/src/lib/theme.ts, theme-script.ts, globals.css). Checked in dark: home, brand, price, login, 404. | Completed and Verified |
| 26–27 Docs and report | At the end. | To do |

---

## 3. Owner actions needed

1. Enter real prices for the phones now showing "price not set" (only iPhone 12 64GB has a real price).
2. Provide real contact details (phone, email, address), and approve About, Privacy Policy and Terms text.
3. Provide a Neon **development** branch `DATABASE_URL` for testing the new app with real data.
4. Choose a free host that allows commercial use (Netlify or Cloudflare).
5. Confirm whether photo storage stays on Neon or moves to Cloudflare R2.

---

## 4. Change log

- **2026-12-27** — Next.js app created in `web/`; auth, catalogue, price and quote APIs ported and smoke-tested.
- **2026-12-27** — Design system and customer sell journey pages added (this phase).

### Phase 2 notes (2026-12-27)

- **Built:** design tokens and UI components; header, footer, home page; sell flow pages (brands, models with search and series filter, storage, price with Bengaluru pickup picker, 4-stage condition check, inline sign-in, offer, photo upload, success); login, 404, sitemap, robots, security headers.
- **Verified:** type check, lint and production build pass. Home, brand, evaluation, sign-up validation and mobile menu checked in the browser at desktop and 375 px mobile width. Question logic, fault-skips-warranty rule and saved progress after reload confirmed.
- **Not verified (needs a database):** model lists, prices, real sign-in, offers and sell-request submission.
- **Changed from the old site:** the account is now asked for after the questions (just before the offer) instead of after the first question. Prices and question wording are unchanged.
- **Owner:** brand logo images have a lot of empty space; tighter logo files would look better.


## Client-ready dashboard expansion (2027-01-02)

The existing Next.js admin dashboard remains the foundation. This work is additive:
preserve current routes, data, permissions, workflows, and the existing Neon schema
unless an additive migration is required and reviewed.

### Scope

- Executive overview: real-data KPI cards, clickable status pipeline, recent
  applications, today's pickups, and operational follow-up indicators.
- Orders: preserve all historical statuses and make each status filter, application
  detail, assignment, note, timeline, and follow-up action work end-to-end.
- Sell Visitors: clearly distinguish recorded leads / incomplete sell journeys from
  anonymous site traffic; anonymous tracking requires an explicit privacy-safe design.
- Follow-ups: pending, overdue, due today, upcoming, completed, and cancelled views.
- Catalogue: reduce unnecessary requests and image work; retain exact per-storage
  prices and publishing controls.
- Finance, purchases, inventory, partners, customers, reports, permissions, and
  activity logs: retain existing modules and verify every read/write path.
- Global search, notifications, city and admin performance insights, responsive
  polish, and accessible loading / empty / error states.

### Implementation log

- 2027-01-02 — Dashboard KPI overview expanded with total sell orders, new orders,
  and overdue follow-ups. Each KPI links to its corresponding working module.
- 2027-01-02 — Follow-ups page now reads the overdue filter from the dashboard deep
  link and opens the overdue queue automatically.
- Verification pending: production build, authenticated end-to-end tests, permission
  checks, and Vercel deployment. These changes must not be described as live until
  a successful deployment is confirmed.

### Completion gate

A module is complete only after its real database-backed actions are tested with
authorized staff accounts, denied for unauthorized roles, and verified on desktop
and mobile. Do not use placeholder analytics or claim anonymous visitor tracking
unless the required event collection is implemented and disclosed.
