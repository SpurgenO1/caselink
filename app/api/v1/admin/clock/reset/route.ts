import { route } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { resetClock } from "@/lib/services/admin";

export const POST = route(async () => resetClock(await requireRole("ADMIN")));
