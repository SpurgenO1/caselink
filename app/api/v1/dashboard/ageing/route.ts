import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getAgeing } from "@/lib/services/dashboard";

export const GET = route(async () => getAgeing(await requireUser()));
