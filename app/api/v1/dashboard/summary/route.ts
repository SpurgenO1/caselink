import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { getSummary } from "@/lib/services/dashboard";

export const GET = route(async () => getSummary(await requireUser()));
