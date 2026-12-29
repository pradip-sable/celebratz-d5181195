import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";

const requestSchema = z
  .object({
    listingId: z.string().uuid().optional(),
    packageId: z.string().uuid().optional(),
    selectedTierId: z.string().uuid().optional(),
    kind: z.enum(["booking_request", "enquiry"]),
    eventType: z.enum(["Wedding", "Reception", "Birthday", "Engagement", "Naming Ceremony", "Corporate"]).optional(),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // YYYY-MM-DD
    visitDate: z.string().optional(),
    visitTime: z.string().optional(),
    message: z.string().max(1000).optional(),
    guestCount: z.coerce.number().int().positive().optional(),
    customerName: z.string().min(1).max(100),
    customerPhone: z.string().min(10).max(20),
    customerPhoneConfirm: z.string().min(10).max(20),
  })
  .refine((d) => Boolean(d.listingId) !== Boolean(d.packageId), {
    message: "A request must target exactly one listing or one package",
  })
  .refine((d) => !d.selectedTierId || Boolean(d.listingId), {
    message: "A package tier can only be selected on a single-listing request",
  });

type RequestInput = z.infer<typeof requestSchema>;

function publicClient() {
  return createClient<Database>(
    process.env["SUPABASE_URL"]!,
    process.env["SUPABASE_PUBLISHABLE_KEY"]!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}

function buildRow(
  data: RequestInput,
  target: { listingId: string | null; packageId: string | null; vendorId: string },
  customerId: string | null,
) {
  return {
    listing_id: target.listingId,
    package_id: target.packageId,
    selected_tier_id: target.listingId ? data.selectedTierId ?? null : null,
    vendor_id: target.vendorId,
    customer_id: customerId,
    kind: data.kind,
    event_type: data.eventType ?? null,
    event_date: data.eventDate,
    visit_date: data.visitDate || null,
    visit_time: data.visitTime || null,
    message: data.message || null,
    guest_count: data.guestCount ?? null,
    consent_at: new Date().toISOString(),
    phone_snapshot: data.customerPhone,
  };
}

type AnySupabase = ReturnType<typeof publicClient>;

/** Resolves the request target (a live listing or a live package) to its vendor. */
async function resolveTarget(supabase: AnySupabase, data: RequestInput) {
  if (data.listingId) {
    const { data: listing, error } = await supabase
      .from("listings")
      .select("id, vendor_id")
      .eq("id", data.listingId)
      .eq("status", "live")
      .single();
    if (error || !listing) throw new Error("Listing not found");

    if (data.selectedTierId) {
      const { data: tier } = await supabase
        .from("listing_tiers")
        .select("id")
        .eq("id", data.selectedTierId)
        .eq("listing_id", listing.id)
        .eq("is_active", true)
        .maybeSingle();
      if (!tier) throw new Error("Selected package tier is no longer available");
    }

    return { listingId: listing.id, packageId: null, vendorId: listing.vendor_id };
  }

  const { data: pkg, error } = await supabase
    .from("packages")
    .select("id, vendor_id")
    .eq("id", data.packageId!)
    .eq("status", "live")
    .single();
  if (error || !pkg) throw new Error("Package not found");
  return { listingId: null, packageId: pkg.id, vendorId: pkg.vendor_id };
}

/** Public: summary of what a request is for — a listing (with its Package Tiers) or a package. */
export const getRequestTarget = createServerFn({ method: "GET" })
  .inputValidator((data) =>
    z
      .object({ listingId: z.string().uuid().optional(), packageId: z.string().uuid().optional() })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const supabase = publicClient();

    if (data.listingId) {
      const { data: listing, error } = await supabase
        .from("listings")
        .select(
          "id, title, slug, price_from, price_unit, categories(name), areas(name), listing_tiers(id, name, description, price, features, is_active, sort_order)",
        )
        .eq("id", data.listingId)
        .eq("status", "live")
        .maybeSingle();
      if (error) throw error;
      if (!listing) return null;
      return { type: "listing" as const, listing };
    }

    if (data.packageId) {
      const { data: pkg, error } = await supabase
        .from("packages")
        .select(
          "id, name, slug, discount_type, discount_value, package_listings(listing:listings(id, title, price_from, price_unit, status, categories(name), listing_tiers(id, price, is_active)))",
        )
        .eq("id", data.packageId)
        .eq("status", "live")
        .maybeSingle();
      if (error) throw error;
      if (!pkg) return null;
      const components = (pkg.package_listings ?? [])
        .map((pl: any) => pl.listing)
        .filter((l: any) => l && l.status === "live");
      return { type: "package" as const, pkg: { ...pkg, components } };
    }

    return null;
  });


export const submitRequest = createServerFn({ method: "POST" })
  .inputValidator((data) => requestSchema.parse(data))
  .handler(async ({ data }) => {
    if (data.customerPhone !== data.customerPhoneConfirm) {
      throw new Error("Phone numbers do not match");
    }

    const supabase = publicClient();
    const { error } = await supabase.rpc("submit_guest_request", {
      _request: {
        listing_id: data.listingId ?? null,
        package_id: data.packageId ?? null,
        selected_tier_id: data.selectedTierId ?? null,
        guest_name: data.customerName,
        phone_snapshot: data.customerPhone,
        kind: data.kind,
        event_type: data.eventType ?? null,
        event_date: data.eventDate,
        visit_date: data.visitDate || null,
        visit_time: data.visitTime || null,
        message: data.message || null,
        guest_count: data.guestCount ?? null,
      },
    });
    if (error) throw error;
    return { ok: true };
  });

/** Signed-in submission — links the request to the customer and saves their phone on the profile. */
export const submitRequestAsUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => requestSchema.parse(data))
  .handler(async ({ data, context }) => {
    if (data.customerPhone !== data.customerPhoneConfirm) {
      throw new Error("Phone numbers do not match");
    }

    const target = await resolveTarget(context.supabase as unknown as AnySupabase, data);

    const { error } = await context.supabase
      .from("requests")
      .insert(buildRow(data, target, context.userId));
    if (error) throw error;


    const { data: profile } = await context.supabase
      .from("profiles")
      .select("full_name, phone")
      .eq("id", context.userId)
      .maybeSingle();

    if (profile) {
      const updates: { phone?: string; full_name?: string } = {};
      if (profile.phone === null || profile.phone === "") updates.phone = data.customerPhone;
      if (profile.full_name === null || profile.full_name === "") updates.full_name = data.customerName;
      if (Object.keys(updates).length > 0) {
        await context.supabase.from("profiles").update(updates).eq("id", context.userId);
      }
    }

    return { ok: true };
  });
