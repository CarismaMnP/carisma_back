# FedEx tracking

Administrators add one FedEx number per package in Orders → Edit → FedEx tracking. Numbers stay strings (including leading zeroes); whitespace/hyphens are normalized. Links are always generated for `https://www.fedex.com/fedextrack/?trknbr=…`. No tracking API key, label purchase or shipment booking is involved.

The authenticated admin endpoint is `/api/admin/order/:id/tracking` (GET/POST); `DELETE /:shipmentId` removes a mistaken number and `POST /:shipmentId/retry` retries a failed email. Paid delivery orders only; integration tests, pickup, unpaid and canceled orders cannot trigger mail. Order status, Stripe, inventory and Checkmate are never modified. Multiple tracking numbers are supported. The customer history exposes only active shipment numbers and links for the authenticated owner.

Adding a number atomically saves a durable email job in `order_shipments`. The API's supervised background worker runs immediately on add and every 15 seconds, using database row locks and SKIP LOCKED. SMTP failures retry up to five attempts, then remain visible for an explicit admin retry. Only SMTP acceptance marks an email sent; this is not an inbox delivery receipt. Recipient is the order email, falling back to the account email only if absent. Emails use the existing Carisma sender and support reply-to, with plain text and HTML versions.

Duplicate saves do not generate a second notification, including concurrent requests. Removing and restoring a previously emailed number does not resend it. Removal cancels a pending job unless SMTP delivery is already in flight; sent messages cannot be recalled. Removed records are retained for audit. SMTP and PostgreSQL cannot share a transaction: a process crash after SMTP acceptance but before database commit can rarely cause a retry of the same email. Its Message-ID is stable for that shipment. No exactly-once delivery claim is made.

Migration: `20261118010000-order-shipment-tracking.js` creates only a new table and indexes. Start/restart the API after migration. UI does not copy raw SMTP errors or provider secrets. Existing login SMTP credential logging has been removed.

Tests: `npm run test:checkout` includes unit and optional isolated database tests (`CARPARTS_TEST_DB=true`, database name must begin `carisma_sync_test_`). No real emails, orders, payments or Checkmate calls in these tests.
