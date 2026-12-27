import type { DriveBayArraySpec } from "../types.js";

export function normalizeDriveBayArrays(
  driveBays?: DriveBayArraySpec | readonly DriveBayArraySpec[],
): readonly DriveBayArraySpec[] {
  if (!driveBays) {
    return [];
  }
  return Array.isArray(driveBays) ? driveBays : [driveBays as DriveBayArraySpec];
}
