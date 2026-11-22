import { z } from "zod";

export const driverStatus = z.enum(["pending", "approved", "suspended"]);
export const deliveryStatus = z.enum([
  "assigned",
  "accepted",
  "picked_up",
  "out_for_delivery",
  "delivered",
  "failed",
  "returned",
]);
export type DeliveryStatus = z.infer<typeof deliveryStatus>;
export const deliveryLabels: Record<DeliveryStatus, string> = {
  assigned: "مهمة جديدة",
  accepted: "تم قبول المهمة",
  picked_up: "تم استلام الشحنة",
  out_for_delivery: "في الطريق للعميل",
  delivered: "تم التسليم",
  failed: "تعذر التسليم",
  returned: "تم إرجاع الشحنة",
};
export const driverLabels = { pending: "بانتظار الموافقة", approved: "معتمد", suspended: "موقوف" };
export const profileInput = z.object({
  full_name: z.string().trim().min(2).max(100),
  phone: z
    .string()
    .trim()
    .regex(/^01[0125][0-9]{8}$/, "أدخل رقم موبايل مصري صحيحًا"),
  city: z.string().trim().min(2).max(60),
  vehicle: z.enum(["motorcycle", "car", "bicycle", "van"]),
});
export const driverSchema = profileInput.extend({
  id: z.string().uuid(),
  status: driverStatus,
  available: z.boolean(),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  location_at: z.string().nullable(),
});
export type Driver = z.infer<typeof driverSchema>;
export const deliverySchema = z.object({
  id: z.string().uuid(),
  driver_id: z.string().uuid(),
  order_id: z.string().uuid(),
  status: deliveryStatus,
  full_name: z.string(),
  phone: z.string(),
  city: z.string(),
  address: z.string(),
  pickup_address: z.string(),
  notes: z.string().nullable(),
  total: z.number().nonnegative(),
  cash_collected: z.number().nonnegative(),
  cash_settled: z.boolean(),
  failure_reason: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type Delivery = z.infer<typeof deliverySchema>;
export const driverWorkspaceSchema = z.object({
  profile: driverSchema.nullable(),
  deliveries: z.array(deliverySchema),
});
export const dispatchSchema = z.object({
  drivers: z.array(driverSchema),
  deliveries: z.array(deliverySchema),
  orders: z.array(
    z.object({
      id: z.string().uuid(),
      full_name: z.string(),
      city: z.string(),
      total: z.number().nonnegative(),
    }),
  ),
});
export function deliveryActions(status: DeliveryStatus): DeliveryStatus[] {
  const actions: Record<DeliveryStatus, DeliveryStatus[]> = {
    assigned: ["accepted"],
    accepted: ["picked_up"],
    picked_up: ["out_for_delivery"],
    out_for_delivery: ["delivered", "failed"],
    failed: ["out_for_delivery", "returned"],
    delivered: [],
    returned: [],
  };
  return actions[status];
}
export const isActiveDelivery = (d: Pick<Delivery, "status">) =>
  d.status !== "delivered" && d.status !== "returned";
export function cashSummary(deliveries: Delivery[]) {
  const collected = deliveries.filter((d) => d.status === "delivered");
  return {
    collected: collected.reduce((sum, d) => sum + d.cash_collected, 0),
    outstanding: collected
      .filter((d) => !d.cash_settled)
      .reduce((sum, d) => sum + d.cash_collected, 0),
  };
}
export const transitionInput = z
  .object({
    id: z.string().uuid(),
    expected_status: deliveryStatus,
    status: deliveryStatus,
    failure_reason: z.string().trim().max(500).default(""),
    cash_collected: z.number().nonnegative().max(10_000_000).default(0),
  })
  .superRefine((value, ctx) => {
    if (!deliveryActions(value.expected_status).includes(value.status))
      ctx.addIssue({ code: "custom", message: "انتقال حالة غير مسموح" });
    if (value.status === "failed" && value.failure_reason.length < 3)
      ctx.addIssue({ code: "custom", message: "اكتب سبب تعذر التسليم" });
    if (value.status !== "delivered" && value.cash_collected !== 0)
      ctx.addIssue({ code: "custom", message: "تسجيل النقد عند التسليم فقط" });
  });
export const gpsInput = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().min(0).max(100_000),
});
