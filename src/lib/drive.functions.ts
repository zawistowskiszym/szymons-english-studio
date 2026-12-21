import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const searchDrive = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ query: z.string().trim().max(100), pageToken: z.string().max(3000).optional() }))
  .handler(async ({ data, context }) => {
    const { data: tutor, error } = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "tutor" });
    if (error || !tutor) throw new Error("Materiały Google Drive może wybierać tylko korepetytor");
    const { searchDriveFiles } = await import("./drive.server");
    return searchDriveFiles({ query: data.query, ...(data.pageToken ? { pageToken: data.pageToken } : {}) });
  });
