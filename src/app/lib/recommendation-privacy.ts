export const PUBLIC_DISTANCE_STEP_KM = 0.5;

export function approximateDistanceKm(
  distance: number,
): number {
  if (
    typeof distance !== "number" ||
    !Number.isFinite(distance) ||
    distance < 0
  ) {
    throw new Error("Invalid geographic distance");
  }

  return Math.round(
    distance / PUBLIC_DISTANCE_STEP_KM
  ) * PUBLIC_DISTANCE_STEP_KM;
}
