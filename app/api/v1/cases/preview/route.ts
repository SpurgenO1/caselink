import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { CasePreviewInput } from "@/lib/schemas";
import { previewCase } from "@/lib/services/cases";

/** Fingerprint + overlap check before saving. Writes nothing. */
export const POST = route(async (req) => previewCase(await requireUser(), await parseBody(req, CasePreviewInput)));
