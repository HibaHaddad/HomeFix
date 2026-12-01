import { coordinates } from "./client-domain";

export const MIN_SERVICE_RADIUS_KM = 1;
export const MAX_SERVICE_RADIUS_KM = 100;

export type GeographicCoordinates = {
  latitude: number;
  longitude: number;
};

export type NullableGeographicCoordinates = {
  latitude: number | null;
  longitude: number | null;
};

export type ProfessionalServiceArea = {
  serviceLatitude: number | null;
  serviceLongitude: number | null;
  serviceRadiusKm: number | null;
};

export function validateServiceRadius(value: unknown): number {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < MIN_SERVICE_RADIUS_KM ||
    value > MAX_SERVICE_RADIUS_KM
  ) {
    throw new Error(
      "Le rayon d’intervention doit être compris entre 1 et 100 km."
    );
  }

  return value;
}

export function validateOptionalCoordinates(
  latitude: unknown,
  longitude: unknown
): NullableGeographicCoordinates | undefined {

  if (latitude === undefined && longitude === undefined) {
    return undefined;
  }

  if (latitude === null && longitude === null) {
    return {
      latitude: null,
      longitude: null,
    };
  }

  return coordinates(latitude, longitude);
}

export function validateProfessionalServiceArea(
  latitude: unknown,
  longitude: unknown,
  radius: unknown
): ProfessionalServiceArea | undefined {

  if (
    latitude === undefined &&
    longitude === undefined &&
    radius === undefined
  ) {
    return undefined;
  }

  if (
    latitude === null &&
    longitude === null &&
    radius === null
  ) {
    return {
      serviceLatitude: null,
      serviceLongitude: null,
      serviceRadiusKm: null,
    };
  }

  const position = coordinates(latitude, longitude);

  return {
    serviceLatitude: position.latitude,
    serviceLongitude: position.longitude,
    serviceRadiusKm: validateServiceRadius(radius),
  };
}
