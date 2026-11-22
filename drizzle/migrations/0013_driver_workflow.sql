-- Authorized for direct implementation by the repository owner on 2026-11-22.
-- Apply as a single transaction using the project's database migration connection.
CREATE SCHEMA driver_private;
REVOKE ALL ON SCHEMA driver_private FROM PUBLIC, anon, authenticated;

CREATE TABLE public.drivers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id),
  full_name text NOT NULL CHECK (length(btrim(full_name)) BETWEEN 2 AND 100),
  phone text NOT NULL CHECK (phone ~ '^01[0125][0-9]{8}$'),
  city text NOT NULL CHECK (length(btrim(city)) BETWEEN 2 AND 60),
  vehicle text NOT NULL CHECK (vehicle IN ('motorcycle','car','bicycle','van')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','suspended')),
  available boolean NOT NULL DEFAULT false,
  latitude double precision CHECK (latitude BETWEEN -90 AND 90),
  longitude double precision CHECK (longitude BETWEEN -180 AND 180),
  location_accuracy double precision CHECK (location_accuracy BETWEEN 0 AND 100000),
  location_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((latitude IS NULL AND longitude IS NULL AND location_at IS NULL AND location_accuracy IS NULL)
    OR (latitude IS NOT NULL AND longitude IS NOT NULL AND location_at IS NOT NULL AND location_accuracy IS NOT NULL)),
  CHECK (status = 'approved' OR NOT available)
);
CREATE TABLE public.driver_deliveries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id uuid NOT NULL REFERENCES public.drivers(id),
  order_id uuid NOT NULL REFERENCES public.orders(id),
  status text NOT NULL DEFAULT 'assigned' CHECK (status IN ('assigned','accepted','picked_up','out_for_delivery','delivered','failed','returned')),
  pickup_address text NOT NULL CHECK (length(btrim(pickup_address)) BETWEEN 5 AND 500),
  notes text CHECK (length(notes) <= 500),
  full_name text NOT NULL, phone text NOT NULL, city text NOT NULL, address text NOT NULL,
  total numeric NOT NULL CHECK (total >= 0),
  cash_collected numeric NOT NULL DEFAULT 0 CHECK (cash_collected >= 0),
  cash_settled boolean NOT NULL DEFAULT false,
  failure_reason text CHECK (length(failure_reason) BETWEEN 3 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((status = 'delivered' AND cash_collected = total) OR (status <> 'delivered' AND cash_collected = 0)),
  CHECK (NOT cash_settled OR status = 'delivered'),
  CHECK (status <> 'failed' OR failure_reason IS NOT NULL)
);
CREATE UNIQUE INDEX driver_one_active_delivery ON public.driver_deliveries(order_id)
  WHERE status NOT IN ('delivered','returned');
CREATE UNIQUE INDEX driver_one_successful_delivery ON public.driver_deliveries(order_id) WHERE status = 'delivered';
CREATE INDEX driver_delivery_history ON public.driver_deliveries(driver_id,created_at DESC);
CREATE TABLE public.driver_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), driver_id uuid NOT NULL REFERENCES public.drivers(id),
  delivery_id uuid REFERENCES public.driver_deliveries(id), actor_id uuid NOT NULL,
  event text NOT NULL, details jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.driver_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.drivers, public.driver_deliveries, public.driver_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.drivers, public.driver_deliveries TO authenticated;
GRANT ALL ON public.drivers, public.driver_deliveries, public.driver_events TO service_role;
CREATE POLICY driver_own_profile ON public.drivers FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(),'admin'));
CREATE POLICY driver_own_deliveries ON public.driver_deliveries FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(),'admin') OR EXISTS (SELECT 1 FROM public.drivers d WHERE d.id = driver_id AND d.user_id = auth.uid()));

CREATE FUNCTION driver_private.require_user() RETURNS uuid LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  RETURN auth.uid();
END $$;
CREATE FUNCTION driver_private.require_admin() RETURNS void LANGUAGE plpgsql STABLE SET search_path = '' AS $$
BEGIN
  IF NOT public.has_role(driver_private.require_user(),'admin') THEN RAISE EXCEPTION 'Admin required' USING ERRCODE = '42501'; END IF;
