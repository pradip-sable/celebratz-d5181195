import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getRequestPhoneMap } from "@/lib/request-phone.server";

export const getMyProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("profiles")
      .select("*")
      .eq("id", context.userId)
      .single();
    if (error) throw error;
    return data;
  });

export const getMyRequests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("requests")
      .select(`
        id, listing_id, customer_id, vendor_id, kind, event_date, visit_date, visit_time, message, guest_count, status, consent_at, created_at, updated_at, package_id, selected_tier_id, event_type, guest_name,
        listing:listings(id, title, slug, category:categories(name), listing_media(storage_path, position)),
        package:packages(name, slug),
        tier:listing_tiers(name),
        request_messages(id, sender_id, body, created_at)
      `)

      .eq("customer_id", context.userId)
      .order("created_at", { ascending: false })
      .order("created_at", { foreignTable: "request_messages", ascending: true });
    if (error) throw error;
    const requestRows = data ?? [];
    const phoneById = await getRequestPhoneMap(context.supabase, requestRows.map((request) => request.id));
    return requestRows.map((request) => ({
      ...request,
      phone_snapshot: phoneById[request.id] ?? null,
    }));
  });

export const getVendorContactForRequest = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ requestId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    const { data: contacts, error } = await context.supabase.rpc("get_vendor_contact_for_request", {
      _request_id: data.requestId,
    });
    if (error) throw error;

    const contact = contacts?.[0];
    if (!contact) return null;

    return {
      businessName: contact.business_name,
      phone: contact.contact_phone,
      email: contact.contact_email,
    };
  });

export const getVendorDashboard = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: vendor, error: vendorError } = await context.supabase
      .from("vendors")
      .select("*")
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (vendorError) throw vendorError;

    const { data: listings, error: listingsError } = await context.supabase
      .from("listings")
      .select("id, title, slug, status, rejection_reason, last_edited_at, price_from, price_unit, rating_avg, review_count, availability_updated_at, category:categories(name), areas(name), listing_media(storage_path, position)")
      .eq("vendor_id", vendor?.id ?? "00000000-0000-0000-0000-000000000000")
      .order("created_at", { ascending: false });
    if (listingsError) throw listingsError;

    const { data: leads, error: leadsError } = await context.supabase
      .from("requests")
      .select(`
        id, listing_id, customer_id, vendor_id, kind, event_date, visit_date, visit_time, message, guest_count, status, consent_at, created_at, updated_at, package_id, selected_tier_id, event_type, guest_name,
        listing:listings(id, title, slug),
        package:packages(name),
        tier:listing_tiers(name),
        request_messages(id, sender_id, body, created_at)
      `)

      .eq("vendor_id", vendor?.id ?? "00000000-0000-0000-0000-000000000000")
      .order("created_at", { ascending: false })
      .order("created_at", { foreignTable: "request_messages", ascending: true });
    if (leadsError) throw leadsError;
    const leadRows = leads ?? [];
    const phoneById = await getRequestPhoneMap(context.supabase, leadRows.map((lead) => lead.id));

    return {
      vendor,
      listings: listings ?? [],
      leads: leadRows.map((lead) => ({
        ...lead,
        phone_snapshot: phoneById[lead.id] ?? null,
        phone_hidden: lead.status !== "accepted",
      })),
    };
  });

export const updateRequestStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        requestId: z.string().uuid(),
        status: z.enum(["accepted", "declined", "closed"]),
        note: z.string().trim().min(1).max(500).optional(),
      })
      .parse(data)
  )
  .handler(async ({ context, data }) => {
    const { data: vendor } = await context.supabase.from("vendors").select("id").eq("owner_id", context.userId).single();
    if (!vendor) throw new Error("Vendor not found");
    const { error } = await context.supabase
      .from("requests")
      .update({ status: data.status })
      .eq("id", data.requestId)
      .eq("vendor_id", vendor.id);
    if (error) throw error;

    if (data.note) {
      const { error: noteError } = await context.supabase
        .from("request_messages")
        .insert({ request_id: data.requestId, sender_id: context.userId, body: data.note });
      if (noteError) throw noteError;
    }
    return { ok: true };
  });

