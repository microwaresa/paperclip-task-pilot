# Driver workflow — database setup and release gate

The UI, server integration and database migration are implemented. **Do not consider this feature operational until migration `0013_driver_workflow` is applied to the live project and authenticated acceptance checks pass.** Existing customer checkout, seller permissions and pricing must remain intact. Missing RPCs show a service-unavailable message, never mock success.

## Apply the implementation

The owner explicitly authorized direct database implementation on 2026-11-22. The SQL is in `drizzle/migrations/0013_driver_workflow.sql`, registered in the migration journal. Apply it through the connected project migration tool, or run `node scripts/apply-driver-migration.mjs` with `LOVABLE_DB_MIGRATION_URL` supplied securely in the process environment. The runner requires the existing Drizzle migration ledger at the expected branding migration; it will not replay baseline migrations into an unknown database. Public Supabase application keys cannot execute schema changes. Never commit the database connection string or send it in chat.

To reproduce isolated database checks, create a fresh local database named `driver_workflow_test`, then run `node scripts/test-driver-database.mjs`. It defaults to `127.0.0.1:55438` with user `driver_test`; `DRIVER_TEST_DATABASE_URL` and `DRIVER_TEST_PSQL` can configure the disposable connection and psql executable. The test refuses remote hosts or any other database name and never resets a database automatically.

## Pages

- `/driver`: authenticated driver application, approval status, availability, active tasks, delivery details/contact/directions, acceptance, pickup, out for delivery, delivery/failure/return confirmation, history, cash ledger, profile, opt-in foreground GPS.
- `/admin` → السائقون والتوصيل: approvals/suspension, assignment, delivery monitoring, latest GPS location with timestamp, cash receipt confirmation.
- Account menu and footer link to `/driver`. Signed-out visitors use existing signup/login and return to `/driver`.
- Driver accounts use normal Supabase Auth. A driver submits a pending application; an admin approves it. No shared/default passwords or automatic privilege from signup metadata.

## Paste into the Lovable project editor

Implement the driver database and RPC contract for the existing code in `src/lib/drivers.ts` and `src/lib/drivers.functions.ts`. Read those schemas first; preserve the exact JSON field names and enum values. Apply migrations and regenerate generated Supabase types through Lovable. Do not alter prices, existing role checks, or weaken existing RLS. The client calls RPCs using the authenticated caller, never a service role.

### Data

1. `drivers`: UUID primary key, unique user_id referencing auth.users; full_name, phone, city, vehicle (`motorcycle|car|bicycle|van`), status (`pending|approved|suspended`, default pending), available (default false), nullable latitude/longitude/location_at, location_accuracy, created_at, updated_at. Constrain coordinates and phone. A pending application can be created once; owners may edit only contact/vehicle fields. Only admin may approve/suspend; suspension sets unavailable and clears GPS. Do not permit driver self-approval via inserts, updates, RPC args or auth metadata.
2. `driver_deliveries`: UUID id; driver_id, order_id; status (`assigned|accepted|picked_up|out_for_delivery|delivered|failed|returned`); pickup_address; notes (dispatcher instructions); cash_collected default 0, cash_settled default false, failure_reason nullable, created_at/updated_at. Keep historical attempts; unique partial index permits at most one active assignment per order (everything except delivered/returned is active). Order totals and recipient information are read from orders, never submitted by driver/admin assignment forms. Preserve financial snapshots/audit for delivered attempts. Returned tasks may be assigned afresh only after admin confirms readiness. Do not allow reassigning an in-transit shipment silently.
3. Append-only delivery event audit for actor, delivery, prior/new status, timestamp, failure reason, cash and settlement. Audit assignment, approval/suspension, delivery transitions and admin cash settlement. Server timestamps everywhere.
4. Latest-location storage only; do not retain GPS history. Clear location when stopped, suspended or no longer available. Treat fixes older than 60 seconds as stale; latest fix is never proof of successful delivery. Store accuracy. No public/customer GPS endpoint in this release.

### Authorization and database invariants

