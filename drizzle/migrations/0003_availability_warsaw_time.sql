CREATE OR REPLACE FUNCTION public.add_availability_slot(p_start timestamp,p_duration integer,p_price_cents integer) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'tutor') THEN RAISE EXCEPTION 'Tylko korepetytor może udostępniać terminy'; END IF;
 IF p_start IS NULL OR p_duration IS NULL OR p_price_cents IS NULL THEN RAISE EXCEPTION 'Uzupełnij termin, czas i cenę'; END IF;
 INSERT INTO public.availability_slots(starts_at,duration_min,price_cents) VALUES(p_start AT TIME ZONE 'Europe/Warsaw',p_duration,p_price_cents) RETURNING id INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.add_availability_slot(timestamp,integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.add_availability_slot(timestamp,integer,integer) TO authenticated;