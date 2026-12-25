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

const { submitRequestAsUser } = await import("./requests.functions.ts");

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
    expect(result).toEqual({ ok: true });
  });
}