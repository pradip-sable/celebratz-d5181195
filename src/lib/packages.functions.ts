import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { derivePackageAvailability, effectiveListingPrice, formatInr } from "@/lib/pricing";
import type { Database } from "@/integrations/supabase/types";


function publicClient() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  return createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const COMPONENT_SELECT = `
  listing_id,
  listing:listings(
    id, title, slug, status, price_from, price_unit, rating_avg, review_count, availability_updated_at,
    categories(name, slug),
    areas(name, slug),
    listing_media(storage_path, position),
    listing_tiers(id, name, price, is_active)
  )
`;

const COMPONENT_WITH_EVENT_TYPES_SELECT = `
  listing_id,
  listing:listings(
    id, title, slug, status, price_from, price_unit, rating_avg, review_count, availability_updated_at,
    categories(name, slug),
    areas(name, slug),
    listing_media(storage_path, position),
    listing_tiers(id, name, price, is_active),
    listing_event_types(event_types(slug))
  )
`;

type PublicVendorRow = { id: string | null; business_name: string | null; about: string | null };
type PublicVendor = { id: string; business_name: string; about: string | null };

function toPublicVendor(row: PublicVendorRow | null | undefined): PublicVendor | null {
  if (row?.id == null || row.business_name == null) return null;
  return { id: row.id, business_name: row.business_name, about: row.about };
}

function mapPublicVendors(rows: PublicVendorRow[] | null | undefined) {
  const vendors = new Map<string, PublicVendor>();
  for (const row of rows ?? []) {
    const vendor = toPublicVendor(row);
    if (vendor) vendors.set(vendor.id, vendor);
  }
  return vendors;
}

/** Public: all live packages with their live components. */
export const listPackages = createServerFn({ method: "GET" }).handler(async () => {
  const supabase = publicClient();
  const { data, error } = await supabase
    .from("packages")
    .select(
      `id, name, slug, description, cover_image, discount_type, discount_value, created_at,
       vendor_id,
       package_listings(${COMPONENT_WITH_EVENT_TYPES_SELECT})`,
    )
    .eq("status", "live")
    .order("created_at", { ascending: false });
  if (error) throw error;

  const vendorIds = [...new Set((data ?? []).map((pkg) => pkg.vendor_id))];
  let vendorsById = new Map<string, PublicVendor>();
  if (vendorIds.length > 0) {
    const { data: vendorRows, error: vendorError } = await supabase
      .from("vendors_public")
      .select("id, business_name, about")
      .in("id", vendorIds);
    if (vendorError) throw vendorError;
    vendorsById = mapPublicVendors(vendorRows);
  }

  return (data ?? [])
    .map((pkg) => {
      const { vendor_id: vendorId, package_listings: packageListings, ...packageData } = pkg;
      const listingsWithEventTypes = (packageListings ?? [])
        .map((packageListing) => packageListing.listing)
        .filter((listing) => listing && listing.status === "live");
      const eventTypeSets = listingsWithEventTypes.map(
        (listing) =>
          new Set(
            (listing.listing_event_types ?? [])
              .map((relation) => relation.event_types?.slug)
              .filter((slug): slug is string => typeof slug === "string"),
          ),
      );
      const firstEventTypeSet = eventTypeSets[0];
      const event_type_slugs = firstEventTypeSet
        ? [...firstEventTypeSet].filter((slug) => eventTypeSets.every((eventTypeSet) => eventTypeSet.has(slug)))
        : [];
      const components = listingsWithEventTypes.map((listing) => {
        const { listing_event_types: listingEventTypes, ...component } = listing;
        void listingEventTypes;
        return component;
      });
      const cleanPackageListings = (packageListings ?? []).map((packageListing) => {
        if (!packageListing.listing) return packageListing;
        const { listing_event_types: listingEventTypes, ...listing } = packageListing.listing;
        void listingEventTypes;
        return { ...packageListing, listing };
      });
      return {
        ...packageData,
        package_listings: cleanPackageListings,
        vendor: vendorsById.get(vendorId) ?? null,
        event_type_slugs,
        components,
      };
    })
    .filter((pkg) => pkg.components.length >= 2);
});

const packageAvailabilityDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((date) => {
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === date;
  }, "Date must be a valid YYYY-MM-DD date");

