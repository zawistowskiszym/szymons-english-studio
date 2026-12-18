ALTER TABLE public.lessons ADD COLUMN series_id uuid, ADD COLUMN price_cents integer, ADD COLUMN paid_at timestamptz, ADD COLUMN cancelled_at timestamptz, ADD COLUMN meet_url text;
CREATE INDEX lessons_student_starts_idx ON public.lessons(student_id, starts_at, id);
CREATE INDEX lessons_series_idx ON public.lessons(series_id);
CREATE INDEX lessons_starts_idx ON public.lessons(starts_at);
CREATE TABLE public.availability_slots (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), starts_at timestamptz NOT NULL, duration_min integer NOT NULL DEFAULT 60 CHECK(duration_min BETWEEN 15 AND 240), price_cents integer NOT NULL CHECK(price_cents BETWEEN 0 AND 10000000), created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT, INSERT, UPDATE, DELETE ON public.availability_slots TO authenticated;
GRANT ALL ON public.availability_slots TO service_role;
ALTER TABLE public.availability_slots ENABLE ROW LEVEL SECURITY;
CREATE POLICY slots_select ON public.availability_slots FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()), 'tutor')));
CREATE POLICY slots_insert ON public.availability_slots FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'tutor')));
CREATE POLICY slots_update ON public.availability_slots FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'tutor'))) WITH CHECK ((select public.has_role((select auth.uid()), 'tutor')));
CREATE POLICY slots_delete ON public.availability_slots FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'tutor')));
CREATE INDEX slots_starts_idx ON public.availability_slots(starts_at, id);
CREATE TABLE public.booking_requests (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), slot_id uuid NOT NULL REFERENCES public.availability_slots(id) ON DELETE RESTRICT, student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','rejected','cancelled')), lesson_id uuid REFERENCES public.lessons(id) ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz);
GRANT SELECT ON public.booking_requests TO authenticated;
GRANT ALL ON public.booking_requests TO service_role;
ALTER TABLE public.booking_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY requests_select ON public.booking_requests FOR SELECT TO authenticated USING (student_id=(select auth.uid()) OR (select public.has_role((select auth.uid()), 'tutor')));
CREATE INDEX requests_student_created_idx ON public.booking_requests(student_id, created_at DESC, id);
CREATE INDEX requests_slot_idx ON public.booking_requests(slot_id);
CREATE INDEX requests_lesson_idx ON public.booking_requests(lesson_id);
CREATE UNIQUE INDEX requests_pending_slot_idx ON public.booking_requests(slot_id) WHERE status='pending';
CREATE OR REPLACE FUNCTION public.guard_lesson_schedule() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NEW.duration_min NOT BETWEEN 15 AND 240 OR (NEW.price_cents IS NOT NULL AND NEW.price_cents NOT BETWEEN 0 AND 10000000) THEN RAISE EXCEPTION 'Nieprawidłowy czas lub cena lekcji'; END IF;
  IF NEW.paid_at IS NOT NULL AND NEW.price_cents IS NULL THEN RAISE EXCEPTION 'Najpierw ustal cenę lekcji'; END IF;
  IF NEW.meet_url IS NOT NULL AND NEW.meet_url !~ '^https://meet\.google\.com/[a-z]{3}-[a-z]{4}-[a-z]{3}$' THEN RAISE EXCEPTION 'Wpisz poprawny link Google Meet'; END IF;
  IF NEW.cancelled_at IS NOT NULL THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' AND NEW.starts_at=OLD.starts_at AND NEW.duration_min=OLD.duration_min AND OLD.cancelled_at IS NULL THEN RETURN NEW; END IF;
  PERFORM pg_advisory_xact_lock(918273);
  IF EXISTS(SELECT 1 FROM public.lessons l WHERE l.id<>NEW.id AND l.cancelled_at IS NULL AND l.starts_at < NEW.starts_at + make_interval(mins=>NEW.duration_min) AND l.starts_at + make_interval(mins=>l.duration_min) > NEW.starts_at) THEN RAISE EXCEPTION 'Termin koliduje z inną lekcją'; END IF;
  IF EXISTS(SELECT 1 FROM public.booking_requests r JOIN public.availability_slots s ON s.id=r.slot_id WHERE r.status='pending' AND s.starts_at < NEW.starts_at + make_interval(mins=>NEW.duration_min) AND s.starts_at + make_interval(mins=>s.duration_min) > NEW.starts_at) THEN RAISE EXCEPTION 'Najpierw rozpatrz prośbę o ten termin'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_lesson_schedule BEFORE INSERT OR UPDATE ON public.lessons FOR EACH ROW EXECUTE FUNCTION public.guard_lesson_schedule();
