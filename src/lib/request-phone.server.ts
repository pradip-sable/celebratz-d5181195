import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

type RequestPhoneRow = {
  request_id: string;
  phone_snapshot: string | null;
};

/** Reads phone numbers only through the database's owner/status/admin checks. */
export async function getRequestPhoneMap(
  supabase: SupabaseClient<Database>,
  requestIds: string[],
): Promise<Record<string, string | null>> {
  const ids = [...new Set(requestIds)];
  if (ids.length === 0) return {};

  const { data, error } = await supabase.rpc("get_request_phone_snapshots", {
    _request_ids: ids,
  });
  if (error) throw error;

  const rows: RequestPhoneRow[] = data ?? [];
  return Object.fromEntries(rows.map((row) => [row.request_id, row.phone_snapshot]));
}