/** Public: availability for every live package on one date, using one batched availability read. */
export const getPackageAvailabilityForDate = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ date: packageAvailabilityDateSchema }).parse(data))
  .handler(async ({ data }) => {
    const supabase = publicClient();
    const { data: packages, error } = await supabase
      .from("packages")
      .select("id, package_listings(listing:listings(id, status, availability_updated_at))")
      .eq("status", "live");
    if (error) throw error;

    const packageComponents = (packages ?? []).map((pkg) => ({
      id: pkg.id,
      components: (pkg.package_listings ?? []).flatMap((packageListing) =>
        packageListing.listing?.status === "live" ? [packageListing.listing] : [],
      ),
    }));
    const componentListingIds = [...new Set(packageComponents.flatMap(({ components }) => components.map(({ id }) => id)))];
    const availabilityByListing = new Map<string, string[]>();

    if (componentListingIds.length > 0) {
      const { data: availabilityRows, error: availabilityError } = await supabase
        .from("availability")
        .select("listing_id, state")
        .eq("date", data.date)
        .in("listing_id", componentListingIds);
      if (availabilityError) throw availabilityError;

      for (const row of availabilityRows ?? []) {
        const states = availabilityByListing.get(row.listing_id) ?? [];
        states.push(row.state);
        availabilityByListing.set(row.listing_id, states);
      }
    }

    const statuses: Record<string, "available" | "tentative" | "booked" | "check_with_vendor"> = {};
    for (const { id, components } of packageComponents) {
      const derivedStatus = derivePackageAvailability(
        components.map((component) => {
          const states = availabilityByListing.get(component.id) ?? [];
          return {
            availability_updated_at: component.availability_updated_at,
            states: {
              [data.date]: states.includes("booked")
                ? "booked"
                : states.length === 0 || states.every((state) => state === "available")
                  ? "available"
                  : "tentative",
            },
          };
        }),
        data.date,
      );
      statuses[id] = derivedStatus === "unknown" ? "check_with_vendor" : derivedStatus;
    }

    return { date: data.date, statuses };
  });

/** Public: one live package, with per-component availability through month +12. */
export const getPackageBySlug = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ slug: z.string() }).parse(data))
  .handler(async ({ data }) => {
    const supabase = publicClient();
    const { data: pkg, error } = await supabase
      .from("packages")
      .select(
        `id, name, slug, description, cover_image, discount_type, discount_value, created_at, vendor_id,
         package_listings(${COMPONENT_SELECT})`,
      )
      .eq("slug", data.slug)
      .eq("status", "live")
      .single();
    if (error) throw error;

    const { vendor_id: vendorId, ...packageData } = pkg;
    const { data: vendorRow, error: vendorError } = await supabase
      .from("vendors_public")
      .select("id, business_name, about")
      .eq("id", vendorId)
      .maybeSingle();
    if (vendorError) throw vendorError;

    const components = (pkg.package_listings ?? [])
      .map((pl: any) => pl.listing)
      .filter((l: any) => l && l.status === "live");

    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const horizon = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 13, 0)).toISOString().slice(0, 10);

    const componentAvailability: { listing_id: string; availability_updated_at: string | null; states: Record<string, string> }[] = [];
    for (const component of components) {
      const { data: rows, error: availError } = await supabase
        .from("availability")
        .select("date, state")
        .eq("listing_id", component.id)
        .gte("date", today)
        .lte("date", horizon)
        // Per-listing query: fewer than 400 unique dates, below the API cap.
        .limit(1000);
      if (availError) throw availError;
      componentAvailability.push({
        listing_id: component.id,
        availability_updated_at: component.availability_updated_at,
        states: Object.fromEntries((rows ?? []).map((r) => [r.date, r.state as string])),
      });
    }

    return { pkg: { ...packageData, vendor: toPublicVendor(vendorRow) }, components, componentAvailability };
  });

