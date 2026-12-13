import { afterEach, describe, expect, mock, setSystemTime, test } from "bun:test";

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
let client;
mock.module("@supabase/supabase-js", () => ({ createClient: () => client }));
const { getListingBySlug } = await import("./listings.functions.ts");
const { getPackageBySlug, getPackageAvailabilityForDate } = await import("./packages.functions.ts");

function queryClient(responses) {
  const calls = [];
  return {
    calls,
    from(table) {
      const result = responses.shift();
      if (!result) throw new Error(`Unexpected query: ${table}`);
      const query = { then: (resolve, reject) => Promise.resolve({ data: result, error: null }).then(resolve, reject) };
      for (const method of ["select", "eq", "gte", "lte", "in", "order", "limit", "single", "maybeSingle"]) {
        query[method] = (...args) => {
          calls.push({ table, method, args });
          return query;
        };
      }
      return query;
    },
  };
}

afterEach(() => setSystemTime());

describe("public availability range", () => {
  for (const [today, horizon] of [["2026-12-13", "2027-12-31"], ["2027-02-28", "2028-02-29"], ["2028-02-29", "2029-02-28"]]) {
    test(`both detail reads include ${today} through ${horizon}`, async () => {
      setSystemTime(new Date(`${today}T12:00:00Z`));
      const rows = [{ date: horizon, state: "booked" }];
      client = queryClient([{ id: "listing", vendor_id: "vendor", listing_tiers: [] }, [], rows, []]);
      const listingResult = await getListingBySlug({ data: { slug: "listing" } });
      expect(listingResult.availability).toEqual(rows);
      const listingCalls = client.calls;
      client = queryClient([
        { vendor_id: "vendor", package_listings: [{ listing: { id: "listing", status: "live", availability_updated_at: null } }] },
        [], rows,
      ]);
      const packageResult = await getPackageBySlug({ data: { slug: "package" } });
      expect(packageResult.componentAvailability[0].states[horizon]).toBe("booked");
      for (const calls of [listingCalls, client.calls]) {
        expect(calls).toContainEqual({ table: "availability", method: "gte", args: ["date", today] });
        expect(calls).toContainEqual({ table: "availability", method: "lte", args: ["date", horizon] });
        expect(calls).toContainEqual({ table: "availability", method: "limit", args: [1000] });
        expect(calls).toContainEqual({ table: "availability", method: "select", args: ["date, state"] });
      }
      expect(listingCalls).toContainEqual({ table: "availability", method: "order", args: ["date", { ascending: true }] });
    });
  }

  test("single-date package checks query the requested date beyond 60 days without a range cap", async () => {
    setSystemTime(new Date("2026-12-13T12:00:00Z"));
    const date = "2027-12-31";
    client = queryClient([
      [{ id: "package", package_listings: [{ listing: { id: "listing", status: "live", availability_updated_at: "2026-12-13T12:00:00Z" } }] }],
      [{ listing_id: "listing", state: "booked" }],
    ]);
    const result = await getPackageAvailabilityForDate({ data: { date } });
    expect(result.statuses.package).toBe("booked");
    expect(client.calls).toContainEqual({ table: "availability", method: "eq", args: ["date", date] });
    expect(client.calls.filter((call) => call.table === "availability" && ["gte", "lte"].includes(call.method))).toEqual([]);
  });
});