- Authenticated driver RPCs derive owner from `auth.uid()`; no caller-provided owner/user ID. Admin RPCs independently verify `has_role(auth.uid(), 'admin')`. Revoke execution from public/anon. Any SECURITY DEFINER function must use a fixed safe search_path, explicit authorization and restricted table privileges.
- RLS: drivers see their own profile and assignments only. Admins see all driver/dispatch records. No anonymous, other driver or seller access to driver location, cash or delivery records. Driver contact fields on orders must not become globally readable. Existing shopper order access stays limited to their own orders. Deny direct writes to protected status, cash, location, assignment and audit fields; expose controlled RPCs.
- Lock affected order/driver/delivery rows transactionally; check current status against expected_status, ownership, approval, and current order status. Reject stale/concurrent actions without partial changes. Assignment requires approved and available driver, non-cancelled/non-delivered order, all order_items ready (`shipped`), no missing lines, and no prior successful delivery/active task. All items of a multi-seller order must be ready; dispatcher supplies the consolidated pickup address. Partial/multi-pickup delivery is outside this release.
- Allowed transitions: assigned→accepted→picked_up→out_for_delivery→delivered OR failed; failed→out_for_delivery OR returned. No other transitions. Failures require a trimmed reason >=3 and <=500 characters; retain audit history across retries. Returns require physical-return confirmation in the UI. All transitions require the assigned approved driver; availability is only an assignment/GPS gate, so going offline must not strand an active task.
- Delivered requires full cash_collected exactly equal to authoritative orders.total (COD only), not a client override. No partial collection, negative cash, cash before delivery, or driver settlement. Delivered atomically stamps delivery/order_items delivered_at and statuses and updates orders consistently with existing triggers/earnings. Ensure sellers/admins cannot mark assigned orders delivered independently, race delivery updates, or cancel an active shipment without a coordinated return; update existing status triggers/RPCs as necessary. Returned/failed must not mark orders delivered, accrue earnings, or restock twice. Settled delivered cash remains immutable.
- Cash settlement only admin, delivered and not previously settled; lock and audit once so duplicates cannot double-count. Never permit deletion of settled receipts.
- GPS accepts only approved, available owner with active assignment; throttle server-side (at most one accepted update per 10 seconds). Validate finite coordinates/accuracy; generate location_at server-side. Stop clears coordinates/time. Driver workspace should include only the caller's data; admin-only dispatch response includes locations. Bound/validate all text and payloads according to the Zod schemas.

### RPC signatures and JSON returns

All mutations take one `payload jsonb` argument except `driver_stop_location()` (no args). Return any JSON success object; throw on failure. Read RPCs have no arguments. `drivers.ts` validates read results at runtime; numeric database values must serialize as JSON numbers, not strings. Nullable fields must be present as null, not omitted.

- `driver_workspace()` → `{profile: Driver|null, deliveries: Delivery[]}`. Pending applicants get profile and empty deliveries. Suspended drivers may see assigned/history data but cannot mutate delivery state. Do not silently truncate financial/history totals: return complete records for this release; add real pagination and aggregate APIs together if needed.
- `driver_save_profile(payload)` → `{ok:true}`. Payload `{full_name,phone,city,vehicle}`. Insert pending if absent; otherwise update editable fields, preserving status/availability/cash.
- `driver_set_availability(payload)` → `{ok:true}`. `{available:boolean}`; approved only; false clears GPS.
- `driver_transition_delivery(payload)` → `{ok:true}`. `{id,expected_status,status,failure_reason,cash_collected}`; enforce the transaction rules above.
- `driver_share_location(payload)` → `{ok:true}`. `{latitude,longitude,accuracy}`.
- `driver_stop_location()` → `{ok:true}`. Clear caller's latest location even when suspended/offline. Idempotent.
- `admin_dispatch_workspace()` → `{drivers:Driver[],deliveries:Delivery[],orders:EligibleOrder[]}`. Orders list contains ONLY eligible unassigned COD orders with all lines shipped. Return complete delivery/cash data (no silent limit) and order by newest first.
- `admin_set_driver_status(payload)` → `{ok:true}`. `{id,status}`; admin only. Suspension stops new assignments and GPS. Flag any active tasks for admin intervention; resume approval before driver can finish them.
- `admin_assign_delivery(payload)` → `{ok:true}`. `{order_id,driver_id,pickup_address,notes}`; validate/lock/read recipient and total from existing order. Never trust browser pricing.
- `admin_settle_delivery_cash(payload)` → `{ok:true}`. `{id}` refers to delivery; admin receipt confirmation once only.

