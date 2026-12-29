# Task roadmap

- [x] Add a validated guest-enquiry submission path and guest names without new anonymous table access.
- [x] Update vendor lead names and add backend validation tests.
- [x] Verify anonymous API and logged-out form success, tampered/invalid submissions, and direct-insert denial; remove test enquiries.
- [x] Enforce approved constants: 10/hour, 20/day, and 10-minute duplicate block; verify boundaries and concurrent submissions.

- [x] Protect request phone snapshots with column privileges and an authorized lookup.
- [x] Update customer, vendor, admin, and dashboard request reads and their tests.
- [x] Verify direct API phone denial, accepted-vendor access, customer/admin access, and guest submission.
