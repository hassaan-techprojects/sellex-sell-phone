# SellEx repair preview — not final production release

This package is a first-pass repair of the supplied SellEx source. It is not the completed full website/dashboard rebuild.

## Changes included
- Admin staff creation endpoint now accepts `ADMIN` or `ANALYST` roles.
- Staff password validation changed from 12 characters to 8–72 characters (bcrypt-compatible maximum).
- Admin settings form now includes a role selector and password show/hide control.
- First-admin setup script uses the same 8–72 character rule.
- Added `/api/admin/my-permissions` for the signed-in staff member's granted permissions.
- Permission saves now replace the full permission set consistently and validate the target is an Analyst.
- Fixed async form reset handlers by retaining the form reference before awaiting API requests.
- Added a navy/blue visual foundation stylesheet and mirrored the changed admin assets under `public/`.

## Still required before calling SellEx complete
- Apply and verify the database migrations against the user's PostgreSQL environment.
- Enforce every module permission on all corresponding API routes, not just navigation visibility.
- Finish analyst navigation filtering and test each role end-to-end.
- Complete independent/manual phone purchasing and inventory-to-sale lifecycle.
- Verify finance/profit calculations and report filters/exports.
- Repair partner/follow-up workflows end-to-end.
- Complete website redesign, mobile layout, WhatsApp support configuration and footer controls.
- Run integration tests against a configured PostgreSQL database and verify deployment behaviour.

No `.env` file or secret values are included. No live database or deployment changes were made.
