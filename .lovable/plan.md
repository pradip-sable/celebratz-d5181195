# Vendor 24-Hour Edit Lock

Add a backend lock that limits listing content/tier edits and package edits to once every 24 hours, while allowing immediate edits for rejected items.

## Implementation
- Add the next database migration with nullable edit timestamps, extend both moderation guards without changing existing behavior, and add an owner-verified, atomic `consume_edit_slot` function with authenticated/service-role execution grants.
- Call the lock function in `updateListing` and `updatePackage` after ownership checks and before writes; surface the exact `EDIT_LOCKED` timestamp message.
- Return `last_edited_at` from vendor dashboard/edit reads and package list/edit reads.
- Add `getEditLockStatus` in pricing helpers and a focused unit test; regenerate generated database types.

## Technical details
- Keep creation, status changes, availability, photo writes, and admin actions outside the lock.
- Do not modify routes or components.
