// Chart series colours: categorical slots 1-3 of the validated data-viz palette, in fixed order.
// They pass the colour-blind and normal-vision checks for every pair. Slot 3 (aqua) is below
// 3:1 contrast on white, so every chart that uses it also shows value labels or a table view.
// Status badge colours are NOT reused here: as series they fail the colour-blind check.

export const SERIES = ["#2a78d6", "#eb6834", "#1baf7a"] as const;
export const GRID = "#e2e8f0";
export const AXIS_TEXT = "#64748b";
export const SURFACE = "#ffffff";

/** Colour follows the bureau, never its position in a filtered list. */
export function bureauColor(code: string, allCodes: string[]): string {
  const i = [...allCodes].sort().indexOf(code);
  return SERIES[i] ?? "#94a3b8";
}
