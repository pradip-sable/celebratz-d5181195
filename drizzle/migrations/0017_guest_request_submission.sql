ALTER TABLE public.requests ADD COLUMN guest_name text;
ALTER TABLE public.requests ADD CONSTRAINT requests_guest_name_length CHECK (guest_name IS NULL OR char_length(guest_name) <= 100);
ALTER TABLE public.requests ADD CONSTRAINT requests_guest_name_required CHECK (customer_id IS NOT NULL OR (guest_name IS NOT NULL AND btrim(guest_name) <> ''));
CREATE OR REPLACE FUNCTION public.submit_guest_request(_request jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
 v_listing uuid := nullif(_request->>'listing_id', '')::uuid;
 v_package uuid := nullif(_request->>'package_id', '')::uuid;
 v_tier uuid := nullif(_request->>'selected_tier_id', '')::uuid;
 v_vendor uuid;
 v_name text := btrim(_request->>'guest_name');
 v_phone text := _request->>'phone_snapshot';
 v_date date;
BEGIN
 IF v_name IS NULL OR v_name = '' OR char_length(v_name) > 100 THEN RAISE EXCEPTION 'Guest name is required and must be at most 100 characters'; END IF;
 IF v_phone IS NULL OR v_phone !~ '^[0-9]{10,20}$' THEN RAISE EXCEPTION 'Phone number must contain 10 to 20 digits'; END IF;
 IF (v_listing IS NULL) = (v_package IS NULL) THEN RAISE EXCEPTION 'A request must target exactly one listing or package'; END IF;
 IF coalesce(_request->>'kind', '') NOT IN ('booking_request', 'enquiry') THEN RAISE EXCEPTION 'Invalid request kind'; END IF;
 IF coalesce(_request->>'event_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Event date must use YYYY-MM-DD'; END IF;
 v_date := (_request->>'event_date')::date;
 IF _request->>'event_type' IS NOT NULL AND _request->>'event_type' NOT IN ('Wedding', 'Reception', 'Birthday', 'Engagement', 'Naming Ceremony', 'Corporate') THEN RAISE EXCEPTION 'Invalid event type'; END IF;
 IF char_length(coalesce(_request->>'message', '')) > 1000 THEN RAISE EXCEPTION 'Message must be at most 1000 characters'; END IF;
 IF _request->>'guest_count' IS NOT NULL AND (_request->>'guest_count')::integer <= 0 THEN RAISE EXCEPTION 'Guest count must be positive'; END IF;
 IF v_listing IS NOT NULL THEN SELECT vendor_id INTO v_vendor FROM public.listings WHERE id = v_listing AND status = 'live' FOR SHARE;
 ELSE SELECT vendor_id INTO v_vendor FROM public.packages WHERE id = v_package AND status = 'live' FOR SHARE; END IF;
 IF v_vendor IS NULL THEN RAISE EXCEPTION 'Listing or package is not live or was not found'; END IF;
 IF _request->>'vendor_id' IS NOT NULL AND (_request->>'vendor_id')::uuid IS DISTINCT FROM v_vendor THEN RAISE EXCEPTION 'Request vendor does not own the selected target'; END IF;
 IF v_tier IS NOT NULL THEN
  IF v_listing IS NULL THEN RAISE EXCEPTION 'A package tier requires a listing'; END IF;
  PERFORM 1 FROM public.listing_tiers WHERE id = v_tier AND listing_id = v_listing AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Selected package tier is no longer available or does not belong to this listing'; END IF;
 END IF;
 INSERT INTO public.requests (listing_id, package_id, selected_tier_id, vendor_id, customer_id, guest_name, phone_snapshot, kind, event_type, event_date, visit_date, visit_time, message, guest_count, consent_at, status)
 VALUES (v_listing, v_package, v_tier, v_vendor, NULL, v_name, v_phone, (_request->>'kind')::public.request_kind, _request->>'event_type', v_date, nullif(_request->>'visit_date', '')::date, nullif(_request->>'visit_time', '')::time, _request->>'message', (_request->>'guest_count')::integer, now(), 'new');
 RETURN jsonb_build_object('ok', true);
END; $$;
REVOKE ALL ON FUNCTION public.submit_guest_request(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_guest_request(jsonb) TO anon, authenticated;