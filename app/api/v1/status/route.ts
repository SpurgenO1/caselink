import { route } from "@/lib/api";
import { getStatus } from "@/lib/services/status";

export const dynamic = "force-dynamic";

export const GET = route(async () => getStatus());
