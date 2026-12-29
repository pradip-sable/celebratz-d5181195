<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->
## Project Context for Coding Agents

Celebratz is a discovery/lead-gen marketplace for celebration venues & services
(Pune-first, India). Users search and enquire; vendors follow up off-platform.
No in-app payments in Phase 1.

### Stack
React + TypeScript + Tailwind CSS v4 + shadcn/ui (Radix primitives) +
TanStack Router/Query + Supabase (via Lovable Cloud).

### Scope boundary — READ BEFORE EDITING
This repo is worked on by two separate tracks that must not overlap in the same
session:
- **UI work (this agent's job)**: components, routes, hooks, client-side
  presentation logic. Safe to edit freely.
- **Backend work (Lovable's job only)**: `supabase/migrations/`, RLS policies,
  edge functions, auth/OTP config, anything under `src/lib/*.functions.ts`
  that touches schema shape. DO NOT modify these unless explicitly instructed
  in the task — even if a UI change seems to require a backend tweak, flag it
  instead of making it, so it can be routed through Lovable.

### Backend conventions already in place (read, don't reinvent)
- Server functions live in `src/lib/*.functions.ts`: `listings.functions.ts`,
  `packages.functions.ts`, `requests.functions.ts`, `vendor.functions.ts`,
  `dashboard.functions.ts`, `admin.functions.ts`, `pricing.ts`.
- Package/listing prices are NEVER stored statically — always computed at read
  time via `computePackagePrice()` / `effectiveListingPrice()` in `pricing.ts`.
  Reuse these functions; don't recompute pricing logic inline in components.
- `requests` table fields: `kind` ('booking_request'|'enquiry'), exactly one
  of `listingId`/`packageId`, `selectedTierId` (only valid with `listingId`),
  `customerPhoneConfirm` required alongside `customerPhone`.
- Database moderation guards use `public.is_privileged_caller()` for consistent
  admin/service-role checks; request-row integrity and status-only updates are
  enforced by a trigger on `public.requests`.
- Public listing/package reads use the approved-only `vendors_public` view for
  non-contact vendor details, avoiding the protected `vendors` table.
- Public detail availability uses inclusive UTC dates through the end of month +12 and per-listing limits above the bounded date count, so future bookings are not omitted.
- Platform edit restrictions use authenticated settings reads and admin-only writes in `settings.functions.ts`; `consume_edit_slot` remains the owner-checked timestamp authority even when restrictions are disabled.
- Guest requests use the validated `submit_guest_request` RPC, with per-phone transaction locking and limit constants; never replace it with an anonymous table insert, which cannot pass request RLS.
- Request phone snapshots are excluded from authenticated table reads; use `get_request_phone_snapshots()` for accepted vendors, the owning customer, or admins so direct API reads cannot bypass the gate.

### Design system — use existing tokens, don't hardcode
Colors are semantic CSS variables in the global stylesheet (`bg-primary`,
`bg-teal`, `bg-gold`, `bg-blush`, `bg-cream`, `bg-rose`, etc.). Never introduce
raw Tailwind palette classes (`bg-teal-950`, `bg-rose-900`) for brand/theme
styling. Exception: fixed category-identity colors (photography=sky,
DJ/Music=purple, catering=emerald, decoration=rose, pandit/priest=orange) stay
as literal classes — they represent content type, not brand theme.

### Sync rule
Never edit a file here in Lovable's web editor and via this agent in the same
work session — pick one direction per session to avoid merge conflicts. Push
only to `main` (Lovable only syncs from `main`).

### Scope guardrail — no multi-city features
Celebratz Phase 1 is Pune-only, with no exceptions. Never add city switchers,
city search, "expanding to other cities" messaging, or any multi-city UI —
even if it seems like a natural or expected feature to include. This has been
caught and removed twice already (an admin expansion roadmap, and a city
selector modal) — treat any urge to add city-switching functionality as a
signal to stop and ask first, not build it.

### Visual fidelity when porting a screen from AI Studio
When a task references an AI Studio component as the source/reference file,
match it exactly across ALL CSS properties, not just colors:
- **Non-color properties**: padding, margin, gap, width/height, flex/grid
  layout, border-radius, border-width, box-shadow, font-size, font-weight,
  line-height, letter-spacing, and responsive breakpoint behavior (sm/md/lg)
  — match these directly from the reference file.
- **Colors**: follow the semantic-token rule above, not the reference file's
  literal classes — colors are the one property that gets translated to this
  repo's tokens, not copied verbatim. Before using any raw color for a status/state 
  indicator (live, pending, success, warning, error, booked, available), check whether 
  --success, --warning, or --destructive already covers it in styles.css — these are 
  established tokens, reuse them rather than introducing a new raw Tailwind color for 
  what is fundamentally the same "good/caution/bad" signal.
- **Fonts**: match which elements use font-serif vs font-brand (or any other
  font utility) exactly as the reference file does, element by element — do
  not assume a heading should get the brand font just because it's a heading.
  Agrandir Grand (font-brand) applies only to the brand wordmark/logo, nowhere
  else, regardless of what element type is being styled.
- **Completeness check**: after building the component, do a final pass
  confirming no element from the reference (button, icon, badge, label, link,
  modal) was missed or silently dropped.
- If a required Tailwind utility, spacing token, or CSS variable doesn't exist
  yet in this repo, add it — don't approximate with the nearest available
  class.

### Reference doc
See `celebratz-lovable-port-checklist.md` (if present in repo root, or ask
Pradip) for known gaps between the AI Studio prototype and this codebase's
actual schema before porting any package/tier/pricing-related screen.