export const sendRequestMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({ requestId: z.string().uuid(), body: z.string().trim().min(1).max(1000) }).parse(data)
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("request_messages")
      .insert({ request_id: data.requestId, sender_id: context.userId, body: data.body });
    if (error) throw error;
    return { ok: true };
  });

export const createListing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z.object({
      title: z.string().min(3).max(160),
      category_id: z.string().uuid(),
      area_id: z.string().uuid(),
      description: z.string().min(20).max(4000),
      price_from: z.coerce.number().nonnegative(),
      price_unit: z.enum(["per_day", "per_plate", "per_hour", "per_event"]),
      address: z.string().max(300).optional(),
      google_maps_url: z.string().url().max(2000).optional().or(z.literal("")),
      category_attributes: z.record(z.any()).default({}),
      attributes: z.record(z.any()),
      event_type_ids: z.array(z.string().uuid()).min(1),
      tiers: z
        .array(
          z.object({
            name: z.string().min(1).max(80),
            description: z.string().max(600).optional(),
            price: z.coerce.number().nonnegative(),
            features: z.array(z.string().min(1).max(160)).max(20),
          }),
        )
        .default([]),
    })
      .parse(data)
  )
  .handler(async ({ context, data }) => {
    const { data: vendor, error: vendorError } = await context.supabase
      .from("vendors")
      .select("id")
      .eq("owner_id", context.userId)
      .single();
    if (vendorError) throw vendorError;

    const { data: listing, error } = await context.supabase
      .from("listings")
      .insert({
        vendor_id: vendor.id,
        category_id: data.category_id,
        area_id: data.area_id,
        title: data.title,
        slug: data.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
        description: data.description,
        price_from: data.price_from,
        price_unit: data.price_unit,
        address: data.address ?? null,
        google_maps_url: data.google_maps_url || null,
        category_attributes: data.category_attributes,
        status: "pending",
      })
      .select("id")
      .single();
    if (error) throw error;

    const attributeRows = Object.entries(data.attributes).map(([field_key, value]) => ({
      listing_id: listing.id,
      field_key,
      value: value as any,
    }));
    if (attributeRows.length) {
      await context.supabase.from("listing_attributes").insert(attributeRows);
    }

    await context.supabase.from("listing_event_types").insert(
      data.event_type_ids.map((event_type_id) => ({ listing_id: listing.id, event_type_id }))
    );

    if (data.tiers.length) {
      const { error: tierError } = await context.supabase.from("listing_tiers").insert(
        data.tiers.map((tier, index) => ({
          listing_id: listing.id,
          name: tier.name,
          description: tier.description || null,
          price: tier.price,
          features: tier.features,
          sort_order: index,
          is_active: true,
        })),
      );
      if (tierError) throw tierError;
    }

    return { ok: true, listingId: listing.id };
  });


export const updateMyProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        full_name: z.string().min(1).max(120),
        phone: z.string().min(10).max(20),
      })
      .parse(data)
  )
  .handler(async ({ context, data }) => {
    const { error } = await context.supabase
      .from("profiles")
      .update({ full_name: data.full_name, phone: data.phone })
      .eq("id", context.userId);
    if (error) throw error;
    return { ok: true };
  });

/** Dev-mode phone "verification" — real SMS OTP lands once DLT registration completes. */
export const devVerifyPhone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ code: z.string().min(4) }).parse(data))
  .handler(async ({ context, data }) => {
    if (data.code !== "000000") throw new Error("Invalid code. Use 000000 while OTP is in dev mode.");
    const { error } = await context.supabase
      .from("profiles")
      .update({ phone_verified_at: new Date().toISOString() })
      .eq("id", context.userId);
    if (error) throw error;
    return { ok: true };
  });
