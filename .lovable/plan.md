# Set a shared test password for the three demo accounts

## Findings
- The three demo accounts (demo.customer / demo.vendor / demo.admin @celebratz.test) were created by the original seed data without any password, so there is no existing password to share and they cannot sign in today.
- Stored passwords can never be read back in any case — they are kept only in scrambled (hashed) form.
- The sign-in window now uses normal email + password sign-in.

## Steps
1. Set the password `Admin@123` on all three demo accounts using the sign-in system's official admin action (server-side, one-off), not by editing account rows by hand. Also make sure each account is marked email-confirmed so sign-in is not blocked.
2. Confirm each account keeps its role: customer, vendor (owner of the demo vendor businesses), admin.
3. Test: sign in as each of the three accounts in the preview and check they land on the right dashboard.

## Result
| Email | Password | Role |
|---|---|---|
| demo.customer@celebratz.test | Admin@123 | Customer |
| demo.vendor@celebratz.test | Admin@123 | Vendor |
| demo.admin@celebratz.test | Admin@123 | Admin |

## Technical details
- Use `auth.admin.updateUserById(id, { password, email_confirm: true })` with the service-role client in a temporary server-only script/function, then remove it. If the seeded users lack an `auth.identities` email row and sign-in still fails, recreate them via `auth.admin.createUser` keeping the same ids (11111111…, 22222222…, 33333333…) so existing vendor/listing/request links stay intact.
- No schema or UI changes.

## Note
`Admin@123` is a weak shared password. It is fine for testing, but these demo accounts should be removed or given strong passwords before launch, since the preview and the live app share one backend.