CREATE OR REPLACE FUNCTION public.guard_availability_slot() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM pg_advisory_xact_lock(918273);
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.booking_requests WHERE slot_id=OLD.id) THEN RAISE EXCEPTION 'Nie można zmienić terminu z historią zapisów'; END IF;
 IF NEW.starts_at<=now() THEN RAISE EXCEPTION 'Wybierz przyszły termin'; END IF;
 IF EXISTS(SELECT 1 FROM public.availability_slots s WHERE s.id<>NEW.id AND s.starts_at<NEW.starts_at+make_interval(mins=>NEW.duration_min) AND s.starts_at+make_interval(mins=>s.duration_min)>NEW.starts_at) OR EXISTS(SELECT 1 FROM public.lessons l WHERE l.cancelled_at IS NULL AND l.starts_at<NEW.starts_at+make_interval(mins=>NEW.duration_min) AND l.starts_at+make_interval(mins=>l.duration_min)>NEW.starts_at) THEN RAISE EXCEPTION 'Termin koliduje z innym terminem lub lekcją'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER guard_availability_slot BEFORE INSERT OR UPDATE ON public.availability_slots FOR EACH ROW EXECUTE FUNCTION public.guard_availability_slot();
CREATE OR REPLACE FUNCTION public.list_open_slots() RETURNS TABLE(id uuid, starts_at timestamptz, duration_min integer, price_cents integer) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'student') OR public.has_role(auth.uid(),'tutor')) THEN RAISE EXCEPTION 'Zaloguj się'; END IF;
 RETURN QUERY SELECT s.id,s.starts_at,s.duration_min,s.price_cents FROM public.availability_slots s WHERE s.starts_at>now() AND NOT EXISTS(SELECT 1 FROM public.booking_requests r WHERE r.slot_id=s.id AND r.status='pending') AND NOT EXISTS(SELECT 1 FROM public.lessons l WHERE l.cancelled_at IS NULL AND l.starts_at<s.starts_at+make_interval(mins=>s.duration_min) AND l.starts_at+make_interval(mins=>l.duration_min)>s.starts_at) ORDER BY s.starts_at,s.id LIMIT 300;
END $$;
CREATE OR REPLACE FUNCTION public.request_lesson(p_slot_id uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.availability_slots; result uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'student') THEN RAISE EXCEPTION 'Zapisy są dostępne dla uczniów'; END IF;
 PERFORM pg_advisory_xact_lock(918273);
 SELECT * INTO s FROM public.availability_slots WHERE id=p_slot_id FOR UPDATE;
 IF NOT FOUND OR s.starts_at<=now() THEN RAISE EXCEPTION 'Termin nie jest dostępny'; END IF;
 IF EXISTS(SELECT 1 FROM public.booking_requests WHERE slot_id=s.id AND status='pending') OR EXISTS(SELECT 1 FROM public.lessons l WHERE l.cancelled_at IS NULL AND l.starts_at<s.starts_at+make_interval(mins=>s.duration_min) AND l.starts_at+make_interval(mins=>l.duration_min)>s.starts_at) THEN RAISE EXCEPTION 'Ten termin jest już zajęty'; END IF;
 INSERT INTO public.booking_requests(slot_id,student_id) VALUES(s.id,auth.uid()) RETURNING id INTO result;
 RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.review_booking(p_request_id uuid,p_accept boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.booking_requests; s public.availability_slots; lesson uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'tutor') THEN RAISE EXCEPTION 'Tylko korepetytor może akceptować zapisy'; END IF;
 PERFORM pg_advisory_xact_lock(918273);
 SELECT * INTO r FROM public.booking_requests WHERE id=p_request_id FOR UPDATE;
 IF NOT FOUND OR r.status<>'pending' THEN RAISE EXCEPTION 'Prośba została już rozpatrzona'; END IF;
 SELECT * INTO s FROM public.availability_slots WHERE id=r.slot_id;
 IF p_accept AND s.starts_at<=now() THEN RAISE EXCEPTION 'Termin już minął — odrzuć prośbę'; END IF;
 UPDATE public.booking_requests SET status=CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,resolved_at=now() WHERE id=r.id;
 IF p_accept THEN
 INSERT INTO public.lessons(student_id,starts_at,duration_min,topic,price_cents) VALUES(r.student_id,s.starts_at,s.duration_min,'Lekcja angielskiego',s.price_cents) RETURNING id INTO lesson;
 UPDATE public.booking_requests SET lesson_id=lesson WHERE id=r.id;
 END IF;
