# Task roadmap

- [x] Add listing rejection reason and category pricing-unit defaults in the next database migration; preserve the current listing moderation guard behavior.
- [x] Update admin listing moderation and overview results, plus vendor dashboard and edit listing selects.
- [x] Regenerate database types and verify applied schema, build output, and final file scope.
- [x] Add the approved-only `vendors_public` view with limited fields and read grants.
- [x] Switch public listing and package reads to the view without changing response shapes.
- [x] Regenerate Supabase types and verify the view exists.
- [x] Check access grants, build output, and final file scope; commit the changes.
- [x] Add the vendor listing/package 24-hour edit lock and preserve current moderation guard behavior.
- [x] Enforce the lock before vendor listing/package writes and expose edit timestamps in requested reads.
- [x] Add and test the shared edit-lock status helper, regenerate types, and verify database/build results.
- [x] Allow the edit-slot function to set its own vendor-protected timestamp while keeping direct vendor timestamp writes blocked.
- [x] Preserve the lock result and verify authenticated first-save success, second-save `EDIT_LOCKED`, and direct PostgREST timestamp-write protection.