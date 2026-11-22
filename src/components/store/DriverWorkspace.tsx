import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fmt } from "@/lib/catalog";
import {
  cashSummary,
  deliveryActions,
  deliveryLabels,
  driverLabels,
  isActiveDelivery,
  profileInput,
  type Delivery,
  type DeliveryStatus,
  type Driver,
} from "@/lib/drivers";
import {
  getDriverWorkspace,
  saveDriverProfile,
  setDriverAvailability,
  shareDriverLocation,
  stopDriverLocation,
  updateDelivery,
} from "@/lib/drivers.functions";

const field = "mt-1 w-full rounded-md border bg-background px-3 py-2";
const vehicleLabels = {
  motorcycle: "دراجة نارية",
  car: "سيارة",
  bicycle: "دراجة هوائية",
  van: "سيارة نقل",
};
export function DriverWorkspace() {
  const load = useServerFn(getDriverWorkspace);
  const availability = useServerFn(setDriverAvailability);
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["driver-workspace"],
    queryFn: () => load(),
    refetchInterval: 20_000,
    retry: false,
  });
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["driver-workspace"] });
  if (query.isPending) return <p role="status">جارٍ تحميل مساحة السائق…</p>;
  if (query.isError)
    return (
      <div role="alert" className="space-y-3 rounded-lg border p-4">
        <p>{query.error.message}</p>
        <Button variant="outline" onClick={() => query.refetch()}>
          إعادة المحاولة
        </Button>
      </div>
    );
  const { profile, deliveries } = query.data;
  if (!profile)
    return (
      <section className="space-y-4">
        <h2 className="text-xl font-bold">انضم لفريق التوصيل</h2>
        <p>أنشئ حساب السائق باستخدام حسابك الحالي. ستراجع الإدارة طلبك قبل إسناد الشحنات إليك.</p>
        <DriverProfileForm onSaved={refresh} />
      </section>
    );
  const active = deliveries.filter(isActiveDelivery);
  const history = deliveries.filter((d) => !isActiveDelivery(d));
  const cash = cashSummary(deliveries);
  async function toggleAvailability() {
    setBusy(true);
    try {
      await availability({ data: { available: !profile!.available } });
      await refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
        <div>
          <h2 className="font-bold">مرحبًا، {profile.full_name}</h2>
          <p className="text-sm text-muted-foreground">
            حالة الحساب: {driverLabels[profile.status]}
          </p>
        </div>
        {profile.status === "approved" && (
          <Button
            disabled={busy}
            variant={profile.available ? "default" : "outline"}
            onClick={toggleAvailability}
          >
            {profile.available ? "متاح للتوصيل — إيقاف التوفر" : "غير متاح — بدء العمل"}
          </Button>
        )}
      </div>
      {profile.status !== "approved" && (
        <p role="status" className="rounded-lg bg-muted p-4">
          {profile.status === "pending"
            ? "طلبك بانتظار موافقة الإدارة. يمكنك تحديث بياناتك أدناه."
            : "حسابك موقوف. تواصل مع الإدارة بشأن المهام المسندة إليك."}
        </p>
      )}
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          ["المهام النشطة", active.length],
          ["تم تسليمها", deliveries.filter((d) => d.status === "delivered").length],
          ["النقد المحصل (ج.م)", cash.collected],
          ["عهدة نقدية للتسوية (ج.م)", cash.outstanding],
        ].map(([label, value]) => (
          <div key={label} className="rounded-lg bg-card p-3">
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="mt-2 text-xl font-black">{fmt(Number(value))}</dd>
          </div>
        ))}
      </dl>
      {profile.status === "approved" && (
        <LiveLocation enabled={profile.available && active.length > 0} />
      )}
      <Tabs defaultValue="tasks" dir="rtl">
        <TabsList className="h-auto flex-wrap">
          <TabsTrigger value="tasks">المهام</TabsTrigger>
          <TabsTrigger value="history">السجل</TabsTrigger>
          <TabsTrigger value="cash">العهدة النقدية</TabsTrigger>
          <TabsTrigger value="profile">حسابي</TabsTrigger>
        </TabsList>
        <TabsContent value="tasks">
          <DeliveryList
            deliveries={active}
            canAct={profile.status === "approved"}
            onUpdated={refresh}
          />
        </TabsContent>
        <TabsContent value="history">
          <DeliveryList deliveries={history} canAct={false} onUpdated={refresh} />
        </TabsContent>
        <TabsContent value="cash">
          <section className="space-y-3">
            <h2 className="text-lg font-bold">النقد المحصل</h2>
            <p className="text-sm text-muted-foreground">
              سلّم العهدة للإدارة. تأكيد الاستلام والتسوية يتم بواسطة المسؤول فقط.
            </p>
            {deliveries
              .filter((d) => d.status === "delivered")
              .map((d) => (
                <p key={d.id} className="flex flex-wrap justify-between gap-2 border-b py-3">
                  <span>
                    طلب #{d.order_id.slice(0, 8)} · {fmt(d.cash_collected)} ج.م
                  </span>
                  <span>{d.cash_settled ? "تمت التسوية" : "بانتظار التسوية"}</span>
                </p>
              ))}
            {cash.collected === 0 && <p>لا توجد مبالغ محصلة بعد.</p>}
          </section>
        </TabsContent>
        <TabsContent value="profile">
          <DriverProfileForm profile={profile} onSaved={refresh} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function DriverProfileForm({
  profile,
  onSaved,
}: {
  profile?: Driver;
  onSaved: () => Promise<unknown>;
}) {
  const save = useServerFn(saveDriverProfile);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const result = profileInput.safeParse(Object.fromEntries(form));
    if (!result.success) {
      toast.error(result.error.issues[0]?.message ?? "تحقق من بياناتك");
      return;
    }
    setBusy(true);
    try {
      await save({ data: result.data });
      await onSaved();
      toast.success(profile ? "تم حفظ البيانات" : "تم إرسال طلب الانضمام");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid max-w-xl gap-4">
      <label>
        الاسم الكامل
        <input
          name="full_name"
          autoComplete="name"
          required
          minLength={2}
          maxLength={100}
          defaultValue={profile?.full_name}
          className={field}
        />
      </label>
      <label>
        رقم الموبايل
        <input
          name="phone"
          type="tel"
          autoComplete="tel"
          required
          pattern="01[0125][0-9]{8}"
          defaultValue={profile?.phone}
          className={field}
        />
      </label>
      <label>
        مدينة العمل
        <input
          name="city"
          required
          minLength={2}
          maxLength={60}
          defaultValue={profile?.city}
          className={field}
        />
      </label>
      <label>
        وسيلة النقل
        <select name="vehicle" defaultValue={profile?.vehicle ?? "motorcycle"} className={field}>
          {Object.entries(vehicleLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <Button disabled={busy}>
        {busy ? "جارٍ الحفظ…" : profile ? "حفظ البيانات" : "إرسال طلب الانضمام"}
      </Button>
    </form>
  );
}

function DeliveryList({
  deliveries,
  canAct,
  onUpdated,
}: {
  deliveries: Delivery[];
  canAct: boolean;
  onUpdated: () => Promise<unknown>;
}) {
  return (
    <div className="space-y-4 py-3">
      {deliveries.length ? (
        deliveries.map((d) => (
          <DeliveryCard key={d.id} delivery={d} canAct={canAct} onUpdated={onUpdated} />
        ))
      ) : (
        <p className="rounded-lg border p-8 text-center text-muted-foreground">
          لا توجد مهام في هذا القسم.
        </p>
      )}
    </div>
  );
}

function DeliveryCard({
  delivery: d,
  canAct,
  onUpdated,
}: {
  delivery: Delivery;
  canAct: boolean;
  onUpdated: () => Promise<unknown>;
}) {
  const update = useServerFn(updateDelivery);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<DeliveryStatus | null>(null);
  async function change(status: DeliveryStatus) {
    setBusy(true);
    try {
      await update({
        data: {
          id: d.id,
          expected_status: d.status,
          status,
          failure_reason: reason,
          cash_collected: status === "delivered" ? d.total : 0,
        },
      });
      setConfirm(null);
      setReason("");
      await onUpdated();
      toast.success("تم تحديث المهمة");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.city} ${d.address}`)}`;
  return (
    <article className="space-y-3 rounded-lg border bg-card p-4">
      <header className="flex flex-wrap justify-between gap-2">
        <h3 className="font-black">طلب #{d.order_id.slice(0, 8)}</h3>
        <span className="rounded-full bg-muted px-3 py-1 text-sm">{deliveryLabels[d.status]}</span>
      </header>
      <p className="text-sm">
        <strong>الاستلام:</strong> {d.pickup_address}
      </p>
      <p>
        <strong>{d.full_name}</strong> · {d.city}، {d.address}
      </p>
      <div className="flex flex-wrap gap-4 text-sm font-bold">
        <a className="underline" href={`tel:${d.phone.replace(/[^+\d]/g, "")}`}>
          اتصال بالعميل
        </a>
        <a className="underline" href={maps} target="_blank" rel="noopener noreferrer">
          فتح موقع التسليم
        </a>
      </div>
      {d.notes && <p className="text-sm">ملاحظات: {d.notes}</p>}
      {d.failure_reason && (
        <p className="text-sm text-destructive">سبب التعذر: {d.failure_reason}</p>
      )}
      <p className="font-bold">المطلوب تحصيله عند التسليم: {fmt(d.total)} ج.م</p>
      {canAct && (
        <div className="flex flex-wrap gap-2">
          {deliveryActions(d.status).map((status) => (
            <Button
              key={status}
              disabled={busy}
              variant={status === "failed" ? "outline" : "default"}
              onClick={() => setConfirm(status)}
            >
              {deliveryLabels[status]}
            </Button>
          ))}
        </div>
      )}
      {canAct && confirm && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void change(confirm);
          }}
          className="space-y-3 rounded-md border p-3"
        >
          <p>
            {confirm === "delivered"
              ? `أؤكد تسليم الشحنة وتحصيل ${fmt(d.total)} ج.م بالكامل من العميل.`
              : confirm === "returned"
                ? "أؤكد إرجاع الشحنة إلى نقطة الاستلام."
                : `تأكيد: ${deliveryLabels[confirm]}`}
          </p>
          {confirm === "failed" && (
            <label className="block">
              سبب تعذر التسليم
              <textarea
                required
                minLength={3}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className={field}
              />
            </label>
          )}
          <div className="flex gap-2">
            <Button disabled={busy}>تأكيد</Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setConfirm(null)}
            >
              إلغاء
            </Button>
          </div>
        </form>
      )}
    </article>
  );
}

