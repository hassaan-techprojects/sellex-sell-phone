# SellEx Admin CRM — setup notes

## What this branch adds
- Staff sign-in through the existing account page. Database roles route Admin and Analyst users to `admin.html`; customers continue to their existing profile/evaluation destination.
- Admin CRM pages for live overview metrics, applications, customers, status history, notes, private photos, reports and Admin settings.
- Evaluation submission API. Existing evaluation questions and condition answers are retained. At the final step customers upload one front and one back phone image/PDF (maximum 1 MB each) before the request is saved.
- Private object storage uses the existing Neon `uploads` bucket. Only object keys are stored in Postgres; staff photo access uses short-lived signed URLs.
- Additive database migration: `server/migrations/001_admin_crm.sql`.

## Environment
Copy `.env.example` to `.env` for local development and fill the values privately. Never commit environment files or share credentials in chat.

Required storage values are the Neon branch-scoped S3 credentials and endpoint:
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION`

Use the Neon CLI `neon env pull` after linking/checking out the intended branch to populate the storage values locally. The bucket is private; do not expose these values in browser code or variables prefixed with `NEXT_PUBLIC_`.

## Database migration
Apply the migration to the intended Neon branch before enabling the dashboard:
```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/migrations/001_admin_crm.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/migrations/011_sales_stages.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/migrations/012_restore_full_order_statuses.sql
```
The migrations are additive and repeatable. Migration 012 restores the full 18-status workflow and normalizes current legacy statuses. Apply it to the exact Neon branch used by the Sellex dashboard before expecting the complete status list to appear. Do not run it against a different branch by mistake.

## First Admin account
There is no public Admin registration route. After the migration is applied and the private database URL is configured, set these environment values locally:
- `SELLEX_ADMIN_NAME`
- `SELLEX_ADMIN_EMAIL`
- `SELLEX_ADMIN_PASSWORD` (12–72 characters)

Then run:
```sh
npm install
npm run admin:create
```
The script creates the first Admin only and refuses to create another one once an Admin exists. Remove the temporary bootstrap variables after the command. Admins can create Analyst accounts inside the dashboard.

## Deploying a preview safely
Deploy this feature branch as a Preview, not Production. The Preview environment must use the isolated development Neon branch's `DATABASE_URL` and branch-specific storage variables. Do not point the Preview at production data. Production migration, Production storage credentials, merge to `main`, and production deployment require a separate approval.

## Current scope notes
- Existing condition questions/answers and their ordering have not been intentionally rewritten.
- This branch does not invent or alter condition deduction percentages. Admin Get Upto base prices can be maintained in the dashboard; the live customer-side price calculation must be connected to an existing approved valuation ruleset before showing a calculated offer.
- No AI assistant is activated. Future AI actions should use server-side role checks, explicit confirmation for writes, and audit logging.
