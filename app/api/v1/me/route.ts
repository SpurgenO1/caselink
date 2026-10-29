import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getMe } from "@/lib/services/me";

export const GET = route(async () => getMe(await requireUser()));
