import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { computePackagePrice, effectiveListingPrice } from "@/lib/pricing";
import { getRequestPhoneMap } from "@/lib/request-phone.server";

type LeadTier = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  features: string[];
};

type PackageSummaryComponent = {
  listing_id: string;
  title: string;
  category_name: string | null;
  category_slug: string | null;
  price: number | null;
};

type PackageSummary = {
  components: PackageSummaryComponent[];
  base: number;
  discount: number;
  total: number;
};

export const getVendorFormOptions = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const [{ data: categories }, { data: fields }, { data: areas }, { data: eventTypes }] = await Promise.all([
      context.supabase.from("categories").select("id, name, slug").eq("is_active", true).order("sort_order"),
      context.supabase
        .from("category_fields")
        .select("id, category_id, key, label, field_type, options, unit, sort_order")
        .order("sort_order"),
      context.supabase.from("areas").select("id, name").order("name"),
      context.supabase.from("event_types").select("id, name").eq("is_active", true).order("sort_order"),
    ]);

    return {
      categories: categories ?? [],
      fields: fields ?? [],
      areas: areas ?? [],
      eventTypes: eventTypes ?? [],
    };
  });

export const upsertVendorProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        business_name: z.string().min(2).max(160),
        about: z.string().max(2000).optional(),
        contact_phone: z.string().min(8).max(20),
        contact_email: z.string().email().optional().or(z.literal("")),
        area_id: z.string().uuid().optional(),
        address: z.string().max(300).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { data: existing } = await context.supabase
      .from("vendors")
      .select("id")
      .eq("owner_id", context.userId)
      .maybeSingle();

    const payload = {
      owner_id: context.userId,
      business_name: data.business_name,
      about: data.about || null,
      contact_phone: data.contact_phone,
      contact_email: data.contact_email || null,
      area_id: data.area_id || null,
      address: data.address || null,
    };

    if (existing) {
      const { error } = await context.supabase.from("vendors").update(payload).eq("id", existing.id);
      if (error) throw error;
      return { ok: true, vendorId: existing.id };
    }

    const { data: created, error } = await context.supabase
      .from("vendors")
      .insert(payload)
      .select("id")
      .single();
    if (error) throw error;
    return { ok: true, vendorId: created.id };
  });

export const getListingAvailability = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ listingId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: listing, error: listingError } = await context.supabase
      .from("listings")
      .select("id, title, availability_updated_at, vendor:vendors!inner(id, owner_id)")
      .eq("id", data.listingId)
      .single();
    if (listingError) throw listingError;

    const today = new Date().toISOString().slice(0, 10);
    const { data: availability, error } = await context.supabase
      .from("availability")
      .select("date, state")
      .eq("listing_id", data.listingId)
      .gte("date", today)
      .order("date");
    if (error) throw error;

    return { listing, availability: availability ?? [] };
  });

export const setAvailability = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        listingId: z.string().uuid(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        state: z.enum(["available", "tentative", "booked"]),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("availability")
      .upsert(
        { listing_id: data.listingId, date: data.date, state: data.state, updated_at: new Date().toISOString() },
        { onConflict: "listing_id,date" },
      );
    if (error) throw error;

    await context.supabase
      .from("listings")
      .update({ availability_updated_at: new Date().toISOString() })
      .eq("id", data.listingId);

    return { ok: true };
  });

export const updateListingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ listingId: z.string().uuid(), status: z.enum(["draft", "pending", "paused"]) }).parse(data),
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("listings")
      .update({ status: data.status })
      .eq("id", data.listingId);
    if (error) throw error;
    return { ok: true };
  });

export const getListingForEdit = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ listingId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: listing, error } = await context.supabase
      .from("listings")
      .select(
        "id, title, description, category_id, area_id, address, google_maps_url, category_attributes, price_from, price_unit, status, rejection_reason, last_edited_at, listing_attributes(field_key, value), listing_event_types(event_type_id), listing_tiers(id, name, description, price, features, sort_order, is_active), listing_media(id, storage_path, type, position, alt_text)",
      )
      .eq("id", data.listingId)
      .single();
    if (error) throw error;
    return listing;
  });

const tierInput = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(1).max(80),
  description: z.string().max(600).optional(),
  price: z.coerce.number().nonnegative(),
  features: z.array(z.string().min(1).max(160)).max(20),
});


