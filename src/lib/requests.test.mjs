import { expect, mock, test } from "bun:test";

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

let guestClient;
mock.module("@supabase/supabase-js", () => ({ createClient: () => guestClient }));
const { submitRequestAsUser, submitRequest } = await import("./requests.functions.ts");
const { getMyRequests } = await import("./dashboard.functions.ts");

const guestInput = {
  listingId: "b0000000-0000-0000-0000-000000000001",
  kind: "enquiry",
  eventDate: "2027-01-20",
  customerName: "Guest Test",
  customerPhone: "9876543210",
  customerPhoneConfirm: "9876543210",
};

test("guest submission sends name and input to the validated RPC, without trusted vendor or status", async () => {
  const calls = [];
  guestClient = { rpc: async (...args) => { calls.push(args); return { error: null }; } };
  expect(await submitRequest({ data: guestInput })).toEqual({ ok: true });
  expect(calls).toHaveLength(1);
  expect(calls[0][0]).toBe("submit_guest_request");
  expect(calls[0][1]._request.guest_name).toBe("Guest Test");
  expect(calls[0][1]._request.phone_snapshot).toBe("9876543210");
  expect(calls[0][1]._request).not.toHaveProperty("vendor_id");
  expect(calls[0][1]._request).not.toHaveProperty("customer_id");
  expect(calls[0][1]._request).not.toHaveProperty("status");
});

test("guest phone confirmation mismatch prevents any RPC", async () => {
  let called = false;
  guestClient = { rpc: async () => { called = true; return { error: null }; } };
  await expect(submitRequest({ data: { ...guestInput, customerPhoneConfirm: "9123456780" } })).rejects.toThrow("Phone numbers do not match");
  expect(called).toBe(false);
});

test("guest validation errors propagate without reporting success", async () => {
  guestClient = { rpc: async () => ({ error: new Error("Guest name is required") }) };
  await expect(submitRequest({ data: guestInput })).rejects.toThrow("Guest name is required");
});

test("customer request reads exclude the protected column and use the authorized phone lookup", async () => {
  const selectCalls = [];
  const rpcCalls = [];
  const request = { id: "request-id", customer_id: "customer-id", status: "new" };
  const supabase = {
    from(table) {
      expect(table).toBe("requests");
      const query = { then: (resolve, reject) => Promise.resolve({ data: [request], error: null }).then(resolve, reject) };
      for (const method of ["select", "eq", "order"]) {
        query[method] = (...args) => {
          if (method === "select") selectCalls.push(args[0]);
          return query;
        };
      }
      return query;
    },
    rpc: async (...args) => {
      rpcCalls.push(args);
      return { data: [{ request_id: "request-id", phone_snapshot: "9876543210" }], error: null };
    },
  };
  const result = await getMyRequests({ context: { supabase, userId: "customer-id" } });
  expect(selectCalls).toHaveLength(1);
  expect(selectCalls[0]).not.toContain("phone_snapshot");
  expect(selectCalls[0]).not.toContain("*");
  expect(rpcCalls).toEqual([["get_request_phone_snapshots", { _request_ids: ["request-id"] }]]);
  expect(result[0].phone_snapshot).toBe("9876543210");
});

// Opt-in real anonymous API checks. Seed the isolated histories described below
// before running with GUEST_API_TEST=1; remove those fixtures afterwards.
const apiTest = process.env.GUEST_API_TEST === "1" ? test : test.skip;
const apiPayload = {
  listing_id: "b0000000-0000-0000-0000-000000000001",
  guest_name: "Guest API verification",
  phone_snapshot: "0000000001",
  kind: "enquiry",
  event_date: "2027-01-20",
};
async function anonymousSubmit(overrides = {}) {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Anonymous API configuration is missing");
  const response = await fetch(`${url}/rest/v1/rpc/submit_guest_request`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ _request: { ...apiPayload, ...overrides } }),
  });
  return { status: response.status, body: await response.json() };
}

apiTest("real anon valid enquiry succeeds", async () => {
  const result = await anonymousSubmit();
  expect(result.status).toBe(200);
  expect(result.body).toEqual({ ok: true });
});