END $$;
CREATE FUNCTION driver_private.profile_json(d public.drivers) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT to_jsonb(d) - ARRAY['user_id','location_accuracy','created_at','updated_at']
$$;
CREATE FUNCTION driver_private.delivery_json(d public.driver_deliveries) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT to_jsonb(d)
$$;
CREATE FUNCTION driver_private.audit() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE info jsonb; did uuid; aid uuid; kind text;
BEGIN
  aid := auth.uid();
  IF aid IS NULL THEN RAISE EXCEPTION 'Authenticated actor required' USING ERRCODE = '42501'; END IF;
  IF TG_TABLE_NAME = 'drivers' THEN
    did := NEW.id;
    IF TG_OP = 'INSERT' THEN kind := 'application'; info := jsonb_build_object('status',NEW.status);
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN kind := 'approval'; info := jsonb_build_object('from',OLD.status,'to',NEW.status);
    ELSE RETURN NEW; END IF;
    INSERT INTO public.driver_events(driver_id,actor_id,event,details) VALUES(did,aid,kind,info);
  ELSE
    IF TG_OP = 'INSERT' THEN kind := 'assignment'; info := jsonb_build_object('status',NEW.status);
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN kind := 'transition'; info := jsonb_build_object('from',OLD.status,'to',NEW.status,'failure_reason',NEW.failure_reason,'cash_collected',NEW.cash_collected);
    ELSIF NEW.cash_settled IS DISTINCT FROM OLD.cash_settled THEN kind := 'cash_settlement'; info := jsonb_build_object('cash_collected',NEW.cash_collected);
    ELSE RETURN NEW; END IF;
    INSERT INTO public.driver_events(driver_id,delivery_id,actor_id,event,details) VALUES(NEW.driver_id,NEW.id,aid,kind,info);
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER driver_profile_audit AFTER INSERT OR UPDATE ON public.drivers FOR EACH ROW EXECUTE FUNCTION driver_private.audit();
CREATE TRIGGER driver_delivery_audit AFTER INSERT OR UPDATE ON public.driver_deliveries FOR EACH ROW EXECUTE FUNCTION driver_private.audit();

-- All driver data mutations go through the caller-authorized RPCs below.
CREATE FUNCTION public.driver_workspace() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d public.drivers; uid uuid := driver_private.require_user();
BEGIN
  SELECT * INTO d FROM public.drivers WHERE user_id = uid;
  RETURN jsonb_build_object('profile',CASE WHEN d.id IS NULL THEN NULL ELSE driver_private.profile_json(d) END,
    'deliveries',COALESCE((SELECT jsonb_agg(driver_private.delivery_json(x) ORDER BY x.created_at DESC) FROM public.driver_deliveries x WHERE x.driver_id = d.id),'[]'::jsonb));
