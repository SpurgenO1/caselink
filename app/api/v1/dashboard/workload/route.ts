import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getWorkload } from "@/lib/services/dashboard";

export const GET = route(async () => getWorkload(await requireUser()));
