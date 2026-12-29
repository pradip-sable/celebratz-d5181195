REVOKE SELECT ON TABLE public.requests FROM authenticated;
REVOKE SELECT (phone_snapshot) ON public.requests FROM authenticated;

GRANT SELECT (
  id,
  listing_id,
  customer_id,
  vendor_id,
  kind,
  event_date,
  visit_date,
  visit_time,
  message,
  guest_count,
  status,
  consent_at,
  created_at,
  updated_at,
  package_id,
  selected_tier_id,
  event_type,
  guest_name
) ON public.requests TO authenticated;

CREATE OR REPLACE FUNCTION public.get_request_phone_snapshots(_request_ids uuid[])
RETURNS TABLE(request_id uuid, phone_snapshot text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  RETURN QUERY
  SELECT r.id, r.phone_snapshot
  FROM public.requests AS r
  WHERE r.id = ANY(COALESCE(_request_ids, '{}'::uuid[]))
    AND (
      public.is_privileged_caller()
      OR r.customer_id = auth.uid()
      OR (
        r.status = 'accepted'::public.request_status
        AND EXISTS (
          SELECT 1
          FROM public.vendors AS v
          WHERE v.id = r.vendor_id
            AND v.owner_id = auth.uid()
        )
      )
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_request_phone_snapshots(uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.get_request_phone_snapshots(uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.get_request_phone_snapshots(uuid[]) TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';