for (const [name, overrides, expected] of [
  ["tampered vendor", { vendor_id: "a0000000-0000-0000-0000-000000000002" }, "Request vendor does not own"],
  ["missing guest name", { guest_name: null }, "Guest name is required"],
  ["blank guest name", { guest_name: "  " }, "Guest name is required"],
  ["invalid tier", { selected_tier_id: "de170000-0000-4000-8000-000000000099" }, "Selected package tier"],
  ["non-live listing", { listing_id: "de170000-0000-4000-8000-000000000001" }, "not live"],
  ["phone with non-digits", { phone_snapshot: "+919876543210" }, "10 to 20 digits"],
  ["invalid kind", { kind: "accepted" }, "Invalid request kind"],
  ["invalid date format", { event_date: "20/01/2027" }, "YYYY-MM-DD"],
  ["impossible date", { event_date: "2027-02-30" }, "date/time field value out of range"],
  ["two targets", { package_id: "de170000-0000-4000-8000-000000000099" }, "exactly one"],
]) {
  apiTest(`real anon rejects ${name}`, async () => {
    const result = await anonymousSubmit(overrides);
    expect(result.status).toBeGreaterThanOrEqual(400);
    expect(result.body.message).toContain(expected);
  });
}

apiTest("10th hourly enquiry succeeds and 11th is rejected", async () => {
  // Nine prior requests with this phone, all twenty minutes old.
  expect((await anonymousSubmit({ phone_snapshot: "0000000011" })).status).toBe(200);
  const rejected = await anonymousSubmit({ phone_snapshot: "0000000011" });
  expect(rejected.status).toBeGreaterThanOrEqual(400);
  expect(rejected.body.message).toContain("maximum 10 per phone per hour");
});

apiTest("20th daily enquiry succeeds and 21st is rejected", async () => {
  // Nineteen prior requests with this phone, all two hours old.
  expect((await anonymousSubmit({ phone_snapshot: "0000000021" })).status).toBe(200);
  const rejected = await anonymousSubmit({ phone_snapshot: "0000000021" });
  expect(rejected.status).toBeGreaterThanOrEqual(400);
  expect(rejected.body.message).toContain("maximum 20 per phone per day");
});

apiTest("same-target repeat within ten minutes is rejected", async () => {
  expect((await anonymousSubmit({ phone_snapshot: "0000000031" })).status).toBe(200);
  const rejected = await anonymousSubmit({ phone_snapshot: "0000000031" });
  expect(rejected.status).toBeGreaterThanOrEqual(400);
  expect(rejected.body.message).toContain("last 10 minutes");
});

apiTest("simultaneous same-target submissions allow only one", async () => {
  const results = await Promise.all([
    anonymousSubmit({ phone_snapshot: "0000000041" }),
    anonymousSubmit({ phone_snapshot: "0000000041" }),
  ]);
  expect(results.filter((result) => result.status === 200)).toHaveLength(1);
  expect(results.filter((result) => result.body.message?.includes("last 10 minutes"))).toHaveLength(1);
});

apiTest("anonymous callers still cannot insert directly into requests", async () => {
  const url = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const response = await fetch(`${url}/rest/v1/requests`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify({ ...apiPayload, vendor_id: "a0000000-0000-0000-0000-000000000001" }),
  });
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect((await response.json()).message).toContain("row-level security");
});

for (const [name, profile, expected] of [
  ["fills null fields", { phone: null, full_name: null }, { phone: "9876543210", full_name: "Enquiry Name" }],
  ["fills empty fields", { phone: "", full_name: "" }, { phone: "9876543210", full_name: "Enquiry Name" }],
  ["preserves existing name", { phone: null, full_name: "Existing Name" }, { phone: "9876543210" }],
  ["preserves existing phone", { phone: "9123456780", full_name: "" }, { full_name: "Enquiry Name" }],
  ["skips update when both fields are set", { phone: "9123456780", full_name: "Existing Name" }, null],
]) {
  test(name, async () => {
    const updates = [];
    const inserts = [];
    const reads = [];
    const supabase = {
      from(table) {
        const result = { data: table === "listings" ? { id: "listing-id", vendor_id: "vendor-id" } : profile, error: null };
        const query = { then: (resolve, reject) => Promise.resolve(result).then(resolve, reject) };
        for (const method of ["select", "eq", "single", "maybeSingle", "insert", "update"]) {
          query[method] = (...args) => {
            if (table === "profiles" && method === "select") reads.push(args[0]);
            if (method === "update") updates.push(args[0]);
            if (method === "insert") inserts.push(args[0]);
            return query;
          };
        }
        return query;
      },
    };
    const result = await submitRequestAsUser({
      data: { listingId: "listing-id", kind: "enquiry", eventDate: "2026-12-26", customerName: "Enquiry Name", customerPhone: "9876543210", customerPhoneConfirm: "9876543210" },
      context: { supabase, userId: "customer-id" },
    });
    expect(reads).toEqual(["full_name, phone"]);
    expect(updates).toEqual(expected ? [expected] : []);
    expect(inserts).toHaveLength(1);
    expect(inserts[0].customer_id).toBe("customer-id");
    expect(inserts[0].phone_snapshot).toBe("9876543210");
    expect(result).toEqual({ ok: true });
  });
}