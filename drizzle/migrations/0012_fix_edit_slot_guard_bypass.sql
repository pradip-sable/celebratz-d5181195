CREATE OR REPLACE FUNCTION public.consume_edit_slot(_kind text, _id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  v_result jsonb;
  v_last_edited_at timestamptz;
BEGIN
  IF _kind IS NULL OR _kind NOT IN ('listing', 'package') THEN
    RAISE EXCEPTION 'Edit slot kind must be listing or package';
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF _kind = 'listing' THEN
    PERFORM set_config('app.edit_slot_write', 'on', true);
    UPDATE public.listings AS l
       SET last_edited_at = now()
     WHERE l.id = _id
       AND EXISTS (
         SELECT 1
           FROM public.vendors AS v
          WHERE v.id = l.vendor_id
            AND v.owner_id = auth.uid()
       )
       AND (
         l.status = 'rejected'::public.listing_status
         OR l.last_edited_at IS NULL
         OR now() >= l.last_edited_at + interval '24 hours'
       )
    RETURNING jsonb_build_object('allowed', true, 'next_edit_at', l.last_edited_at + interval '24 hours')
         INTO v_result;
    PERFORM set_config('app.edit_slot_write', 'off', true);

    IF FOUND THEN
      RETURN v_result;
    END IF;

    SELECT l.last_edited_at
      INTO v_last_edited_at
      FROM public.listings AS l
     WHERE l.id = _id
       AND EXISTS (
         SELECT 1
           FROM public.vendors AS v
          WHERE v.id = l.vendor_id
            AND v.owner_id = auth.uid()
       );

    IF NOT FOUND THEN
      RAISE EXCEPTION 'You can only edit your own listing';
    END IF;

    RETURN jsonb_build_object('allowed', false, 'next_edit_at', v_last_edited_at + interval '24 hours');
  END IF;

  PERFORM set_config('app.edit_slot_write', 'on', true);
  UPDATE public.packages AS p
     SET last_edited_at = now()
   WHERE p.id = _id
     AND EXISTS (
       SELECT 1
         FROM public.vendors AS v
        WHERE v.id = p.vendor_id
          AND v.owner_id = auth.uid()
     )
     AND (
       p.status = 'rejected'::public.listing_status
       OR p.last_edited_at IS NULL
       OR now() >= p.last_edited_at + interval '24 hours'
     )
  RETURNING jsonb_build_object('allowed', true, 'next_edit_at', p.last_edited_at + interval '24 hours')
       INTO v_result;
  PERFORM set_config('app.edit_slot_write', 'off', true);

  IF FOUND THEN
    RETURN v_result;
  END IF;

  SELECT p.last_edited_at
    INTO v_last_edited_at
    FROM public.packages AS p
   WHERE p.id = _id
     AND EXISTS (
       SELECT 1
         FROM public.vendors AS v
        WHERE v.id = p.vendor_id
          AND v.owner_id = auth.uid()
     );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'You can only edit your own package';
  END IF;

  RETURN jsonb_build_object('allowed', false, 'next_edit_at', v_last_edited_at + interval '24 hours');
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_listing_moderation_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF public.is_privileged_caller() THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.edit_slot_write', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.rejection_reason := NULL;
    NEW.last_edited_at := NULL;
    IF NEW.status NOT IN ('draft'::public.listing_status, 'pending'::public.listing_status) THEN
      RAISE EXCEPTION 'Non-admin listings must be created as draft or pending';
    END IF;
    NEW.rating_avg := 0;
    NEW.review_count := 0;
  ELSE
    NEW.rejection_reason := OLD.rejection_reason;
    NEW.last_edited_at := OLD.last_edited_at;
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NEW.status NOT IN ('draft'::public.listing_status, 'pending'::public.listing_status, 'paused'::public.listing_status) THEN
      RAISE EXCEPTION 'Non-admin listings cannot be set to live or rejected';
    END IF;

    IF pg_trigger_depth() <= 1 THEN
      NEW.rating_avg := OLD.rating_avg;
      NEW.review_count := OLD.review_count;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_package_moderation_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF public.is_privileged_caller() THEN
    RETURN NEW;
  END IF;

  IF current_setting('app.edit_slot_write', true) = 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status NOT IN ('draft'::public.listing_status, 'pending'::public.listing_status) THEN
      RAISE EXCEPTION 'Non-admin packages must be created as draft or pending';
    END IF;
    NEW.rejection_reason := NULL;
    NEW.last_edited_at := NULL;
  ELSE
    IF NEW.status IS DISTINCT FROM OLD.status
       AND NEW.status NOT IN ('draft'::public.listing_status, 'pending'::public.listing_status, 'paused'::public.listing_status) THEN
      RAISE EXCEPTION 'Non-admin packages cannot be set to live or rejected';
    END IF;
    NEW.rejection_reason := OLD.rejection_reason;
    NEW.last_edited_at := OLD.last_edited_at;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.consume_edit_slot(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.consume_edit_slot(text, uuid) TO authenticated, service_role;