`Driver` JSON: `{id,full_name,phone,city,vehicle,status,available,latitude,longitude,location_at}` (last three nullable). Do not expose auth tokens or passwords.

`Delivery` JSON: `{id,driver_id,order_id,status,full_name,phone,city,address,pickup_address,notes,total,cash_collected,cash_settled,failure_reason,created_at,updated_at}`. notes/failure_reason nullable; cash/total numbers; timestamps ISO strings. Include only necessary recipient information. Snapshot delivery contact details where necessary for reliable audit while following account deletion/privacy requirements.

`EligibleOrder`: `{id,full_name,city,total}`.

### Required integration acceptance checks in Lovable

1. Create two ordinary users. Submit two driver applications. Neither can approve self, edit protected columns, read another's deliveries/GPS/cash, or invoke admin RPCs (test direct RPC/table access, not only UI).
2. Admin approves one. Driver toggles available. Admin assigns an eligible COD order. Pending/suspended/offline drivers, incomplete multi-seller orders, cancelled/delivered orders and duplicate concurrent assignments are rejected.
3. Assigned driver accepts, picks up and goes out for delivery. Another driver and stale expected_status requests fail. Cancel/deliver attempts through existing seller/admin paths cannot bypass active delivery locks.
4. Deliver with exact total → one cash receipt, order and all item statuses updated atomically, seller earnings updated once. Wrong totals, skipped states, repeat delivery and partial collection fail.
5. Failed requires reason → retry or returned. Returned can be dispatched again after readiness review; stock and seller earnings stay correct.
6. Admin receives cash once; driver cannot settle it; duplicate concurrent settlement cannot double-count. Driver/admin ledgers agree with all historical receipts.
7. Opt-in GPS works on HTTPS after permission. Reject out-of-range, unauthenticated, other-driver, unapproved, inactive and throttled fixes. Admin sees recent fix/time; older than 60s is marked stale. Stop/offline/suspend clears location. Denied permissions, disconnect and route exit stop local watching; a last retained point must expire, never appear live indefinitely.
8. Confirm mobile RTL UI at 360/390px: login/driver links, forms, task confirmation, all tabs and admin assignment stay usable. Confirm signup/login redirect back to `/driver`, signout clears cached driver data, and Android email auth remains intact.
9. Existing checkout, seller order progression for unassigned orders, admin controls and price-authoritative order placement pass regression checks. Publish only after these checks.

## GPS behavior

The web page uses browser Geolocation with explicit Start/Stop, at most one upload every 15 seconds, and clears its watcher on route exit. Dispatch polls every 15 seconds; locations are marked stale after 60 seconds. Browsers may suspend execution when backgrounded. Native background tracking, route optimization, customer live maps, driver pay calculation and multi-stop/partial fulfillment are outside this implementation. No APK rebuild is needed for foreground web features; true Android background tracking would require separate permissions/native work.

## Local verification (2026-11-22)

Production build and TypeScript check passed. All 45 tests across 13 files passed, including driver transition/cash validation, RPC authorization/error boundaries and GPS opt-in/throttling/permission denial/cleanup. ESLint passed for all new TypeScript files. The route tree was regenerated by the build. Real PostgreSQL 18 integration checks also passed for authenticated RPCs, self-approval denial, direct-write denial, cross-driver RLS isolation, invalid/offline/duplicate assignments, concurrent assignment locking, incomplete-order rejection, state transitions, failure/retry/physical return and reassignment, GPS validation/throttling/stop/suspension, exact COD, delivery stamping/order synchronization, suspended-driver restrictions, immutable delivered orders, duplicate settlement denial and audit counts. These tests used only a disposable local database. Live deployment, real-device GPS and mobile visual checks remain unverified until an administrative connection to the live project is available.
