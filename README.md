# Sellex Admin CRM — Setup Guide

## What this project includes

- Staff sign-in through the existing account page. Admin and Analyst roles can access the admin dashboard; customers continue to their existing profile and selling flow.
- Admin CRM pages for overview metrics, applications, customers, status history, notes, private photos, reports, and admin settings.
- Evaluation submission API. Existing evaluation questions and condition answers are retained. At the final step, customers can upload front and back phone images or PDFs (maximum 1 MB per file).
- Private object storage using the Neon `uploads` bucket. Postgres stores object keys, and staff access uses short-lived signed URLs.
- Database migrations for the CRM and sales workflow, including the full 18-status workflow.

## Local environment

1. Copy `.env.example` to `.env`.
2. Fill in the required values privately.
3. Never commit `.env` or share database credentials, passwords, or storage secrets.

Required Neon S3-compatible storage values:

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION`

Use `neon env pull` after linking the intended Neon project and branch to populate the local environment. Keep the bucket private. Do not expose these values in browser code or variables prefixed with `NEXT_PUBLIC_`.

## Database migrations

Run migrations against the exact Neon branch used by the local Sellex backend. From the repository root:

```sh
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/migrations/001_admin_crm.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/migrations/011_sales_stages.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f server/migrations/012_restore_full_order_statuses.sql
```

Migration 012 restores the 18-status workflow and normalizes supported legacy status values. Do not run migrations against production or another branch unintentionally. Confirm the active `DATABASE_URL` before running them.

## Create the first Admin

There is no public Admin registration route. Set these variables in your private local `.env` file:

- `SELLEX_ADMIN_NAME`
- `SELLEX_ADMIN_EMAIL`
- `SELLEX_ADMIN_PASSWORD` (8–72 characters)

Then run:

```sh
npm install
npm run admin:create
```

The bootstrap script creates the first Admin account and refuses to create another Admin if one already exists. Remove the temporary bootstrap variables after the command. Admins can manage staff accounts through the dashboard.

## GitHub and deployment

For the current workflow, make and verify changes locally, then push the approved source changes to the GitHub `main` branch. Do not manually deploy through Vercel. Any automatic deployment configured in an external GitHub or hosting workflow is controlled by that workflow and should be reviewed separately.

## Current scope and safety notes

- Existing condition questions, answers, and their order should be preserved unless a change is explicitly requested.
- This project does not define new condition-deduction percentages. Customer-facing valuation must use the approved valuation rules before displaying an offer.
- Admin Get Upto base prices can be maintained in the dashboard.
- No AI assistant is activated. Future AI actions must use server-side role checks, explicit confirmation for writes, and audit logging.
