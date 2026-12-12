CREATE TABLE public.platform_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz DEFAULT now(), updated_by uuid);
REVOKE ALL ON public.platform_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.platform_settings TO authenticated;
GRANT ALL ON public.platform_settings TO service_role;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated users can read platform settings" ON public.platform_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "Admins can insert platform settings" ON public.platform_settings FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins can update platform settings" ON public.platform_settings FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin'))) WITH CHECK ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins can delete platform settings" ON public.platform_settings FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()), 'admin')));
INSERT INTO public.platform_settings (key, value) VALUES ('edit_restriction_enabled', 'true'::jsonb);
CREATE OR REPLACE FUNCTION public.consume_edit_slot(_kind text, _id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
  v_last_edited_at timestamptz;
  v_enabled boolean;
BEGIN
  IF _kind IS NULL OR _kind NOT IN ('listing', 'package') THEN
    RAISE EXCEPTION 'Edit slot kind must be listing or package';
  END IF;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  SELECT value IS DISTINCT FROM 'false'::jsonb INTO v_enabled
    FROM public.platform_settings WHERE key = 'edit_restriction_enabled';
  v_enabled := COALESCE(v_enabled, true);
  IF _kind = 'listing' THEN
    PERFORM set_config('app.edit_slot_write', 'on', true);
    UPDATE public.listings AS l
       SET last_edited_at = now()
     WHERE l.id = _id
       AND EXISTS (
         SELECT 1 FROM public.vendors AS v
          WHERE v.id = l.vendor_id AND v.owner_id = auth.uid()
       )
       AND (
         NOT v_enabled
         OR l.status = 'rejected'::public.listing_status
         OR l.last_edited_at IS NULL
         OR now() >= l.last_edited_at + interval '24 hours'
       )
    RETURNING jsonb_build_object('allowed', true, 'next_edit_at', l.last_edited_at + interval '24 hours')
         INTO v_result;
    PERFORM set_config('app.edit_slot_write', 'off', true);
    IF v_result IS NOT NULL THEN RETURN v_result; END IF;
    SELECT l.last_edited_at INTO v_last_edited_at
      FROM public.listings AS l
     WHERE l.id = _id
       AND EXISTS (SELECT 1 FROM public.vendors AS v WHERE v.id = l.vendor_id AND v.owner_id = auth.uid());
    IF NOT FOUND THEN RAISE EXCEPTION 'You can only edit your own listing'; END IF;
    RETURN jsonb_build_object('allowed', false, 'next_edit_at', v_last_edited_at + interval '24 hours');
  END IF;
  PERFORM set_config('app.edit_slot_write', 'on', true);
  UPDATE public.packages AS p
     SET last_edited_at = now()
   WHERE p.id = _id
     AND EXISTS (SELECT 1 FROM public.vendors AS v WHERE v.id = p.vendor_id AND v.owner_id = auth.uid())
     AND (
       NOT v_enabled
       OR p.status = 'rejected'::public.listing_status
       OR p.last_edited_at IS NULL
       OR now() >= p.last_edited_at + interval '24 hours'
     )
  RETURNING jsonb_build_object('allowed', true, 'next_edit_at', p.last_edited_at + interval '24 hours') INTO v_result;
  PERFORM set_config('app.edit_slot_write', 'off', true);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  SELECT p.last_edited_at INTO v_last_edited_at
    FROM public.packages AS p
   WHERE p.id = _id
     AND EXISTS (SELECT 1 FROM public.vendors AS v WHERE v.id = p.vendor_id AND v.owner_id = auth.uid());
  IF NOT FOUND THEN RAISE EXCEPTION 'You can only edit your own package'; END IF;
  RETURN jsonb_build_object('allowed', false, 'next_edit_at', v_last_edited_at + interval '24 hours');
END;
$function$;
REVOKE ALL ON FUNCTION public.consume_edit_slot(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_edit_slot(text, uuid) TO authenticated, service_role;