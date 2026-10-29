import { parseBody, route } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { VerifyCaseInput } from "@/lib/schemas";
import { verifyCase } from "@/lib/services/cases";

/** Genuineness check: an officer confirms a flagged complaint is genuine. */
export const POST = route<{ id: string }>(async (req, { id }) => {
  const user = await requireUser();
  const { remarks } = await parseBody(req, VerifyCaseInput);
  return verifyCase(user, id, remarks);
});
