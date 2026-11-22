import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  dispatchSchema,
  driverStatus,
  driverWorkspaceSchema,
  gpsInput,
  profileInput,
  transitionInput,
} from "./drivers";

// JSON RPC boundary for the Lovable-managed schema. Keep generated Supabase types untouched.
async function call(client: unknown, name: string, payload?: unknown): Promise<unknown> {
  const { data, error } = await (client as SupabaseClient).rpc(
    name,
    payload === undefined ? {} : { payload },
  );
  if (error) {
    if (["PGRST202", "42P01", "42883"].includes(error.code))
      throw new Error("خدمة السائقين لم تُفعّل بعد. يرجى التواصل مع الإدارة.");
    throw new Error("تعذر تنفيذ العملية. تحقق من صلاحياتك وحدّث الصفحة ثم حاول مجددًا.");
  }
  return data;
}

function readWorkspace<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error("تعذر تحميل بيانات التوصيل. يرجى التواصل مع الإدارة.");
  return result.data;
}

export const getDriverWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    readWorkspace(driverWorkspaceSchema, await call(context.supabase, "driver_workspace")),
  );

export const saveDriverProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: z.input<typeof profileInput>) => profileInput.parse(i))
  .handler(async ({ context, data }) => {
    await call(context.supabase, "driver_save_profile", data);
    return { ok: true };
  });

export const setDriverAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { available: boolean }) => z.object({ available: z.boolean() }).parse(i))
  .handler(async ({ context, data }) => {
    await call(context.supabase, "driver_set_availability", data);
    return { ok: true };
  });

export const updateDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: z.input<typeof transitionInput>) => transitionInput.parse(i))
  .handler(async ({ context, data }) => {
    await call(context.supabase, "driver_transition_delivery", data);
    return { ok: true };
  });

export const shareDriverLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: z.input<typeof gpsInput>) => gpsInput.parse(i))
  .handler(async ({ context, data }) => {
    await call(context.supabase, "driver_share_location", data);
    return { ok: true };
  });

export const stopDriverLocation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await call(context.supabase, "driver_stop_location");
    return { ok: true };
  });

async function assertAdmin(client: unknown, userId: string) {
  const { data, error } = await (client as SupabaseClient).rpc("has_role", {
    _user_id: userId,
    _role: "admin",
  });
  if (error || !data) throw new Error("هذه الصفحة للمسؤولين فقط");
}

export const getDispatchWorkspace = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.supabase, context.userId);
    return readWorkspace(dispatchSchema, await call(context.supabase, "admin_dispatch_workspace"));
  });

export const setDriverStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string; status: string }) =>
    z.object({ id: z.string().uuid(), status: driverStatus }).parse(i),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    await call(context.supabase, "admin_set_driver_status", data);
    return { ok: true };
  });

export const assignDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (i: { order_id: string; driver_id: string; pickup_address: string; notes: string }) =>
      z
        .object({
          order_id: z.string().uuid(),
          driver_id: z.string().uuid(),
          pickup_address: z.string().trim().min(5).max(500),
          notes: z.string().trim().max(500),
        })
        .parse(i),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    await call(context.supabase, "admin_assign_delivery", data);
    return { ok: true };
  });

export const settleDeliveryCash = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: { id: string }) => z.object({ id: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    await assertAdmin(context.supabase, context.userId);
    await call(context.supabase, "admin_settle_delivery_cash", data);
    return { ok: true };
  });