END $$;
CREATE OR REPLACE FUNCTION public.cancel_booking(p_request_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Zaloguj się'; END IF;
 PERFORM pg_advisory_xact_lock(918273);
 UPDATE public.booking_requests SET status='cancelled',resolved_at=now() WHERE id=p_request_id AND student_id=auth.uid() AND status='pending';
 IF NOT FOUND THEN RAISE EXCEPTION 'Nie można wycofać tej prośby'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.create_lesson_series(p_student_id uuid,p_start timestamp,p_duration integer,p_count integer,p_price_cents integer,p_topic text,p_meet_url text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE series uuid:=gen_random_uuid(); i integer; start_time timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'tutor') THEN RAISE EXCEPTION 'Tylko korepetytor może tworzyć lekcje'; END IF;
 IF NOT public.has_role(p_student_id,'student') THEN RAISE EXCEPTION 'Wybierz ucznia'; END IF;
 IF p_count NOT BETWEEN 1 AND 52 OR p_duration NOT BETWEEN 15 AND 240 OR p_price_cents NOT BETWEEN 0 AND 10000000 THEN RAISE EXCEPTION 'Nieprawidłowe dane serii'; END IF;
 PERFORM pg_advisory_xact_lock(918273);
 FOR i IN 0..p_count-1 LOOP
 start_time:=(p_start + make_interval(weeks=>i)) AT TIME ZONE 'Europe/Warsaw';
 IF start_time<=now() THEN RAISE EXCEPTION 'Wybierz przyszły termin'; END IF;
 INSERT INTO public.lessons(student_id,starts_at,duration_min,topic,series_id,price_cents,meet_url) VALUES(p_student_id,start_time,p_duration,coalesce(p_topic,''),CASE WHEN p_count>1 THEN series ELSE NULL END,p_price_cents,p_meet_url);
 END LOOP;
 RETURN series;
END $$;
CREATE OR REPLACE FUNCTION public.billing_summary() RETURNS TABLE(student_id uuid,total_cents bigint,paid_cents bigint,unpaid_cents bigint,unpriced_count bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT l.student_id,coalesce(sum(l.price_cents),0),coalesce(sum(l.price_cents) FILTER(WHERE l.paid_at IS NOT NULL),0),coalesce(sum(l.price_cents) FILTER(WHERE l.paid_at IS NULL),0),count(*) FILTER(WHERE l.price_cents IS NULL) FROM public.lessons l WHERE l.cancelled_at IS NULL AND auth.uid() IS NOT NULL AND (l.student_id=auth.uid() OR public.has_role(auth.uid(),'tutor')) GROUP BY l.student_id;
$$;
REVOKE ALL ON FUNCTION public.list_open_slots(),public.request_lesson(uuid),public.review_booking(uuid,boolean),public.cancel_booking(uuid),public.create_lesson_series(uuid,timestamp,integer,integer,integer,text,text),public.billing_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_open_slots(),public.request_lesson(uuid),public.review_booking(uuid,boolean),public.cancel_booking(uuid),public.create_lesson_series(uuid,timestamp,integer,integer,integer,text,text),public.billing_summary() TO authenticated;
REVOKE ALL ON FUNCTION public.guard_lesson_schedule(),public.guard_availability_slot() FROM PUBLIC,anon,authenticated;