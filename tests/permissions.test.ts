import { describe, expect, it, vi } from "vitest";
import type { Role } from "@/lib/schemas";

// The blueprint's permission table: everyone sees every bureau's cases, but only the handling
// bureau's officers (or the region's regional officer) act on a case. Senior management and
// admins never record actions on a case.

vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));

const { canWorkOnCase, regionScope } = await import("@/lib/auth");

const RB = { id: "rb", code: "RB", name: "Regulation Bureau" };
const PGRC = { id: "pgrc", code: "PGRC", name: "Public Grievance Redressal Cell" };
const SOUTH = { id: "south", code: "SRO", name: "Southern" };
const user = (role: Role, bureau: typeof RB | null = null, region: typeof SOUTH | null = null) => ({
  id: role, name: role, email: `${role}@x`, role, bureau, region,
});
const rbCaseInSouth = { bureauId: "rb", regionId: "south" };

describe("who can act on a case", () => {
  it("lets bureau officers act only on their own bureau's cases", () => {
    expect(canWorkOnCase(user("RB_OFFICER", RB), rbCaseInSouth)).toBe(true);
    expect(canWorkOnCase(user("PGRC_OFFICER", PGRC), rbCaseInSouth)).toBe(false);
    expect(canWorkOnCase(user("CELL_OFFICER", null), rbCaseInSouth)).toBe(false);
  });

  it("lets regional officers act only inside their region", () => {
    expect(canWorkOnCase(user("REGIONAL_OFFICER", null, SOUTH), rbCaseInSouth)).toBe(true);
    expect(canWorkOnCase(user("REGIONAL_OFFICER", null, SOUTH), { bureauId: "rb", regionId: "north" })).toBe(false);
    expect(canWorkOnCase(user("REGIONAL_OFFICER", null, null), { bureauId: "rb", regionId: null })).toBe(false);
  });

  it("never lets senior management or admins record case actions", () => {
    expect(canWorkOnCase(user("SENIOR_MANAGEMENT", RB), rbCaseInSouth)).toBe(false);
    expect(canWorkOnCase(user("ADMIN", RB, SOUTH), rbCaseInSouth)).toBe(false);
  });
});

describe("what a user can see", () => {
  it("limits regional officers to their region and shows everyone else every bureau", () => {
    expect(regionScope(user("REGIONAL_OFFICER", null, SOUTH))).toBe("south");
    // A regional officer with no region sees nothing rather than everything.
    expect(regionScope(user("REGIONAL_OFFICER"))).toBe("none");
    for (const role of ["RB_OFFICER", "PGRC_OFFICER", "CELL_OFFICER", "SENIOR_MANAGEMENT", "ADMIN"] as const) {
      expect(regionScope(user(role, RB))).toBeNull();
    }
  });
});