export function LiveLocation({ enabled }: { enabled: boolean }) {
  const share = useServerFn(shareDriverLocation);
  const stop = useServerFn(stopDriverLocation);
  const [sharing, setSharing] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [message, setMessage] = useState("");
  const [lastSent, setLastSent] = useState<string | null>(null);
  const watch = useRef<number | null>(null);
  const session = useRef(0);
  const inFlight = useRef<Promise<void> | null>(null);
  const lastAttempt = useRef(0);
  const stopRef = useRef(stop);
  stopRef.current = stop;
  const halt = useCallback(() => {
    session.current += 1;
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
    setSharing(false);
    setStopping(true);
    // Wait for an in-flight update so it cannot restore a location after clearing it.
    void (async () => {
      await inFlight.current;
      try {
        await stopRef.current();
      } catch {
        setMessage("توقف الإرسال محليًا. تعذر مسح آخر موقع؛ ستعرضه الإدارة كموقع قديم.");
      } finally {
        setStopping(false);
      }
    })();
  }, []);
  useEffect(() => {
    if (!enabled && watch.current !== null) halt();
  }, [enabled, halt]);
  useEffect(() => {
    // A route change stops browser tracking; timestamps make retained locations expire in dispatch.
    return () => {
      session.current += 1;
      if (watch.current !== null) {
        navigator.geolocation.clearWatch(watch.current);
        watch.current = null;
        void (async () => {
          await inFlight.current;
          await stopRef.current().catch(() => {});
        })();
      }
    };
  }, []);
  function start() {
    if (!enabled || stopping || watch.current !== null) return;
    if (!navigator.geolocation) {
      setMessage("المتصفح لا يدعم تحديد الموقع.");
      return;
    }
    if (!window.isSecureContext) {
      setMessage("مشاركة الموقع تتطلب اتصال HTTPS.");
      return;
    }
    setMessage("");
    lastAttempt.current = 0;
    const token = ++session.current;
    setSharing(true);
    watch.current = navigator.geolocation.watchPosition(
      (position) => {
        if (
          session.current !== token ||
          inFlight.current ||
          Date.now() - lastAttempt.current < 15_000
        )
          return;
        lastAttempt.current = Date.now();
        inFlight.current = (async () => {
          try {
            await share({
              data: {
                latitude: position.coords.latitude,
                longitude: position.coords.longitude,
                accuracy: position.coords.accuracy,
              },
            });
            if (session.current === token) {
              setLastSent(new Date().toLocaleTimeString("ar-EG"));
              setMessage("");
            }
          } catch {
            if (session.current === token)
              setMessage("تعذر إرسال الموقع. تحقق من الاتصال أو أوقف المشاركة وحاول مجددًا.");
          } finally {
            inFlight.current = null;
          }
        })();
      },
      (error) => {
        if (session.current !== token) return;
        setMessage(
          error.code === 1
            ? "لم تسمح بالوصول إلى الموقع. يمكنك تفعيله من إعدادات المتصفح."
            : "تعذر تحديد موقعك. تحقق من GPS ثم حاول مجددًا.",
        );
        halt();
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
  }
  return (
    <section className="space-y-3 rounded-lg border p-4">
      <h2 className="font-bold">مشاركة الموقع المباشر</h2>
      <p className="text-sm text-muted-foreground">
        بموافقتك، تشارك موقعك مع الإدارة أثناء العمل على مهام نشطة. أبقِ هذه الصفحة مفتوحة؛ المشاركة
        لا تعمل في الخلفية أو عند إغلاقها.
      </p>
      <Button
        variant={sharing ? "destructive" : "outline"}
        disabled={stopping || (!enabled && !sharing)}
        onClick={sharing ? halt : start}
      >
        {stopping ? "جارٍ إيقاف المشاركة…" : sharing ? "إيقاف مشاركة الموقع" : "بدء مشاركة الموقع"}
      </Button>
      {!enabled && <p className="text-sm">فعّل التوفر وانتظر إسناد مهمة لبدء مشاركة الموقع.</p>}
      <p role="status" className="text-sm">
        {message ||
          (sharing
            ? lastSent
              ? `المشاركة مفعّلة · آخر إرسال ${lastSent}`
              : "جارٍ تحديد موقعك…"
            : "المشاركة متوقفة")}
      </p>
    </section>
  );
}
