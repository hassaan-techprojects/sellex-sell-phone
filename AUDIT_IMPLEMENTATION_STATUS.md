# SellEx audit implementation status

Updated: 2026-12-24

## Changes in stacked PR #5
- Added standalone About, FAQ and Contact pages and linked them from the homepage footer.
- Added the public information pages to the sitemap.
- Added draft Privacy Policy and Terms pages with `noindex,nofollow`; these contain business/legal placeholders and are not ready for public legal use.
- Added browser-side phone-image compression to JPEG below 900 KB before upload. PDFs remain subject to the existing 1 MB limit.
- Tightened server upload validation so the declared MIME type must match the file signature.
- Added an Overdue-only filter to the existing Follow-ups module.
- Added privacy-conscious aggregate traffic totals and most-viewed pages to Sell Visitors, using the existing anonymous event stream. Individual lead Views remain unlinked and are not fabricated.
- Added catalogue filters for unpriced/incomplete, missing-image and unpublished models. Image labels say "linked" rather than "verified".
- Removed the environment-variable bypass from customer request submission. The server route remains paused with HTTP 503 until a real server-side valuation engine and tests exist.

## Existing work preserved from Draft PR #4
- Catalogue publication gate and migration 007.
- Sell Visitors / Sell Orders workspace and actual-data CRM.
- Existing Phone Brands pricing, individual price updates and bulk price updates.
- Existing Follow-ups, Purchases, Inventory, Finance & Profit, Partners, Permissions and Activity Logs modules.

## Critical items still blocked
1. SellEx owner must approve the exact fault deduction rules. No percentages or flat deductions have been invented.
2. Implement and test server-side quote calculation, including zero-fault, single-fault, multi-fault and severe-damage cases.
3. Save an immutable quote/base-price/rules-version snapshot on each submitted request.
4. Complete Privacy Policy and Terms using the legal business identity, address, retention schedule, grievance contact, payment and cancellation rules.
5. Test upload compression on physical Android devices and run browser end-to-end tests.
6. Review PR #4 and PR #5, then apply migration 007 to production only after explicit release approval.

## Deployment and production status
- PR #4 remains a draft and is not merged.
- PR #5 is a draft stacked on PR #4.
- No production database migration was applied by this work.
- No successful deployment was performed.
- Vercel reported its free-tier daily deployment limit; GitHub status checks therefore show deployment failures unrelated to the source-code test suite.
- SMS OTP remains intentionally deferred.
