CREATE OR REPLACE FUNCTION public.list_booking_requests() RETURNS TABLE(id uuid, student_id uuid, status text, starts_at timestamptz, duration_min integer, price_cents integer, created_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT r.id,r.student_id,r.status,s.starts_at,s.duration_min,s.price_cents,r.created_at FROM public.booking_requests r JOIN public.availability_slots s ON s.id=r.slot_id WHERE auth.uid() IS NOT NULL AND (r.student_id=auth.uid() OR public.has_role(auth.uid(),'tutor')) ORDER BY (r.status='pending') DESC,r.created_at DESC,r.id LIMIT 300;
$$;
REVOKE ALL ON FUNCTION public.list_booking_requests() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_booking_requests() TO authenticated;