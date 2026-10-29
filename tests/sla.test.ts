import { describe, expect, it } from "vitest";
import { isPingPong, transferPath } from "@/lib/engines/sla/check";

const t = (from: string, to: string) => ({ fromBureauId: from, toBureauId: to });

describe("ping-pong detection", () => {
  it("builds the path from the transfers", () => {
    expect(transferPath([t("RB", "PGRC"), t("PGRC", "RB")])).toEqual(["RB", "PGRC", "RB"]);
    expect(transferPath([])).toEqual([]);
  });

  it("flags a case that comes back to a bureau it left", () => {
    expect(isPingPong(["RB", "PGRC", "RB"], 2, 3)).toBe(true);
  });

  it("flags too many transfers even without a return", () => {
    expect(isPingPong(["AB", "PGRC", "RB", "CELL"], 3, 3)).toBe(true);
  });

  it("leaves a single forward transfer alone", () => {
    expect(isPingPong(["AB", "PGRC"], 1, 3)).toBe(false);
    expect(isPingPong(["AB", "PGRC", "RB"], 2, 3)).toBe(false);
  });
});
