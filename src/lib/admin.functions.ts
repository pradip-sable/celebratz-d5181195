import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getRequestPhoneMap } from "@/lib/request-phone.server";

async function assertAdmin(context: { supabase: any; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error) throw error;
  if (!data) throw new Error("Forbidden");
}

export const getAdminOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);

    const [{ data: vendors }, { data: listings }, { data: requests }, { data: reviews }, { data: packages }, { data: categories }, { data: recentlyEdited, error: recentlyEditedError }] =
      await Promise.all([
        context.supabase
          .from("vendors")
          .select("id, business_name, status, contact_phone, contact_email, about, created_at")
          .order("created_at", { ascending: false }),
        context.supabase
          .from("listings")
          .select("id, title, slug, status, rejection_reason, is_featured, price_from, price_unit, created_at, category:categories(name), area:areas(name), vendor:vendors(business_name, contact_phone), listing_tiers(id, name, price, is_active), listing_media(storage_path, position)")
          .order("created_at", { ascending: false }),
        context.supabase
          .from("requests")
          .select("id, kind, status, event_date, created_at, listing:listings(title), package:packages(name), tier:listing_tiers(name)")
          .order("created_at", { ascending: false })
          .limit(50),
        context.supabase
          .from("reviews")
          .select("id, rating, body, status, created_at, listing:listings(title)")
          .order("created_at", { ascending: false })
          .limit(50),
        context.supabase
          .from("packages")
          .select("id, name, slug, status, rejection_reason, discount_type, discount_value, created_at, vendor:vendors(business_name), package_listings(listing:listings(id, title, price_from, price_unit, status, categories(name), listing_tiers(id, name, price, is_active)))")
          .order("created_at", { ascending: false }),
        context.supabase
          .from("categories")
          .select("id, slug, name, description, default_pricing_unit, sort_order, is_active")
          .order("sort_order", { ascending: true }),
        context.supabase
          .from("listings")
          .select("id, title, slug, category:categories(name), vendor:vendors(business_name), last_edited_at")
          .eq("status", "live")
          .gte("last_edited_at", new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString())
          .order("last_edited_at", { ascending: false })
          .limit(50),
      ]);
    if (recentlyEditedError) throw recentlyEditedError;
    const requestRows = requests ?? [];
    const phoneById = await getRequestPhoneMap(context.supabase, requestRows.map((request) => request.id));

    return {
      vendors: vendors ?? [],
      listings: listings ?? [],
      requests: requestRows.map((request) => ({
        ...request,
        phone_snapshot: phoneById[request.id] ?? null,
      })),
      reviews: reviews ?? [],
      categories: categories ?? [],
      recentlyEdited: recentlyEdited ?? [],
      packages: (packages ?? []).map((pkg: any) => ({
        ...pkg,
        components: (pkg.package_listings ?? []).map((pl: any) => pl.listing).filter(Boolean),
      })),
    };
  });

export const setPackageStatusAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        packageId: z.string().uuid(),
        status: z.enum(["live", "rejected", "pending", "paused", "draft"]),
        reason: z.string().max(500).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("packages")
      .update({
        status: data.status,
        rejection_reason: data.status === "rejected" ? data.reason ?? null : null,
      })
      .eq("id", data.packageId);
    if (error) throw error;
    return { ok: true };
  });

export const setListingFeatured = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ listingId: z.string().uuid(), isFeatured: z.boolean() }).parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("listings")
      .update({ is_featured: data.isFeatured })
      .eq("id", data.listingId);
    if (error) throw error;
    return { ok: true };
  });


export const setVendorStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        vendorId: z.string().uuid(),
        status: z.enum(["approved", "rejected", "pending"]),
        reason: z.string().max(500).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("vendors")
      .update({
        status: data.status,
        reviewed_by: context.userId,
        reviewed_at: new Date().toISOString(),
        rejection_reason: data.status === "rejected" ? data.reason ?? null : null,
      })
      .eq("id", data.vendorId);
    if (error) throw error;
    return { ok: true };
  });

export const setListingStatusAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        listingId: z.string().uuid(),
        status: z.enum(["live", "rejected", "pending", "paused", "draft"]),
        reason: z.string().max(500).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("listings")
      .update({
        status: data.status,
        rejection_reason: data.status === "rejected" ? data.reason ?? null : null,
      })
      .eq("id", data.listingId);
    if (error) throw error;
    return { ok: true };
  });

export const setReviewStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ reviewId: z.string().uuid(), status: z.enum(["approved", "rejected", "pending"]) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("reviews")
      .update({ status: data.status })
      .eq("id", data.reviewId);
    if (error) throw error;
    return { ok: true };
  });

export const getIsAdmin = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    return { isAdmin: Boolean(data) };
  });

export const getListingForAdminReview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ listingId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const { data: listing, error } = await context.supabase
      .from("listings")
      .select(
        "id, title, slug, description, status, rejection_reason, address, google_maps_url, price_from, price_unit, is_featured, created_at, last_edited_at, category:categories(name, slug), area:areas(name), vendor:vendors(id, business_name, about, contact_phone, contact_email, status), listing_attributes(field_key, value), listing_event_types(event_types(name, slug)), listing_tiers(id, name, description, price, features, sort_order, is_active), listing_media(id, storage_path, type, position, alt_text)",
      )
      .eq("id", data.listingId)
      .single();
    if (error) throw error;
    const l: any = listing;
    return {
      ...l,
      listing_tiers: [...(l.listing_tiers ?? [])].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0)),
      listing_media: [...(l.listing_media ?? [])].sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0)),
    };
  });