export const updateListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        listingId: z.string().uuid(),
        title: z.string().min(3).max(160),
        description: z.string().min(20).max(4000),
        area_id: z.string().uuid(),
        address: z.string().max(300).optional(),
        google_maps_url: z.string().url().max(2000).optional().or(z.literal("")),
        category_attributes: z.record(z.any()).default({}),
        price_from: z.coerce.number().nonnegative(),
        price_unit: z.enum(["per_day", "per_plate", "per_hour", "per_event"]),
        attributes: z.record(z.any()),
        event_type_ids: z.array(z.string().uuid()).min(1),
        tiers: z.array(tierInput).default([]),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { data: existing, error: existingError } = await context.supabase
      .from("listings")
      .select("id, status, title, category_id, price_from, price_unit, listing_tiers(id, name, description, price, features, sort_order, is_active)")
      .eq("id", data.listingId)
      .single();
    if (existingError) throw existingError;

    const { data: editSlot, error: editSlotError } = await context.supabase.rpc("consume_edit_slot", {
      _kind: "listing",
      _id: data.listingId,
    });
    if (editSlotError) throw editSlotError;
    const editSlotState = editSlot as unknown as { allowed?: boolean; next_edit_at?: string | null } | null;
    if (editSlotState?.allowed !== true) {
      if (typeof editSlotState?.next_edit_at !== "string") {
        throw new Error("Unable to determine when the next edit is available");
      }
      throw new Error(`EDIT_LOCKED: next edit available at ${new Date(editSlotState.next_edit_at).toISOString()}`);
    }

    const existingTierRows = (existing.listing_tiers ?? []) as any[];

    // Compare only the currently active tiers: soft-deactivated rows are history,
    // kept alive so requests.selected_tier_id keeps pointing at what was picked.
    const previousTiers = existingTierRows
      .filter((t: any) => t.is_active !== false)
      .slice()
      .sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
      .map((t: any) => ({
        name: t.name,
        description: t.description ?? null,
        price: Number(t.price),
        features: t.features ?? [],
        is_active: true,
      }));
    const nextTiers = data.tiers.map((t, index) => ({
      id: t.id,
      name: t.name,
      description: t.description || null,
      price: Number(t.price),
      features: t.features,
      is_active: true,
      sort_order: index,
    }));


    // Option C: price, tiers, title and category are material edits and return a
    // live listing to review. Description, photos, area and address stay live.
    const materialEdit =
      existing.title !== data.title ||
      Number(existing.price_from ?? 0) !== Number(data.price_from) ||
      existing.price_unit !== data.price_unit ||
      JSON.stringify(previousTiers) !==
        JSON.stringify(nextTiers.map(({ id: _id, sort_order: _sortOrder, ...rest }) => rest));


    const resubmitted = existing.status === "rejected";
    const nextStatus = resubmitted ? "pending" : existing.status === "live" && materialEdit ? "pending" : existing.status;

    const { error } = await context.supabase
      .from("listings")
      .update({
        title: data.title,
        description: data.description,
        area_id: data.area_id,
        address: data.address ?? null,
        google_maps_url: data.google_maps_url || null,
        category_attributes: data.category_attributes,
        price_from: data.price_from,
        price_unit: data.price_unit,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", data.listingId);
    if (error) throw error;

    await context.supabase.from("listing_attributes").delete().eq("listing_id", data.listingId);
    const rows = Object.entries(data.attributes)
      .filter(([, value]) => value !== "" && value !== null && value !== undefined)
      .map(([field_key, value]) => ({ listing_id: data.listingId, field_key, value: value as never }));
    if (rows.length) await context.supabase.from("listing_attributes").insert(rows);

    await context.supabase.from("listing_event_types").delete().eq("listing_id", data.listingId);
    await context.supabase
      .from("listing_event_types")
      .insert(data.event_type_ids.map((event_type_id) => ({ listing_id: data.listingId, event_type_id })));

    // Tiers are synced, never deleted: a tier row may be referenced by a past
    // request (requests.selected_tier_id), so dropped tiers are only deactivated.
    const existingIds = new Set(existingTierRows.map((t: any) => t.id as string));
    const keptIds = new Set(
      nextTiers.map((t) => t.id).filter((id): id is string => Boolean(id) && existingIds.has(id!)),
    );

    for (const tier of nextTiers) {
      const payload = {
        name: tier.name,
        description: tier.description,
        price: tier.price,
        features: tier.features,
        sort_order: tier.sort_order,
        is_active: true,
      };
      if (tier.id && existingIds.has(tier.id)) {
        const { error: tierError } = await context.supabase
          .from("listing_tiers")
          .update(payload)
          .eq("id", tier.id)
          .eq("listing_id", data.listingId);
        if (tierError) throw tierError;
      } else {
        const { error: tierError } = await context.supabase
          .from("listing_tiers")
          .insert({ ...payload, listing_id: data.listingId });
        if (tierError) throw tierError;
      }
    }

    const droppedIds = [...existingIds].filter((id) => !keptIds.has(id));
    if (droppedIds.length) {
      const { error: deactivateError } = await context.supabase
        .from("listing_tiers")
        .update({ is_active: false })
        .in("id", droppedIds)
        .eq("listing_id", data.listingId);
      if (deactivateError) throw deactivateError;
    }


    return {
      ok: true,
      status: nextStatus,
      sentBackToReview: nextStatus === "pending" && existing.status === "live",
      resubmitted,
    };
  });


