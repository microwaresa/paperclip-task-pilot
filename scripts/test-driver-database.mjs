import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Run ONLY against a fresh disposable local database, never the store database.
const url = new URL(
  process.env.DRIVER_TEST_DATABASE_URL ??
    "postgresql://driver_test@127.0.0.1:55438/driver_workflow_test",
);
assert(
  ["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname === "/driver_workflow_test",
  "Disposable local driver_workflow_test database required",
);
const psql = process.env.DRIVER_TEST_PSQL ?? "C:/Program Files/PostgreSQL/18/bin/psql.exe";
function sql(query, fail = false) {
  const result = spawnSync(psql, [url.href, "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"], {
    input: query,
    encoding: "utf8",
    windowsHide: true,
  });
  if (fail) {
    assert.notEqual(result.status, 0, "Expected rejection: " + query);
    return;
  }
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim().split("\n").filter(Boolean).at(-1)?.trim();
}
const admin = "11111111-1111-4111-8111-111111111111";
const driver1 = "22222222-2222-4222-8222-222222222222";
const driver2 = "33333333-3333-4333-8333-333333333333";
const shopper = "44444444-4444-4444-8444-444444444444";
const order = "55555555-5555-4555-8555-555555555555";
const merchant = "66666666-6666-4666-8666-666666666666";
const seller = "77777777-7777-4777-8777-777777777777";
function user(uid, query, fail = false) {
  return sql(
    `BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub='${uid}'; ${query}; COMMIT;`,
    fail,
  );
}
function rpc(uid, name, payload, fail = false) {
  const arg =
    payload === undefined ? "" : `'${JSON.stringify(payload).replaceAll("'", "''")}'::jsonb`;
  return user(uid, `SELECT public.${name}(${arg})`, fail);
}
function json(uid, name, payload) {
  return JSON.parse(rpc(uid, name, payload));
}

sql(`DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role BYPASSRLS; END IF;
  END $$;
  CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
  GRANT USAGE ON SCHEMA auth,public TO anon,authenticated,service_role;
  CREATE SCHEMA storage; CREATE TABLE storage.objects(id uuid,bucket_id text,name text);
  CREATE FUNCTION storage.foldername(text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array($1,'/') $$;
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;`);
for (const file of [
  "0000_create_orders",
  "0001_admin_panel",
  "0003_merchants_marketplace",
  "0006_seller_commission_payouts",
  "0007_payout_hold_days",
]) {
  sql(
    "BEGIN;" +
      readFileSync(new URL(`../drizzle/migrations/${file}.sql`, import.meta.url), "utf8") +
      ";COMMIT;",
  );
}
sql(`CREATE SCHEMA drizzle; CREATE TABLE drizzle.__drizzle_migrations(id serial PRIMARY KEY,hash text NOT NULL,created_at bigint);
  INSERT INTO drizzle.__drizzle_migrations(hash,created_at) VALUES('isolated-test-baseline',1794903775263);`);
for (let attempt = 0; attempt < 2; attempt += 1) {
  const applied = spawnSync(
    process.execPath,
    [fileURLToPath(new URL("./apply-driver-migration.mjs", import.meta.url))],
    {
      encoding: "utf8",
      windowsHide: true,
      env: { ...process.env, LOVABLE_DB_MIGRATION_URL: url.href },
    },
  );
  assert.equal(applied.status, 0, applied.stderr);
}
assert.equal(
  sql("SELECT count(*) FROM drizzle.__drizzle_migrations WHERE created_at=1795294800000"),
  "1",
);

sql(`INSERT INTO auth.users(id) VALUES('${admin}'),('${driver1}'),('${driver2}'),('${shopper}'),('${seller}');
  INSERT INTO public.merchants(id,user_id,store_name,slug,status) VALUES('${merchant}','${seller}','Test Store','test-store','approved');
  INSERT INTO public.orders(id,user_id,full_name,phone,city,address,items,subtotal,shipping,total,status)
    VALUES('${order}','${shopper}','Test Customer','01012345678','Cairo','Test address','[{"id":"product-a"}]',100,20,120,'shipped');
  INSERT INTO public.order_items(order_id,merchant_id,product_id,name,price,qty,status) VALUES('${order}','${merchant}','product-a','Test Product',100,1,'shipped');`);

const profile = {
  full_name: "Test Driver",
  phone: "01012345678",
  city: "Cairo",
  vehicle: "motorcycle",
};
rpc(driver1, "driver_save_profile", { ...profile, status: "approved" }, true);
rpc(driver1, "driver_save_profile", profile);
rpc(driver2, "driver_save_profile", { ...profile, full_name: "Second Driver" });
const d1 = json(driver1, "driver_workspace").profile.id;
const d2 = json(driver2, "driver_workspace").profile.id;
assert.equal(json(driver1, "driver_workspace").profile.status, "pending");
rpc(driver1, "admin_set_driver_status", { id: d1, status: "approved" }, true);
user(driver1, `UPDATE public.drivers SET status='approved' WHERE id='${d1}'`, true);
rpc(driver1, "driver_set_availability", { available: true }, true);
rpc(driver1, "admin_dispatch_workspace", undefined, true);
sql("SET ROLE anon; SELECT public.driver_workspace();", true);
sql("SELECT public.driver_workspace();", true);
rpc(admin, "admin_set_driver_status", { id: d1, status: "approved" });
rpc(admin, "admin_set_driver_status", { id: d2, status: "approved" });
rpc(
  admin,
  "admin_assign_delivery",
  { order_id: order, driver_id: d1, pickup_address: "Test pickup", notes: "" },
  true,
);
rpc(driver1, "driver_set_availability", { available: true });
assert.equal(json(admin, "admin_dispatch_workspace").orders.length, 1);
const task = json(admin, "admin_assign_delivery", {
  order_id: order,
  driver_id: d1,
  pickup_address: "Test pickup",
  notes: "Handle carefully",
}).id;
assert.equal(json(driver2, "driver_workspace").deliveries.length, 0);
assert.equal(user(driver2, "SELECT count(*) FROM public.driver_deliveries"), "0");
assert.equal(user(driver2, `SELECT count(*) FROM public.drivers WHERE id='${d1}'`), "0");
rpc(
  admin,
  "admin_assign_delivery",
  { order_id: order, driver_id: d1, pickup_address: "Test pickup", notes: "" },
  true,
);
user(admin, `UPDATE public.orders SET status='cancelled' WHERE id='${order}'`, true);
user(seller, `UPDATE public.order_items SET status='delivered' WHERE order_id='${order}'`, true);
user(admin, `UPDATE public.orders SET total=1 WHERE id='${order}'`, true);
const transition = (from, to, extras = {}, uid = driver1, fail = false) =>
  rpc(
    uid,
    "driver_transition_delivery",
    {
      id: task,
      expected_status: from,
      status: to,
      cash_collected: 0,
      failure_reason: "",
      ...extras,
    },
    fail,
  );
transition("assigned", "accepted", {}, driver2, true);
transition("assigned", "delivered", { cash_collected: 120 }, driver1, true);
transition("assigned", "accepted");
transition("assigned", "accepted", {}, driver1, true);
rpc(driver1, "driver_share_location", { latitude: 91, longitude: 31, accuracy: 10 }, true);
rpc(driver2, "driver_share_location", { latitude: 30, longitude: 31, accuracy: 10 }, true);
rpc(driver1, "driver_share_location", { latitude: 30, longitude: 31, accuracy: 10 });
rpc(driver1, "driver_share_location", { latitude: 30, longitude: 31, accuracy: 10 }, true);
assert.equal(json(admin, "admin_dispatch_workspace").drivers.find((d) => d.id === d1).latitude, 30);
rpc(driver1, "driver_stop_location");
assert.equal(json(driver1, "driver_workspace").profile.latitude, null);
rpc(driver1, "driver_set_availability", { available: false });
transition("accepted", "picked_up"); // Offline must not strand an assigned task.
transition("picked_up", "out_for_delivery");
transition("out_for_delivery", "failed", {}, driver1, true);
transition("out_for_delivery", "failed", { failure_reason: "Customer unavailable" });
transition("failed", "out_for_delivery");
transition("out_for_delivery", "delivered", { cash_collected: 119 }, driver1, true);
rpc(driver1, "admin_settle_delivery_cash", { id: task }, true);
rpc(admin, "admin_set_driver_status", { id: d1, status: "suspended" });
transition("out_for_delivery", "delivered", { cash_collected: 120 }, driver1, true);
rpc(admin, "admin_set_driver_status", { id: d1, status: "approved" });
transition("out_for_delivery", "delivered", { cash_collected: 120 });
assert.equal(sql(`SELECT status FROM public.orders WHERE id='${order}'`), "delivered");
assert.equal(sql(`SELECT status FROM public.order_items WHERE order_id='${order}'`), "delivered");
assert.equal(
  sql(`SELECT delivered_at IS NOT NULL FROM public.order_items WHERE order_id='${order}'`),
  "t",
);
transition("out_for_delivery", "delivered", { cash_collected: 120 }, driver1, true);
rpc(admin, "admin_settle_delivery_cash", { id: task });
rpc(admin, "admin_settle_delivery_cash", { id: task }, true);
assert.equal(json(driver1, "driver_workspace").deliveries[0].cash_settled, true);
user(admin, `UPDATE public.orders SET status='pending' WHERE id='${order}'`, true);
assert.equal(sql(`SELECT count(*) FROM public.driver_events WHERE event='cash_settlement'`), "1");
assert.equal(
  sql(
    `SELECT count(*) FROM public.driver_events WHERE event='transition' AND details->>'to'='delivered'`,
  ),
  "1",
);

// A separate shipment covers the physical-return path and a fresh dispatch attempt.
const returnedOrder = "88888888-8888-4888-8888-888888888888";
sql(`INSERT INTO public.orders(id,user_id,full_name,phone,city,address,items,subtotal,shipping,total,status)
  SELECT '${returnedOrder}',user_id,full_name,phone,city,address,items,subtotal,shipping,total,'shipped' FROM public.orders WHERE id='${order}';
  INSERT INTO public.order_items(order_id,product_id,name,price,qty,status) VALUES('${returnedOrder}','product-a','Test Product',100,1,'shipped');`);
rpc(driver1, "driver_set_availability", { available: true });
const returnTask = json(admin, "admin_assign_delivery", {
  order_id: returnedOrder,
  driver_id: d1,
  pickup_address: "Return test pickup",
  notes: "",
}).id;
for (const [from, to] of [
  ["assigned", "accepted"],
  ["accepted", "picked_up"],
  ["picked_up", "out_for_delivery"],
  ["out_for_delivery", "failed"],
  ["failed", "returned"],
]) {
  rpc(driver1, "driver_transition_delivery", {
    id: returnTask,
    expected_status: from,
    status: to,
    cash_collected: 0,
    failure_reason: to === "failed" ? "Customer unavailable" : "",
  });
}
assert.equal(sql(`SELECT status FROM public.orders WHERE id='${returnedOrder}'`), "shipped");
assert.equal(
  json(admin, "admin_dispatch_workspace").orders.some((o) => o.id === returnedOrder),
  true,
);
rpc(driver1, "driver_set_availability", { available: false });
rpc(driver2, "driver_set_availability", { available: true });
// Run competing assignments in independent sessions, relying on real row locks/indexes.
const assignmentPayload = JSON.stringify({
  order_id: returnedOrder,
  driver_id: d2,
  pickup_address: "Second attempt pickup",
  notes: "",
});
function concurrentAssignment() {
  return new Promise((resolve, reject) => {
    const child = spawn(psql, [url.href, "-X", "-q", "-v", "ON_ERROR_STOP=1"], {
      windowsHide: true,
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("error", reject);
    child.on("close", resolve);
    child.stdin.end(
      `BEGIN; SET LOCAL ROLE authenticated; SET LOCAL request.jwt.claim.sub='${admin}'; SELECT public.admin_assign_delivery('${assignmentPayload}'::jsonb); SELECT pg_sleep(0.2); COMMIT;`,
    );
  });
}
const races = await Promise.all([concurrentAssignment(), concurrentAssignment()]);
assert.equal(
  races.filter((code) => code === 0).length,
  1,
  "Exactly one concurrent assignment succeeds",
);
assert.equal(
  sql(
    `SELECT count(*) FROM public.driver_deliveries WHERE order_id='${returnedOrder}' AND status NOT IN ('returned','delivered')`,
  ),
  "1",
);
rpc(driver2, "driver_share_location", { latitude: 30, longitude: 31, accuracy: 10 });
rpc(admin, "admin_set_driver_status", { id: d2, status: "suspended" });
assert.equal(json(driver2, "driver_workspace").profile.latitude, null);
rpc(driver2, "driver_share_location", { latitude: 30, longitude: 31, accuracy: 10 }, true);
// Incomplete multi-item orders cannot be assigned, even if the top-level status is shipped.
const incompleteOrder = "99999999-9999-4999-8999-999999999999";
sql(`INSERT INTO public.orders(id,user_id,full_name,phone,city,address,items,subtotal,shipping,total,status)
  SELECT '${incompleteOrder}',user_id,full_name,phone,city,address,'[{"id":"a"},{"id":"b"}]',subtotal,shipping,total,'shipped' FROM public.orders WHERE id='${order}';
  INSERT INTO public.order_items(order_id,product_id,name,price,qty,status) VALUES('${incompleteOrder}','a','Incomplete',100,1,'shipped');`);
rpc(admin, "admin_set_driver_status", { id: d2, status: "approved" });
rpc(driver2, "driver_set_availability", { available: true });
rpc(
  admin,
  "admin_assign_delivery",
  { order_id: incompleteOrder, driver_id: d2, pickup_address: "Test pickup", notes: "" },
  true,
);
console.log(
  "Driver database integration checks passed: real PostgreSQL, RLS, authorization, assignment, GPS, delivery, cash and legacy status guards.",
);
