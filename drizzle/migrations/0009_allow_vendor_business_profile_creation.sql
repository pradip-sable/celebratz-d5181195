DROP POLICY "Admins can manage vendors" ON public.vendors;

ALTER POLICY "Vendors can update own record" ON public.vendors
  USING (
    owner_id = (select auth.uid())
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  )
  WITH CHECK (
    owner_id = (select auth.uid())
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  );

CREATE POLICY "Vendors and admins can create vendor records"
  ON public.vendors
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (
      owner_id = (select auth.uid())
      AND (select public.has_role((select auth.uid()), 'vendor'::public.app_role))
    )
    OR (select public.has_role((select auth.uid()), 'admin'::public.app_role))
  );

CREATE POLICY "Admins can delete vendor records"
  ON public.vendors
  FOR DELETE
  TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));