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
const { getPlatformSettings, setEditRestriction } = await import("./settings.functions.ts");
const { getAdminOverview, setListingStatusAdmin, setPackageStatusAdmin } = await import("./admin.functions.ts");
const { getMyPackages } = await import("./packages.functions.ts");

function client(results, admin = true) {
  const calls = [];
  return {
    calls,
    rpc: async () => ({ data: admin, error: null }),
    from(table) {
      const result = results.shift();
      const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) };
      for (const method of ["select", "eq", "gte", "order", "limit", "in", "upsert", "update", "delete", "insert", "maybeSingle", "single"]) {
        query[method] = (...args) => { calls.push({ table, method, args }); return query; };
      }
      return query;
    },
  };
}

describe("platform settings", () => {
  test("authenticated read returns the stored disabled value", async () => {
    const supabase = client([{ data: { value: false }, error: null }]);
    expect(await getPlatformSettings({ context: { supabase, userId: "user" } })).toEqual({ editRestrictionEnabled: false });
  });
  test("missing setting defaults to enabled", async () => {
    const supabase = client([{ data: null, error: null }]);
    expect(await getPlatformSettings({ context: { supabase, userId: "user" } })).toEqual({ editRestrictionEnabled: true });
  });
  test("non-admin cannot write a setting", async () => {
    const supabase = client([], false);
    await expect(setEditRestriction({ context: { supabase, userId: "vendor" }, data: { enabled: false } })).rejects.toThrow("Forbidden");
    expect(supabase.calls).toEqual([]);
  });
  test("admin upsert records caller and returns the saved setting", async () => {
    const supabase = client([{ data: { value: false }, error: null }]);
    expect(await setEditRestriction({ context: { supabase, userId: "admin" }, data: { enabled: false } })).toEqual({ editRestrictionEnabled: false });
    expect(supabase.calls.find(c => c.method === "upsert").args[0]).toMatchObject({ key: "edit_restriction_enabled", value: false, updated_by: "admin" });
  });
});

test("admin recent edits query selects only live recent rows newest first with a 50-row cap", async () => {
  const results = Array.from({ length: 7 }, () => ({ data: [], error: null }));
  const supabase = client(results);
  expect((await getAdminOverview({ context: { supabase, userId: "admin" } })).recentlyEdited).toEqual([]);
  expect(supabase.calls).toContainEqual({ table: "listings", method: "eq", args: ["status", "live"] });
  expect(supabase.calls).toContainEqual({ table: "listings", method: "limit", args: [50] });
  expect(supabase.calls).toContainEqual({ table: "listings", method: "order", args: ["last_edited_at", { ascending: false }] });
  const cutoff = supabase.calls.find(c => c.method === "gte").args[1];
  expect(Math.abs(Date.parse(cutoff) - (Date.now() - 7 * 86400000))).toBeLessThan(1000);
});

test("vendor tier listings include rejected listings and reasons while liveListings stays live-only", async () => {
  const supabase = client([{ data: { id: "vendor" } }, ...Array.from({ length: 3 }, () => ({ data: [], error: null }))]);
  const result = await getMyPackages({ context: { supabase, userId: "user" } });
  expect(result.vendorListings).toEqual([]);
  expect(result.liveListings).toEqual([]);
  expect(supabase.calls).toContainEqual({ table: "listings", method: "in", args: ["status", ["draft", "pending", "live", "paused", "rejected"]] });
  expect(supabase.calls).toContainEqual({ table: "listings", method: "eq", args: ["status", "live"] });
  expect(supabase.calls.some((call) => call.table === "listings" && call.method === "select" && call.args[0].includes("rejection_reason"))).toBe(true);
});

test("admin moves a rejected listing to pending and clears its rejection reason", async () => {
  const supabase = client([{ data: null, error: null }]);
  await setListingStatusAdmin({ context: { supabase, userId: "admin" }, data: { listingId: crypto.randomUUID(), status: "pending" } });
  expect(supabase.calls).toContainEqual({ table: "listings", method: "update", args: [{ status: "pending", rejection_reason: null }] });
});

test("admin moves a rejected package to live and clears its rejection reason", async () => {
  const supabase = client([{ data: null, error: null }]);
  await setPackageStatusAdmin({ context: { supabase, userId: "admin" }, data: { packageId: crypto.randomUUID(), status: "live" } });
  expect(supabase.calls).toContainEqual({ table: "packages", method: "update", args: [{ status: "live", rejection_reason: null }] });
});
