import { parseBody, route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { SaveSettingsInput } from "@/lib/schemas";
import { getAdminSettings, saveAdminSettings } from "@/lib/services/admin";

export const GET = route(async () => {
  await requireRole("ADMIN");
  return getAdminSettings();
});

export const PUT = route(async (req) => {
  const user = await requireRole("ADMIN");
  return saveAdminSettings(user, await parseBody(req, SaveSettingsInput));
});
