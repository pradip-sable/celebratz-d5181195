ALTER TABLE public.listings
  ADD COLUMN rejection_reason text,
  ADD CONSTRAINT listings_rejection_reason_length_check
    CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 500);

ALTER TABLE public.categories
  ADD COLUMN default_pricing_unit public.price_unit NOT NULL DEFAULT 'per_event';

UPDATE public.categories
SET default_pricing_unit = CASE slug
  WHEN 'venues' THEN 'per_day'::public.price_unit
  WHEN 'photography' THEN 'per_day'::public.price_unit
  WHEN 'catering' THEN 'per_plate'::public.price_unit
  WHEN 'decoration' THEN 'per_event'::public.price_unit
  WHEN 'dj-music' THEN 'per_event'::public.price_unit
  WHEN 'pandit' THEN 'per_event'::public.price_unit
  ELSE default_pricing_unit
END
WHERE slug IN ('venues', 'photography', 'catering', 'decoration', 'dj-music', 'pandit');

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

  IF TG_OP = 'INSERT' THEN
    NEW.rejection_reason := NULL;
    IF NEW.status NOT IN ('draft'::public.listing_status, 'pending'::public.listing_status) THEN
      RAISE EXCEPTION 'Non-admin listings must be created as draft or pending';
    END IF;
    NEW.rating_avg := 0;
    NEW.review_count := 0;
  ELSE
    NEW.rejection_reason := OLD.rejection_reason;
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