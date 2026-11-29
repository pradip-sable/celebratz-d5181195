CREATE VIEW public.vendors_public AS
SELECT id, business_name, about
FROM public.vendors
WHERE status = 'approved';

REVOKE ALL ON TABLE public.vendors_public FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.vendors_public TO anon, authenticated, service_role;