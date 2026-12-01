-- HomeFix V3 - Geographic recommendation support
-- Stage 16.6
-- Additive and backward-compatible migration.
-- Coordinates use WGS84 decimal degrees.
-- Distances and service radius are expressed in kilometers.

BEGIN;

-- Add optional professional service area fields.

ALTER TABLE "User"
    ADD COLUMN "serviceLatitude" DOUBLE PRECISION,
    ADD COLUMN "serviceLongitude" DOUBLE PRECISION,
    ADD COLUMN "serviceRadiusKm" DOUBLE PRECISION;

-- Add optional intervention location fields.

ALTER TABLE "ServiceRequest"
    ADD COLUMN "latitude" DOUBLE PRECISION,
    ADD COLUMN "longitude" DOUBLE PRECISION;

-- Validate professional latitude.

ALTER TABLE "User"
    ADD CONSTRAINT "User_serviceLatitude_check"
    CHECK (
        "serviceLatitude" IS NULL
        OR "serviceLatitude" BETWEEN -90.0 AND 90.0
    );

-- Validate professional longitude.

ALTER TABLE "User"
    ADD CONSTRAINT "User_serviceLongitude_check"
    CHECK (
        "serviceLongitude" IS NULL
        OR "serviceLongitude" BETWEEN -180.0 AND 180.0
    );

-- Validate professional service radius.

ALTER TABLE "User"
    ADD CONSTRAINT "User_serviceRadiusKm_check"
    CHECK (
        "serviceRadiusKm" IS NULL
        OR "serviceRadiusKm" BETWEEN 1.0 AND 100.0
    );

-- Professional service area must be complete or absent.

ALTER TABLE "User"
    ADD CONSTRAINT "User_serviceArea_complete_check"
    CHECK (
        (
            "serviceLatitude" IS NULL
            AND "serviceLongitude" IS NULL
            AND "serviceRadiusKm" IS NULL
        )
        OR
        (
            "serviceLatitude" IS NOT NULL
            AND "serviceLongitude" IS NOT NULL
            AND "serviceRadiusKm" IS NOT NULL
        )
    );

-- Validate intervention latitude.

ALTER TABLE "ServiceRequest"
    ADD CONSTRAINT "ServiceRequest_latitude_check"
    CHECK (
        "latitude" IS NULL
        OR "latitude" BETWEEN -90.0 AND 90.0
    );

-- Validate intervention longitude.

ALTER TABLE "ServiceRequest"
    ADD CONSTRAINT "ServiceRequest_longitude_check"
    CHECK (
        "longitude" IS NULL
        OR "longitude" BETWEEN -180.0 AND 180.0
    );

-- Intervention coordinates must be complete or absent.

ALTER TABLE "ServiceRequest"
    ADD CONSTRAINT "ServiceRequest_coordinates_complete_check"
    CHECK (
        (
            "latitude" IS NULL
            AND "longitude" IS NULL
        )
        OR
        (
            "latitude" IS NOT NULL
            AND "longitude" IS NOT NULL
        )
    );

COMMIT;