END $$;
CREATE FUNCTION public.driver_save_profile(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := driver_private.require_user();
BEGIN
  IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR NOT (payload ?& ARRAY['full_name','phone','city','vehicle'])
    OR EXISTS (SELECT 1 FROM jsonb_each(payload) p WHERE p.key NOT IN ('full_name','phone','city','vehicle') OR jsonb_typeof(p.value) <> 'string') THEN RAISE EXCEPTION 'Invalid profile'; END IF;
  INSERT INTO public.drivers(user_id,full_name,phone,city,vehicle)
    VALUES(uid,btrim(payload->>'full_name'),btrim(payload->>'phone'),btrim(payload->>'city'),payload->>'vehicle')
    ON CONFLICT(user_id) DO UPDATE SET full_name=excluded.full_name,phone=excluded.phone,city=excluded.city,vehicle=excluded.vehicle,updated_at=clock_timestamp();
  RETURN '{"ok":true}'::jsonb;
END $$;
CREATE FUNCTION public.driver_set_availability(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := driver_private.require_user(); b boolean;
BEGIN
  IF jsonb_typeof(payload->'available') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid availability'; END IF;
  b := (payload->>'available')::boolean;
  UPDATE public.drivers SET available=b, latitude=CASE WHEN b THEN latitude END, longitude=CASE WHEN b THEN longitude END,
    location_at=CASE WHEN b THEN location_at END, location_accuracy=CASE WHEN b THEN location_accuracy END,updated_at=clock_timestamp()
    WHERE user_id=uid AND status='approved';
  IF NOT FOUND THEN RAISE EXCEPTION 'Approved driver required' USING ERRCODE='42501'; END IF;
  RETURN '{"ok":true}'::jsonb;
END $$;
CREATE FUNCTION public.admin_set_driver_status(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM driver_private.require_admin();
  IF payload->>'status' IS NULL OR payload->>'status' NOT IN ('pending','approved','suspended') THEN RAISE EXCEPTION 'Invalid status'; END IF;
  UPDATE public.drivers SET status=payload->>'status', available=false,latitude=NULL,longitude=NULL,location_at=NULL,location_accuracy=NULL,updated_at=clock_timestamp()
    WHERE id=(payload->>'id')::uuid;
  IF NOT FOUND THEN RAISE EXCEPTION 'Driver not found'; END IF;
  RETURN '{"ok":true}'::jsonb;
END $$;
CREATE FUNCTION driver_private.order_ready(oid uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.orders o WHERE o.id=oid AND o.status='shipped' AND o.payment_method='cod'
    AND jsonb_array_length(o.items)>0 AND jsonb_array_length(o.items)=(SELECT count(*) FROM public.order_items i WHERE i.order_id=o.id)
    AND NOT EXISTS (SELECT 1 FROM public.order_items i WHERE i.order_id=o.id AND i.status<>'shipped')
    AND NOT EXISTS (SELECT 1 FROM public.driver_deliveries d WHERE d.order_id=o.id AND d.status<>'returned'))
$$;
CREATE FUNCTION public.admin_dispatch_workspace() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM driver_private.require_admin();
  RETURN jsonb_build_object(
    'drivers',COALESCE((SELECT jsonb_agg(driver_private.profile_json(d) ORDER BY d.created_at DESC) FROM public.drivers d),'[]'::jsonb),
    'deliveries',COALESCE((SELECT jsonb_agg(driver_private.delivery_json(d) ORDER BY d.created_at DESC) FROM public.driver_deliveries d),'[]'::jsonb),
    'orders',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',o.id,'full_name',o.full_name,'city',o.city,'total',o.total) ORDER BY o.created_at DESC) FROM public.orders o WHERE driver_private.order_ready(o.id)),'[]'::jsonb));
END $$;
CREATE FUNCTION public.admin_assign_delivery(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE o public.orders; d public.drivers; did uuid;
BEGIN
  PERFORM driver_private.require_admin();
  SELECT * INTO o FROM public.orders WHERE id=(payload->>'order_id')::uuid FOR UPDATE;
  IF o.id IS NULL THEN RAISE EXCEPTION 'Order not found'; END IF;
  PERFORM 1 FROM public.order_items WHERE order_id=o.id ORDER BY id FOR UPDATE;
  IF NOT driver_private.order_ready(o.id) THEN RAISE EXCEPTION 'Order is not ready or already assigned'; END IF;
  SELECT * INTO d FROM public.drivers WHERE id=(payload->>'driver_id')::uuid FOR UPDATE;
  IF d.id IS NULL OR d.status<>'approved' OR NOT d.available THEN RAISE EXCEPTION 'Approved available driver required'; END IF;
  INSERT INTO public.driver_deliveries(driver_id,order_id,pickup_address,notes,full_name,phone,city,address,total)
    VALUES(d.id,o.id,btrim(payload->>'pickup_address'),NULLIF(btrim(payload->>'notes'),''),o.full_name,o.phone,o.city,o.address,o.total) RETURNING id INTO did;
  RETURN jsonb_build_object('ok',true,'id',did);
END $$;
CREATE FUNCTION public.driver_transition_delivery(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := driver_private.require_user(); d public.drivers; t public.driver_deliveries; o public.orders;
  oid uuid; target text := payload->>'status'; reason text := btrim(payload->>'failure_reason'); cash numeric;
BEGIN
  SELECT order_id INTO oid FROM public.driver_deliveries WHERE id=(payload->>'id')::uuid;
  SELECT * INTO o FROM public.orders WHERE id=oid FOR UPDATE;
  SELECT * INTO d FROM public.drivers WHERE user_id=uid FOR UPDATE;
  SELECT * INTO t FROM public.driver_deliveries WHERE id=(payload->>'id')::uuid FOR UPDATE;
  IF t.id IS NULL OR d.id IS NULL OR t.driver_id<>d.id OR d.status<>'approved' THEN RAISE EXCEPTION 'Assigned approved driver required' USING ERRCODE='42501'; END IF;
  IF t.status IS DISTINCT FROM payload->>'expected_status' THEN RAISE EXCEPTION 'Stale delivery status'; END IF;
  IF target IS NULL OR NOT ((t.status='assigned' AND target='accepted') OR (t.status='accepted' AND target='picked_up')
    OR (t.status='picked_up' AND target='out_for_delivery') OR (t.status='out_for_delivery' AND target IN ('delivered','failed'))
    OR (t.status='failed' AND target IN ('out_for_delivery','returned'))) THEN RAISE EXCEPTION 'Invalid delivery transition'; END IF;
  IF o.status<>'shipped' OR o.payment_method<>'cod' OR o.total<>t.total THEN RAISE EXCEPTION 'Order changed or is not deliverable'; END IF;
  PERFORM 1 FROM public.order_items WHERE order_id=o.id ORDER BY id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id=o.id)
    OR EXISTS (SELECT 1 FROM public.order_items WHERE order_id=o.id AND status<>'shipped') THEN RAISE EXCEPTION 'Order lines are not ready'; END IF;
  cash := COALESCE((payload->>'cash_collected')::numeric,0);
  IF cash<0 OR cash>10000000 OR cash::text IN ('NaN','Infinity','-Infinity') OR (target='delivered' AND cash<>o.total) OR (target<>'delivered' AND cash<>0) THEN RAISE EXCEPTION 'Invalid cash collection'; END IF;
  IF target='failed' AND (reason IS NULL OR length(reason) NOT BETWEEN 3 AND 500) THEN RAISE EXCEPTION 'Failure reason required'; END IF;
  UPDATE public.driver_deliveries SET status=target,cash_collected=cash,
    failure_reason=CASE WHEN target='failed' THEN reason ELSE failure_reason END,updated_at=clock_timestamp() WHERE id=t.id;
  IF target='delivered' THEN
    UPDATE public.order_items SET status='delivered' WHERE order_id=o.id;
    UPDATE public.orders SET status='delivered' WHERE id=o.id;
  END IF;
  IF target IN ('delivered','returned') AND NOT EXISTS (SELECT 1 FROM public.driver_deliveries WHERE driver_id=d.id AND status NOT IN ('delivered','returned')) THEN
    UPDATE public.drivers SET latitude=NULL,longitude=NULL,location_at=NULL,location_accuracy=NULL WHERE id=d.id;
  END IF;
  RETURN '{"ok":true}'::jsonb;
END $$;
CREATE FUNCTION public.admin_settle_delivery_cash(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM driver_private.require_admin();
  UPDATE public.driver_deliveries SET cash_settled=true,updated_at=clock_timestamp() WHERE id=(payload->>'id')::uuid AND status='delivered' AND NOT cash_settled;
  IF NOT FOUND THEN RAISE EXCEPTION 'Receipt missing or already settled'; END IF;
  RETURN '{"ok":true}'::jsonb;
END $$;
CREATE FUNCTION public.driver_share_location(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := driver_private.require_user(); d public.drivers; lat double precision; lon double precision; acc double precision;
BEGIN
  lat := (payload->>'latitude')::double precision; lon := (payload->>'longitude')::double precision; acc := (payload->>'accuracy')::double precision;
  IF lat IS NULL OR lon IS NULL OR acc IS NULL OR NOT (lat BETWEEN -90 AND 90 AND lon BETWEEN -180 AND 180 AND acc BETWEEN 0 AND 100000) THEN RAISE EXCEPTION 'Invalid location'; END IF;
  SELECT * INTO d FROM public.drivers WHERE user_id=uid FOR UPDATE;
  IF d.id IS NULL OR d.status<>'approved' OR NOT d.available OR NOT EXISTS (SELECT 1 FROM public.driver_deliveries WHERE driver_id=d.id AND status NOT IN ('delivered','returned')) THEN RAISE EXCEPTION 'Active available driver required' USING ERRCODE='42501'; END IF;
  IF d.location_at>clock_timestamp()-interval '10 seconds' THEN RAISE EXCEPTION 'Location update rate exceeded'; END IF;
  UPDATE public.drivers SET latitude=lat,longitude=lon,location_accuracy=acc,location_at=clock_timestamp() WHERE id=d.id;
  RETURN '{"ok":true}'::jsonb;
END $$;
CREATE FUNCTION public.driver_stop_location() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.drivers SET latitude=NULL,longitude=NULL,location_at=NULL,location_accuracy=NULL WHERE user_id=driver_private.require_user();
  RETURN '{"ok":true}'::jsonb;
END $$;

-- Prevent existing seller/admin endpoints from bypassing active dispatch or changing receipts.
CREATE FUNCTION driver_private.guard_dispatched_order() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE oid uuid; active boolean; delivered boolean;
BEGIN
  IF TG_TABLE_NAME='orders' THEN oid:=OLD.id;
  ELSIF TG_OP='INSERT' THEN oid:=NEW.order_id;
  ELSE oid:=OLD.order_id; END IF;
  PERFORM 1 FROM public.orders WHERE id=oid FOR UPDATE;
  SELECT EXISTS(SELECT 1 FROM public.driver_deliveries WHERE order_id=oid AND status NOT IN ('delivered','returned')),
    EXISTS(SELECT 1 FROM public.driver_deliveries WHERE order_id=oid AND status='delivered') INTO active,delivered;
  IF active OR delivered THEN
    IF TG_OP='DELETE' OR TG_OP='INSERT' THEN RAISE EXCEPTION 'Dispatched order is locked'; END IF;
    IF TG_TABLE_NAME='orders' THEN
      IF (to_jsonb(NEW)-'status') IS DISTINCT FROM (to_jsonb(OLD)-'status') OR (NEW.status IS DISTINCT FROM OLD.status AND NOT (delivered AND NEW.status='delivered')) THEN RAISE EXCEPTION 'Use the driver workflow for this order'; END IF;
    ELSE
      IF (to_jsonb(NEW)-ARRAY['status','delivered_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','delivered_at'])
        OR (NEW.status IS DISTINCT FROM OLD.status AND NOT (delivered AND NEW.status='delivered')) THEN RAISE EXCEPTION 'Use the driver workflow for these items'; END IF;
    END IF;
  END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
END $$;
CREATE TRIGGER driver_guard_orders BEFORE UPDATE OR DELETE ON public.orders FOR EACH ROW EXECUTE FUNCTION driver_private.guard_dispatched_order();
CREATE TRIGGER driver_guard_lines BEFORE INSERT OR UPDATE OR DELETE ON public.order_items FOR EACH ROW EXECUTE FUNCTION driver_private.guard_dispatched_order();

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA driver_private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.driver_workspace(), public.driver_save_profile(jsonb), public.driver_set_availability(jsonb),
  public.admin_set_driver_status(jsonb), public.admin_dispatch_workspace(), public.admin_assign_delivery(jsonb),
  public.driver_transition_delivery(jsonb), public.admin_settle_delivery_cash(jsonb), public.driver_share_location(jsonb), public.driver_stop_location()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.driver_workspace(), public.driver_save_profile(jsonb), public.driver_set_availability(jsonb),
  public.admin_set_driver_status(jsonb), public.admin_dispatch_workspace(), public.admin_assign_delivery(jsonb),
  public.driver_transition_delivery(jsonb), public.admin_settle_delivery_cash(jsonb), public.driver_share_location(jsonb), public.driver_stop_location()
  TO authenticated;
NOTIFY pgrst, 'reload schema';
