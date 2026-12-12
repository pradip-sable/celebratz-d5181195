import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertAdmin(context: { supabase: SupabaseClient<Database>; userId: string }) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error) throw error;
  if (!data) throw new Error("Forbidden");
}

export const getPlatformSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ editRestrictionEnabled: boolean }> => {
    const { data, error } = await context.supabase
      .from("platform_settings")
      .select("value")
      .eq("key", "edit_restriction_enabled")
      .maybeSingle();
    if (error) throw error;
    return { editRestrictionEnabled: data?.value !== false };
  });

export const setEditRestriction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ enabled: z.boolean() }).parse(data))
  .handler(async ({ context, data }): Promise<{ editRestrictionEnabled: boolean }> => {
    await assertAdmin(context);
    const { data: setting, error } = await context.supabase
      .from("platform_settings")
      .upsert({
        key: "edit_restriction_enabled",
        value: data.enabled,
        updated_by: context.userId,
        updated_at: new Date().toISOString(),
      })
      .select("value")
      .single();
    if (error) throw error;
    return { editRestrictionEnabled: setting.value !== false };
  });