export const setListingMedia = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        listingId: z.string().uuid(),
        media: z
          .array(
            z.object({
              storage_path: z.string().min(1).max(500),
              type: z.literal("image").default("image"),
              alt_text: z.string().max(200).optional(),
            }),
          )
          .max(10),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    const { data: listing, error: listingError } = await context.supabase
      .from("listings")
      .select("id, vendor:vendors!inner(owner_id)")
      .eq("id", data.listingId)
      .maybeSingle();
    if (listingError) throw listingError;
    const ownerId = (listing?.vendor as { owner_id?: string } | null)?.owner_id;
    if (!listing || ownerId !== context.userId) throw new Error("You can only edit photos on your own listings");

    for (const item of data.media) {
      const p = item.storage_path;
      let valid = false;
      if (p.startsWith("https://")) {
        try {
          new URL(p);
          valid = true;
        } catch {
          valid = false;
        }
      } else if (!p.startsWith("/") && !p.includes("..")) {
        const segments = p.split("/");
        valid = segments.length >= 2 && segments[0] === context.userId && segments.every((s) => s.length > 0);
      }
      if (!valid) throw new Error(`Invalid photo path: ${p}`);
    }

    const { error } = await context.supabase.rpc("replace_listing_media", {
      _listing_id: data.listingId,
      _media: data.media.map((m) => ({ storage_path: m.storage_path, type: m.type, alt_text: m.alt_text ?? null })),
    });
    if (error) throw error;
    return { ok: true };
  });

export const getVendorLeads = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: vendor } = await context.supabase
      .from("vendors")
      .select("id, business_name, status")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!vendor) return { vendor: null, leads: [] };

    const { data: leads, error } = await context.supabase
      .from("requests")
      .select(
        `id, listing_id, customer_id, vendor_id, kind, event_date, visit_date, visit_time, message, guest_count, status, consent_at, created_at, updated_at, package_id, selected_tier_id, event_type, guest_name, listing:listings(id, title, slug), package:packages(id, name, discount_type, discount_value, package_listings(listing:listings(id, title, price_from, price_unit, categories(name, slug), listing_tiers(id, name, price, is_active)))), tier:listing_tiers(id, name, description, price, features), request_messages(id, sender_id, body, created_at)`
      )
      .eq("vendor_id", vendor.id)
      .order("created_at", { ascending: false })
      .order("created_at", { foreignTable: "request_messages", ascending: true });
    if (error) throw error;
    const leadRows = leads ?? [];
    const phoneById = await getRequestPhoneMap(context.supabase, leadRows.map((lead) => lead.id));

    const customerIds = [...new Set(leadRows.map((l) => l.customer_id).filter(Boolean))] as string[];
    let nameById: Record<string, string | null> = {};
    if (customerIds.length) {
      const { data: profiles } = await context.supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", customerIds);
      nameById = Object.fromEntries((profiles ?? []).map((p) => [p.id, p.full_name]));
    }

    return {
      vendor,
      leads: leadRows.map((l) => {
        const tier: LeadTier | null = l.tier
          ? {
              id: l.tier.id,
              name: l.tier.name,
              description: l.tier.description,
              price: l.tier.price,
              features: l.tier.features ?? [],
            }
          : null;

        let package_summary: PackageSummary | null = null;
        if (l.package) {
          const packageListings = (l.package.package_listings ?? []).flatMap((packageListing) =>
            packageListing.listing ? [packageListing.listing] : [],
          );
          const components: PackageSummaryComponent[] = packageListings.map((listing) => ({
            listing_id: listing.id,
            title: listing.title,
            category_name: listing.categories?.name ?? null,
            category_slug: listing.categories?.slug ?? null,
            price: effectiveListingPrice(listing),
          }));
          const pricing = computePackagePrice(
            packageListings,
            l.package.discount_type,
            l.package.discount_value,
          );
          package_summary = {
            components,
            base: pricing.base,
            discount: pricing.discount,
            total: pricing.total,
          };
        }

        return {
          ...l,
          phone_snapshot: phoneById[l.id] ?? null,
          phone_hidden: l.status !== "accepted",
          tier,
          package_summary,
          customer_name: l.customer_id ? nameById[l.customer_id] ?? null : l.guest_name,
        };
      }),
    };
  });

export const getMyVendor = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("vendors")
      .select("*, area:areas(id, name)")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (error) throw error;
    return data;
  });
