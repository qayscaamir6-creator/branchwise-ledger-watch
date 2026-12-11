import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { MAIN_ADMIN_ROLE } from "./account-rules";
import { canSaveSlshWithdrawal } from "./slsh";
import { extractWithdrawalRows, type ExtractedRow } from "./slsh.server";

/** About 6 MB of image once decoded; the screen shrinks screenshots well below this. */
const MAX_IMAGE_CHARS = 8_000_000;

const screenshotInput = z.object({
  imageDataUrl: z
    .string()
    .max(MAX_IMAGE_CHARS, "Sawirku aad buu u weyn yahay.")
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, "Sawirka noociisa lama aqbalo."),
});

/** Reads a withdrawal screenshot with AI. Nothing is saved: the Admin reviews and confirms the list first. */
export const readWithdrawalScreenshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => screenshotInput.parse(d))
  .handler(async ({ data, context }): Promise<{ rows: ExtractedRow[] }> => {
    const [{ data: isAdmin, error: adminError }, { data: isMain, error: mainError }] = await Promise.all([
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" }),
      context.supabase.rpc("has_role", { _user_id: context.userId, _role: MAIN_ADMIN_ROLE }),
    ]);
    if (adminError || mainError) throw new Error("Doorkaaga lama xaqiijin karo. Mar kale isku day.");
    if (!canSaveSlshWithdrawal(Boolean(isAdmin) && Boolean(isMain))) {
      throw new Error("Kaliya Admin Guud ayaa akhrin kara sawirka lacag-bixinta.");
    }
    return { rows: await extractWithdrawalRows(data.imageDataUrl) };
  });
