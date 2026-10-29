import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. Server only: the seed and Admin > Users use it to create logins, and
 * document storage uses it. SUPABASE_URL lets storage use Supabase while auth stays local.
 */
export function createSupabaseAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY are required");
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}
