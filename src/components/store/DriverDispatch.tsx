import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { fmt } from "@/lib/catalog";
import {
  cashSummary,
  deliveryLabels,
  driverLabels,
  isActiveDelivery,
  type Driver,
} from "@/lib/drivers";
import {
  assignDelivery,
  getDispatchWorkspace,
  setDriverStatus,
  settleDeliveryCash,
} from "@/lib/drivers.functions";

const field = "mt-1 w-full rounded-md border bg-background px-3 py-2";
export function DriverDispatch() {
  const load = useServerFn(getDispatchWorkspace);
  const assign = useServerFn(assignDelivery);
  const status = useServerFn(setDriverStatus);
  const settle = useServerFn(settleDeliveryCash);
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["admin-dispatch"],
    queryFn: () => load(),
    refetchInterval: 15_000,
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("active");
  const [search, setSearch] = useState("");
  async function mutate(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["admin-dispatch"] }),
        qc.invalidateQueries({ queryKey: ["admin-orders"] }),
      ]);
      toast.success("تم الحفظ");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (query.isPending) return <p role="status">جارٍ تحميل السائقين…</p>;
  if (query.isError)
    return (
      <div role="alert" className="space-y-3 rounded-lg border p-4">
        <p>{query.error.message}</p>
        <Button variant="outline" onClick={() => query.refetch()}>
          إعادة المحاولة
        </Button>
      </div>
    );
  const { drivers, deliveries, orders } = query.data;
  const eligible = drivers.filter((d) => d.status === "approved" && d.available);
  const cash = cashSummary(deliveries);
  const shown = deliveries.filter(
    (d) =>
      (filter === "all" ||
        (filter === "active" && isActiveDelivery(d)) ||
        (filter === "cash" && d.status === "delivered" && !d.cash_settled)) &&
      `${d.order_id} ${d.full_name} ${d.city}`
        .toLocaleLowerCase()
        .includes(search.trim().toLocaleLowerCase()),
  );
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    void mutate(async () => {
      await assign({
        data: {
          order_id: String(data.get("order_id")),
          driver_id: String(data.get("driver_id")),
          pickup_address: String(data.get("pickup_address")),
          notes: String(data.get("notes")),
        },
      });
      form.reset();
    });
  }
  return (
    <section className="space-y-6">
      <h2 className="text-xl font-black">السائقون والتوصيل</h2>
      <dl className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-muted p-3">
          <dt>مهام نشطة</dt>
          <dd className="text-2xl font-bold">{fmt(deliveries.filter(isActiveDelivery).length)}</dd>
        </div>
        <div className="rounded-lg bg-muted p-3">
          <dt>عهدة نقدية لدى السائقين</dt>
          <dd className="text-2xl font-bold">{fmt(cash.outstanding)} ج.م</dd>
        </div>
      </dl>
      <section className="space-y-3">
        <h3 className="font-bold">طلبات الانضمام وحسابات السائقين</h3>
        <p className="text-sm text-muted-foreground">
          يسجل السائق حسابه من «مساحة السائق» ثم تعتمد الإدارة طلبه. لا تشارك كلمات المرور.
        </p>
        {drivers.length === 0 && <p>لا توجد حسابات سائقين بعد.</p>}
        {drivers.map((d) => (
          <article key={d.id} className="space-y-2 rounded-lg border p-3">
            <div className="flex flex-wrap justify-between gap-2">
              <div>
                <strong>{d.full_name}</strong>
                <p className="text-sm">
                  {d.city} ·{" "}
                  <a className="underline" href={`tel:${d.phone}`}>
                    {d.phone}
                  </a>
                </p>
              </div>
              <span>
                {driverLabels[d.status]} · {d.available ? "متاح" : "غير متاح"}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {d.status !== "approved" && (
                <Button
                  disabled={busy}
                  onClick={() => mutate(() => status({ data: { id: d.id, status: "approved" } }))}
                >
                  اعتماد السائق
                </Button>
              )}
              {d.status === "approved" && (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "إيقاف حساب السائق؟ لن يتمكن من تحديث المهام حتى إعادة اعتماده.",
                      )
                    )
                      void mutate(() => status({ data: { id: d.id, status: "suspended" } }));
                  }}
                >
                  إيقاف الحساب
                </Button>
              )}
            </div>
            <DriverLocation driver={d} />
          </article>
        ))}
      </section>
      <form onSubmit={submit} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-2">
        <h3 className="font-bold sm:col-span-2">إسناد شحنة</h3>
        <label>
          الطلب
          <select required name="order_id" defaultValue="" className={field}>
            <option value="" disabled>
              اختر طلبًا جاهزًا للتوصيل
            </option>
            {orders.map((o) => (
              <option key={o.id} value={o.id}>
                #{o.id.slice(0, 8)} · {o.full_name} · {o.city} · {fmt(o.total)} ج.م
              </option>
            ))}
          </select>
        </label>
        <label>
          السائق
          <select required name="driver_id" defaultValue="" className={field}>
            <option value="" disabled>
              اختر سائقًا معتمدًا ومتاحًا
            </option>
            {eligible.map((d) => (
              <option key={d.id} value={d.id}>
                {d.full_name} · {d.city}
              </option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          عنوان استلام الشحنة
          <input name="pickup_address" required minLength={5} maxLength={500} className={field} />
        </label>
        <label className="sm:col-span-2">
          تعليمات للسائق
          <textarea name="notes" maxLength={500} className={field} />
        </label>
        <Button disabled={busy || !eligible.length || !orders.length}>إسناد المهمة</Button>
        {(!eligible.length || !orders.length) && (
          <p className="text-sm text-muted-foreground sm:col-span-2">
            يلزم سائق معتمد ومتاح، وطلب جاهز لا توجد له مهمة توصيل قائمة.
          </p>
        )}
      </form>
      <section className="space-y-3">
        <h3 className="font-bold">متابعة الشحنات وتسوية النقد</h3>
        <div className="flex flex-wrap gap-3">
          <label>
            عرض
            <select className={field} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="active">المهام النشطة</option>
              <option value="cash">بانتظار تسوية النقد</option>
              <option value="all">السجل الكامل</option>
            </select>
          </label>
          <label className="flex-1">
            بحث
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="رقم الطلب، العميل، المدينة"
              className={field}
            />
          </label>
        </div>
        {!shown.length && <p>لا توجد شحنات مطابقة.</p>}
        {shown.map((d) => (
          <article key={d.id} className="space-y-2 rounded-lg border p-3">
            <h4 className="font-bold">
              #{d.order_id.slice(0, 8)} · {deliveryLabels[d.status]}
            </h4>
            <p>
              {d.full_name} · {d.city} · السائق:{" "}
              {drivers.find((driver) => driver.id === d.driver_id)?.full_name ?? "—"}
            </p>
            <p className="text-sm">آخر تحديث: {new Date(d.updated_at).toLocaleString("ar-EG")}</p>
            {d.failure_reason && (
              <p className="text-sm text-destructive">سبب التعذر: {d.failure_reason}</p>
            )}
            {d.status === "failed" && (
              <p className="text-sm">
                يتواصل المسؤول مع السائق لإعادة المحاولة أو إرجاع الشحنة؛ تُسجل الخطوة من حساب
                السائق.
              </p>
            )}
            {d.status === "delivered" && (
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  محصل: {fmt(d.cash_collected)} ج.م ·{" "}
                  {d.cash_settled ? "تمت التسوية" : "لم تتم التسوية"}
                </span>
                {!d.cash_settled && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() => {
                      if (
                        window.confirm(
                          `هل استلمت ${fmt(d.cash_collected)} ج.م من السائق لهذا الطلب؟`,
                        )
                      )
                        void mutate(() => settle({ data: { id: d.id } }));
                    }}
                  >
                    تأكيد استلام النقد
                  </Button>
                )}
              </div>
            )}
          </article>
        ))}
      </section>
    </section>
  );
}

function DriverLocation({ driver: d }: { driver: Driver }) {
  if (d.latitude === null || d.longitude === null || !d.location_at)
    return <p className="text-sm text-muted-foreground">لا تتم مشاركة الموقع حاليًا.</p>;
  const age = Date.now() - new Date(d.location_at).getTime();
  const fresh = Number.isFinite(age) && age >= -10_000 && age < 60_000;
  return (
    <div className="text-sm">
      <p>
        {fresh ? "موقع حديث" : "موقع قديم — لا يمثل الموقع الحالي"} · آخر تحديث:{" "}
        {new Date(d.location_at).toLocaleString("ar-EG")}
      </p>
      <a
        className="underline"
        href={`https://www.google.com/maps/search/?api=1&query=${d.latitude},${d.longitude}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        عرض آخر موقع على الخريطة
      </a>
    </div>
  );
}
