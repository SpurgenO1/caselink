import { route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { listMyAlerts } from "@/lib/services/alerts";

/** The bell menu and the dashboard's "Needs your attention" strip. */
export const GET = route(async () => listMyAlerts(await requireUser()));