/** Public: live packages that contain a given listing (cross-sell block). */
export const getPackagesForListing = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ listingId: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const supabase = publicClient();
    const { data: links, error } = await supabase
      .from("package_listings")
      .select("package_id")
      .eq("listing_id", data.listingId);
    if (error) throw error;

    const ids = [...new Set((links ?? []).map((l) => l.package_id))];
    if (!ids.length) return [];

    const { data: packages, error: pkgError } = await supabase
      .from("packages")
      .select(
        `id, name, slug, description, cover_image, discount_type, discount_value, vendor_id,
         package_listings(${COMPONENT_SELECT})`,
      )
      .in("id", ids)
      .eq("status", "live");
    if (pkgError) throw pkgError;

    const vendorIds = [...new Set((packages ?? []).map((pkg) => pkg.vendor_id))];
    let vendorsById = new Map<string, PublicVendor>();
    if (vendorIds.length > 0) {
      const { data: vendorRows, error: vendorError } = await supabase
        .from("vendors_public")
        .select("id, business_name, about")
        .in("id", vendorIds);
      if (vendorError) throw vendorError;
      vendorsById = mapPublicVendors(vendorRows);
    }

    return (packages ?? [])
      .map((pkg) => {
        const { vendor_id: vendorId, ...packageData } = pkg;
        return {
          ...packageData,
          vendor: vendorsById.get(vendorId) ?? null,
          components: (pkg.package_listings ?? [])
            .map((pl: any) => pl.listing)
            .filter((l: any) => l && l.status === "live"),
        };
      })
      .filter((pkg) => pkg.components.length >= 2);
  });

/** Vendor: own packages + which of their live listings can be bundled. */
export const getMyPackages = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: vendor } = await context.supabase
      .from("vendors")
      .select("id, business_name, status")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!vendor) return { vendor: null, packages: [], liveListings: [], vendorListings: [] };

    const [{ data: packages, error: pkgError }, { data: liveListings, error: listError }, { data: vendorListings, error: vendorListingsError }] = await Promise.all([
      context.supabase
        .from("packages")
        .select(
          `id, name, slug, description, cover_image, discount_type, discount_value, status, rejection_reason, last_edited_at, created_at,
           package_listings(${COMPONENT_SELECT})`,
        )
        .eq("vendor_id", vendor.id)
        .order("created_at", { ascending: false }),
      context.supabase
        .from("listings")
        .select("id, title, price_from, price_unit, status, last_edited_at, categories(name), listing_tiers(id, name, description, price, features, sort_order, is_active)")
        .eq("vendor_id", vendor.id)
        .eq("status", "live")
        .order("title"),
      context.supabase
        .from("listings")
        .select("id, title, status, rejection_reason, last_edited_at, price_from, price_unit, categories(name), listing_tiers(id, name, description, price, features, sort_order, is_active)")
        .eq("vendor_id", vendor.id)
        .in("status", ["draft", "pending", "live", "paused", "rejected"])
        .order("title"),
    ]);
    if (pkgError) throw pkgError;
    if (listError) throw listError;
    if (vendorListingsError) throw vendorListingsError;

    return {
      vendor,
      packages: (packages ?? []).map((pkg) => ({
        ...pkg,
        components: (pkg.package_listings ?? []).map((pl: any) => pl.listing).filter(Boolean),
      })),
      liveListings: liveListings ?? [],
      vendorListings: vendorListings ?? [],
    };
  });

const packageInput = z.object({
  name: z.string().min(3).max(160),
  description: z.string().max(4000).optional(),
  cover_image: z.string().max(500).optional(),
  discount_type: z.enum(["fixed_amount", "percentage"]),
  discount_value: z.coerce.number().nonnegative(),
  listing_ids: z.array(z.string().uuid()).min(2),
  submit: z.boolean().optional(),
});

function slugify(name: string) {
  return `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Math.random()
    .toString(36)
    .slice(2, 7)}`;
}

function assertDiscount(type: "fixed_amount" | "percentage", value: number) {
  if (type === "percentage" && value > 90) throw new Error("A percentage discount cannot exceed 90%");
}

/** A fixed-amount discount must stay below the bundle's own value, so a package can never start from ₹0. */
async function assertFixedDiscountFitsBundle(
  supabase: any,
  type: "fixed_amount" | "percentage",
  value: number,
  listingIds: string[],
) {
  if (type !== "fixed_amount") return;

  const { data: rows, error } = await supabase
    .from("listings")
    .select("id, price_from, listing_tiers(price, is_active)")
    .in("id", listingIds);
  if (error) throw error;

  const prices = (rows ?? [])
    .map((row: any) => effectiveListingPrice(row))
    .filter((price: number | null): price is number => price != null);
  const base = prices.reduce((sum: number, price: number) => sum + price, 0);

  if (base <= 0) {
    throw new Error("Add prices to the selected services before setting a fixed-amount discount");
  }
  if (value >= base) {
    throw new Error(
      `A fixed discount of ${formatInr(value)} is not allowed — the selected services add up to ${formatInr(
        base,
      )}. Keep the discount below that so the package still has a price.`,
    );
  }
}


