import { describe, expect, mock, test } from "bun:test";

mock.module("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain = {
      middleware: () => chain,
      inputValidator: () => chain,
      handler: (handler) => handler,
    };
    return chain;
  },
}));
mock.module("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));

const { updateListing, updateListingStatus, getVendorLeads } = await import("./vendor.functions.ts");

test("vendor leads hide new-request phones and reveal accepted-request phones", async () => {
  const selectCalls = [];
  const supabase = {
    from(table) {
      const data = table === "vendors" ? { id: "vendor-id" }
        : table === "profiles" ? [{ id: "customer-id", full_name: "Account Name" }]
        : [
          { id: "new-request", status: "new", customer_id: null, guest_name: "Typed Guest Name", tier: null, package: null },
          { id: "accepted-request", status: "accepted", customer_id: "customer-id", guest_name: "Not The Account Name", tier: null, package: null },
        ];
      const query = { then: (resolve, reject) => Promise.resolve({ data, error: null }).then(resolve, reject) };
      for (const method of ["select", "eq", "in", "order", "maybeSingle"]) {
        query[method] = (...args) => {
          if (method === "select") selectCalls.push(args[0]);
          return query;
        };
      }
      return query;
    },
    rpc: async (name) => {
      expect(name).toBe("get_request_phone_snapshots");
      return { data: [{ request_id: "accepted-request", phone_snapshot: "9876543210" }], error: null };
    },
  };
  const result = await getVendorLeads({ context: { supabase, userId: "vendor-user" } });
  expect(result.leads.map((lead) => lead.customer_name)).toEqual(["Typed Guest Name", "Account Name"]);
  expect(result.leads[0]).toMatchObject({ phone_snapshot: null, phone_hidden: true });
  expect(result.leads[1]).toMatchObject({ phone_snapshot: "9876543210", phone_hidden: false });
  const requestSelect = selectCalls.find((value) => value.includes("request_messages"));
  expect(requestSelect).toBeDefined();
  expect(requestSelect).not.toContain("phone_snapshot");
  expect(requestSelect).not.toContain("*");
});

const LISTING_ID = "b0000000-0000-0000-0000-000000000099";
const AREA_ID = "a0000000-0000-0000-0000-000000000001";
const EVENT_TYPE_ID = "e0000000-0000-0000-0000-000000000001";

function listingInput(overrides = {}) {
  return {
    listingId: LISTING_ID,
    title: "Single Tier Test Venue",
    description: "A complete description for the single-tier test venue.",
    area_id: AREA_ID,
    category_attributes: {},
    price_from: 10000,
    price_unit: "per_event",
    attributes: {},
    event_type_ids: [EVENT_TYPE_ID],
    tiers: [{ name: "Celebration Tier", price: 7500, features: ["Welcome drink"] }],
    ...overrides,
  };
}

function existingListing(status, overrides = {}) {
  return {
    id: LISTING_ID,
    status,
    title: "Single Tier Test Venue",
    category_id: "c0000000-0000-0000-0000-000000000001",
    price_from: 10000,
    price_unit: "per_event",
    listing_tiers: [],
    ...overrides,
  };
}

function updateClient(existing) {
  const calls = [];
  const results = [
    { data: existing, error: null },
    { data: null, error: null },
    { data: null, error: null },
    { data: null, error: null },
    { data: null, error: null },
    { data: null, error: null },
  ];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ table: "rpc", method: name, args: [args] });
      return { data: { allowed: true, next_edit_at: "2026-12-14T12:00:00.000Z" }, error: null };
    },
    from(table) {
      const result = results.shift() ?? { data: null, error: null };
      const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) };
      for (const method of ["select", "eq", "in", "order", "update", "delete", "insert", "single"]) {
        query[method] = (...args) => {
          calls.push({ table, method, args });
          return query;
        };
      }
      return query;
    },
  };
}

describe("listing resubmission", () => {
  test("saving a rejected listing with one tier resubmits it for review", async () => {
    const supabase = updateClient(existingListing("rejected"));
    const result = await updateListing({ context: { supabase, userId: "vendor" }, data: listingInput() });

    expect(result).toEqual({ ok: true, status: "pending", sentBackToReview: false, resubmitted: true });
    expect(supabase.calls).toContainEqual({
      table: "listings",
      method: "update",
      args: [expect.objectContaining({ status: "pending" })],
    });
    expect(supabase.calls).toContainEqual({
      table: "listing_tiers",
      method: "insert",
      args: [expect.objectContaining({ listing_id: LISTING_ID, name: "Celebration Tier", price: 7500 })],
    });
  });

  test("a live listing material edit still returns to review without counting as resubmission", async () => {
    const supabase = updateClient(existingListing("live"));
    const result = await updateListing({
      context: { supabase, userId: "vendor" },
      data: listingInput({ price_from: 12000 }),
    });

    expect(result).toEqual({ ok: true, status: "pending", sentBackToReview: true, resubmitted: false });
  });

  test("a rejected listing can be submitted through its status action without consuming an edit slot", async () => {
    const calls = [];
    const supabase = {
      rpc: async () => {
        throw new Error("The status action must not call consume_edit_slot");
      },
      from(table) {
        const query = { then: (resolve, reject) => Promise.resolve({ data: null, error: null }).then(resolve, reject) };
        for (const method of ["update", "eq"]) {
          query[method] = (...args) => {
            calls.push({ table, method, args });
            return query;
          };
        }
        return query;
      },
    };

    expect(await updateListingStatus({
      context: { supabase, userId: "vendor" },
      data: { listingId: LISTING_ID, status: "pending" },
    })).toEqual({ ok: true });
    expect(calls).toContainEqual({ table: "listings", method: "update", args: [{ status: "pending" }] });
  });
});