export const createPackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => packageInput.parse(data))
  .handler(async ({ context, data }) => {
    assertDiscount(data.discount_type, data.discount_value);

    const { data: vendor, error: vendorError } = await context.supabase
      .from("vendors")
      .select("id")
      .eq("owner_id", context.userId)
      .single();
    if (vendorError) throw vendorError;

    const { data: owned, error: ownedError } = await context.supabase
      .from("listings")
      .select("id")
      .eq("vendor_id", vendor.id)
      .eq("status", "live")
      .in("id", data.listing_ids);
    if (ownedError) throw ownedError;
    if ((owned ?? []).length !== data.listing_ids.length) {
      throw new Error("A package can only bundle your own live listings");
    }

    await assertFixedDiscountFitsBundle(
      context.supabase,
      data.discount_type,
      data.discount_value,
      data.listing_ids,
    );



    const { data: pkg, error } = await context.supabase
      .from("packages")
      .insert({
        vendor_id: vendor.id,
        name: data.name,
        slug: slugify(data.name),
        description: data.description || null,
        cover_image: data.cover_image || null,
        discount_type: data.discount_type,
        discount_value: data.discount_value,
        status: "draft",
      })
      .select("id")
      .single();
    if (error) throw error;

    const { error: linkError } = await context.supabase
      .from("package_listings")
      .insert(data.listing_ids.map((listing_id) => ({ package_id: pkg.id, listing_id })));
    if (linkError) throw linkError;

    if (data.submit !== false) {
      const { error: statusError } = await context.supabase
        .from("packages")
        .update({ status: "pending" })
        .eq("id", pkg.id);
      if (statusError) throw statusError;
    }

    return { ok: true, packageId: pkg.id };
  });

export const getPackageForEdit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ packageId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: pkg, error } = await context.supabase
      .from("packages")
      .select(
        "id, name, description, cover_image, discount_type, discount_value, status, last_edited_at, package_listings(listing_id)",
      )
      .eq("id", data.packageId)
      .single();
    if (error) throw error;
    return pkg;
  });

export const updatePackage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => packageInput.extend({ packageId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    assertDiscount(data.discount_type, data.discount_value);

    const { data: existing, error: existingError } = await context.supabase
      .from("packages")
      .select("id, status, vendor_id")
      .eq("id", data.packageId)
      .single();
    if (existingError) throw existingError;

    const { data: owned, error: ownedError } = await context.supabase
      .from("listings")
      .select("id")
      .eq("vendor_id", existing.vendor_id)
      .eq("status", "live")
      .in("id", data.listing_ids);
    if (ownedError) throw ownedError;
    if ((owned ?? []).length !== data.listing_ids.length) {
      throw new Error("A package can only bundle your own live listings");
    }

    await assertFixedDiscountFitsBundle(
      context.supabase,
      data.discount_type,
      data.discount_value,
      data.listing_ids,
    );

    const { data: editSlot, error: editSlotError } = await context.supabase.rpc("consume_edit_slot", {
      _kind: "package",
      _id: data.packageId,
    });
    if (editSlotError) throw editSlotError;
    const editSlotState = editSlot as unknown as { allowed?: boolean; next_edit_at?: string | null } | null;
    if (editSlotState?.allowed !== true) {
      if (typeof editSlotState?.next_edit_at !== "string") {
        throw new Error("Unable to determine when the next edit is available");
      }
      throw new Error(`EDIT_LOCKED: next edit available at ${new Date(editSlotState.next_edit_at).toISOString()}`);
    }



    // Any edit to a live package returns it to review.
    const nextStatus = existing.status === "live" || existing.status === "rejected" ? "pending" : existing.status;

    await context.supabase.from("package_listings").delete().eq("package_id", data.packageId);
    const { error: linkError } = await context.supabase
      .from("package_listings")
      .insert(data.listing_ids.map((listing_id) => ({ package_id: data.packageId, listing_id })));
    if (linkError) throw linkError;

    const { error } = await context.supabase
      .from("packages")
      .update({
        name: data.name,
        description: data.description || null,
        cover_image: data.cover_image || null,
        discount_type: data.discount_type,
        discount_value: data.discount_value,
        status: nextStatus,
        rejection_reason: null,
      })
      .eq("id", data.packageId);
    if (error) throw error;

    return { ok: true, status: nextStatus };
  });

export const setMyPackageStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ packageId: z.string().uuid(), status: z.enum(["draft", "pending", "paused"]) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("packages")
      .update({ status: data.status })
      .eq("id", data.packageId);
    if (error) throw error;
    return { ok: true };
  });
