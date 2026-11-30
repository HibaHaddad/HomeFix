\set ON_ERROR_STOP on

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- =====================================================
-- 1. Safety checks
-- =====================================================

DO $$
BEGIN
    IF current_database() <> 'homefix_stage16_restore_test' THEN
        RAISE EXCEPTION 'Unsafe database target';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM public."_prisma_migrations"
        WHERE finished_at IS NOT NULL
          AND rolled_back_at IS NULL
    ) <> 28 THEN
        RAISE EXCEPTION 'Expected 28 applied migrations';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM public."_prisma_migrations"
        WHERE finished_at IS NULL
          AND rolled_back_at IS NULL
    ) THEN
        RAISE EXCEPTION 'Failed migration detected';
    END IF;
END;
$$;

-- =====================================================
-- 2. Temporary tables
-- =====================================================

CREATE TEMP TABLE geo_user_test (
    LIKE public."User" INCLUDING CONSTRAINTS
);

CREATE TEMP TABLE geo_request_test (
    LIKE public."ServiceRequest" INCLUDING CONSTRAINTS
);

-- Remove unrelated columns from the temporary tables.
-- The original tables remain untouched.

DO $$
DECLARE
    column_record RECORD;
BEGIN
    FOR column_record IN
        SELECT attname
        FROM pg_attribute
        WHERE attrelid = 'pg_temp.geo_user_test'::regclass
          AND attnum > 0
          AND NOT attisdropped
          AND attname NOT IN (
              'serviceLatitude',
              'serviceLongitude',
              'serviceRadiusKm'
          )
    LOOP
        EXECUTE format(
            'ALTER TABLE pg_temp.geo_user_test DROP COLUMN %I',
            column_record.attname
        );
    END LOOP;

    FOR column_record IN
        SELECT attname
        FROM pg_attribute
        WHERE attrelid = 'pg_temp.geo_request_test'::regclass
          AND attnum > 0
          AND NOT attisdropped
          AND attname NOT IN (
              'latitude',
              'longitude'
          )
    LOOP
        EXECUTE format(
            'ALTER TABLE pg_temp.geo_request_test DROP COLUMN %I',
            column_record.attname
        );
    END LOOP;
END;
$$;

-- =====================================================
-- 3. Verify copied constraints
-- =====================================================

DO $$
DECLARE
    user_count INTEGER;
    request_count INTEGER;
    matching_count INTEGER;
BEGIN
    SELECT COUNT(*)
    INTO user_count
    FROM pg_constraint
    WHERE conrelid = 'pg_temp.geo_user_test'::regclass
      AND contype = 'c';

    SELECT COUNT(*)
    INTO request_count
    FROM pg_constraint
    WHERE conrelid = 'pg_temp.geo_request_test'::regclass
      AND contype = 'c';

    IF user_count <> 4 OR request_count <> 3 THEN
        RAISE EXCEPTION
            'Unexpected constraint counts: User=%, Request=%',
            user_count,
            request_count;
    END IF;

    SELECT COUNT(*)
    INTO matching_count
    FROM pg_constraint original
    JOIN pg_constraint copied
      ON original.conname = copied.conname
     AND pg_get_constraintdef(original.oid)
         = pg_get_constraintdef(copied.oid)
    WHERE original.contype = 'c'
      AND copied.contype = 'c'
      AND (
          (
              original.conrelid = 'public."User"'::regclass
              AND copied.conrelid =
                  'pg_temp.geo_user_test'::regclass
          )
          OR
          (
              original.conrelid =
                  'public."ServiceRequest"'::regclass
              AND copied.conrelid =
                  'pg_temp.geo_request_test'::regclass
          )
      );

    IF matching_count <> 7 THEN
        RAISE EXCEPTION
            'Copied constraints differ from original constraints';
    END IF;

    RAISE NOTICE 'Seven copied constraints verified';
END;
$$;

-- =====================================================
-- 4. Test result storage
-- =====================================================

CREATE TEMP TABLE geo_test_results (
    test_name TEXT PRIMARY KEY,
    expected_result TEXT NOT NULL,
    actual_result TEXT NOT NULL,
    expected_constraint TEXT,
    actual_constraint TEXT,
    sqlstate_code TEXT,
    passed BOOLEAN NOT NULL
);

-- =====================================================
-- 5. Professional geography test helper
-- =====================================================

CREATE FUNCTION pg_temp.test_user_geo(
    p_name TEXT,
    p_latitude DOUBLE PRECISION,
    p_longitude DOUBLE PRECISION,
    p_radius DOUBLE PRECISION,
    p_expected_constraint TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_constraint TEXT;
    v_state TEXT;
    v_actual TEXT;
    v_passed BOOLEAN;
BEGIN
    BEGIN
        INSERT INTO pg_temp.geo_user_test (
            "serviceLatitude",
            "serviceLongitude",
            "serviceRadiusKm"
        )
        VALUES (
            p_latitude,
            p_longitude,
            p_radius
        );

        v_actual := 'accepted';
        v_passed := p_expected_constraint IS NULL;

    EXCEPTION
        WHEN check_violation THEN
            GET STACKED DIAGNOSTICS
                v_constraint = CONSTRAINT_NAME,
                v_state = RETURNED_SQLSTATE;

            v_actual := 'rejected';

            v_passed := (
                p_expected_constraint IS NOT NULL
                AND v_constraint = p_expected_constraint
                AND v_state = '23514'
            );
    END;

    INSERT INTO pg_temp.geo_test_results
    VALUES (
        p_name,
        CASE
            WHEN p_expected_constraint IS NULL
            THEN 'accepted'
            ELSE 'rejected'
        END,
        v_actual,
        p_expected_constraint,
        v_constraint,
        v_state,
        COALESCE(v_passed, FALSE)
    );
END;
$$;

-- =====================================================
-- 6. Service request geography test helper
-- =====================================================

CREATE FUNCTION pg_temp.test_request_geo(
    p_name TEXT,
    p_latitude DOUBLE PRECISION,
    p_longitude DOUBLE PRECISION,
    p_expected_constraint TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
AS $$
DECLARE
    v_constraint TEXT;
    v_state TEXT;
    v_actual TEXT;
    v_passed BOOLEAN;
BEGIN
    BEGIN
        INSERT INTO pg_temp.geo_request_test (
            "latitude",
            "longitude"
        )
        VALUES (
            p_latitude,
            p_longitude
        );

        v_actual := 'accepted';
        v_passed := p_expected_constraint IS NULL;

    EXCEPTION
        WHEN check_violation THEN
            GET STACKED DIAGNOSTICS
                v_constraint = CONSTRAINT_NAME,
                v_state = RETURNED_SQLSTATE;

            v_actual := 'rejected';

            v_passed := (
                p_expected_constraint IS NOT NULL
                AND v_constraint = p_expected_constraint
                AND v_state = '23514'
            );
    END;

    INSERT INTO pg_temp.geo_test_results
    VALUES (
        p_name,
        CASE
            WHEN p_expected_constraint IS NULL
            THEN 'accepted'
            ELSE 'rejected'
        END,
        v_actual,
        p_expected_constraint,
        v_constraint,
        v_state,
        COALESCE(v_passed, FALSE)
    );
END;
$$;

-- =====================================================
-- 7. User valid cases: 8 tests
-- =====================================================

SELECT pg_temp.test_user_geo(
    'U01_valid_tunis', 36.8065, 10.1815, 15
);

SELECT pg_temp.test_user_geo(
    'U02_all_null', NULL, NULL, NULL
);

SELECT pg_temp.test_user_geo(
    'U03_min_latitude', -90, 10, 15
);

SELECT pg_temp.test_user_geo(
    'U04_max_latitude', 90, 10, 15
);

SELECT pg_temp.test_user_geo(
    'U05_min_longitude', 36, -180, 15
);

SELECT pg_temp.test_user_geo(
    'U06_max_longitude', 36, 180, 15
);

SELECT pg_temp.test_user_geo(
    'U07_min_radius', 36, 10, 1
);

SELECT pg_temp.test_user_geo(
    'U08_max_radius', 36, 10, 100
);

-- =====================================================
-- 8. User invalid boundaries: 8 tests
-- =====================================================

SELECT pg_temp.test_user_geo(
    'U09_latitude_too_low', -90.001, 10, 15,
    'User_serviceLatitude_check'
);

SELECT pg_temp.test_user_geo(
    'U10_latitude_too_high', 90.001, 10, 15,
    'User_serviceLatitude_check'
);

SELECT pg_temp.test_user_geo(
    'U11_longitude_too_low', 36, -180.001, 15,
    'User_serviceLongitude_check'
);

SELECT pg_temp.test_user_geo(
    'U12_longitude_too_high', 36, 180.001, 15,
    'User_serviceLongitude_check'
);

SELECT pg_temp.test_user_geo(
    'U13_negative_radius', 36, 10, -1,
    'User_serviceRadiusKm_check'
);

SELECT pg_temp.test_user_geo(
    'U14_zero_radius', 36, 10, 0,
    'User_serviceRadiusKm_check'
);

SELECT pg_temp.test_user_geo(
    'U15_radius_below_minimum', 36, 10, 0.999,
    'User_serviceRadiusKm_check'
);

SELECT pg_temp.test_user_geo(
    'U16_radius_above_maximum', 36, 10, 100.001,
    'User_serviceRadiusKm_check'
);

-- =====================================================
-- 9. User incomplete geography: 6 tests
-- =====================================================

SELECT pg_temp.test_user_geo(
    'U17_latitude_only', 36, NULL, NULL,
    'User_serviceArea_complete_check'
);

SELECT pg_temp.test_user_geo(
    'U18_longitude_only', NULL, 10, NULL,
    'User_serviceArea_complete_check'
);

SELECT pg_temp.test_user_geo(
    'U19_radius_only', NULL, NULL, 15,
    'User_serviceArea_complete_check'
);

SELECT pg_temp.test_user_geo(
    'U20_missing_radius', 36, 10, NULL,
    'User_serviceArea_complete_check'
);

SELECT pg_temp.test_user_geo(
    'U21_missing_longitude', 36, NULL, 15,
    'User_serviceArea_complete_check'
);

SELECT pg_temp.test_user_geo(
    'U22_missing_latitude', NULL, 10, 15,
    'User_serviceArea_complete_check'
);

-- =====================================================
-- 10. User non-finite values: 9 tests
-- =====================================================

SELECT pg_temp.test_user_geo(
    'U23_latitude_nan', 'NaN', 10, 15,
    'User_serviceLatitude_check'
);

SELECT pg_temp.test_user_geo(
    'U24_latitude_infinity', 'Infinity', 10, 15,
    'User_serviceLatitude_check'
);

SELECT pg_temp.test_user_geo(
    'U25_latitude_negative_infinity', '-Infinity', 10, 15,
    'User_serviceLatitude_check'
);

SELECT pg_temp.test_user_geo(
    'U26_longitude_nan', 36, 'NaN', 15,
    'User_serviceLongitude_check'
);

SELECT pg_temp.test_user_geo(
    'U27_longitude_infinity', 36, 'Infinity', 15,
    'User_serviceLongitude_check'
);

SELECT pg_temp.test_user_geo(
    'U28_longitude_negative_infinity', 36, '-Infinity', 15,
    'User_serviceLongitude_check'
);

SELECT pg_temp.test_user_geo(
    'U29_radius_nan', 36, 10, 'NaN',
    'User_serviceRadiusKm_check'
);

SELECT pg_temp.test_user_geo(
    'U30_radius_infinity', 36, 10, 'Infinity',
    'User_serviceRadiusKm_check'
);

SELECT pg_temp.test_user_geo(
    'U31_radius_negative_infinity', 36, 10, '-Infinity',
    'User_serviceRadiusKm_check'
);

-- =====================================================
-- 11. ServiceRequest valid cases: 6 tests
-- =====================================================

SELECT pg_temp.test_request_geo(
    'R01_valid_tunis', 36.8065, 10.1815
);

SELECT pg_temp.test_request_geo(
    'R02_all_null', NULL, NULL
);

SELECT pg_temp.test_request_geo(
    'R03_min_latitude', -90, 10
);

SELECT pg_temp.test_request_geo(
    'R04_max_latitude', 90, 10
);

SELECT pg_temp.test_request_geo(
    'R05_min_longitude', 36, -180
);

SELECT pg_temp.test_request_geo(
    'R06_max_longitude', 36, 180
);

-- =====================================================
-- 12. ServiceRequest invalid boundaries: 4 tests
-- =====================================================

SELECT pg_temp.test_request_geo(
    'R07_latitude_too_low', -90.001, 10,
    'ServiceRequest_latitude_check'
);

SELECT pg_temp.test_request_geo(
    'R08_latitude_too_high', 90.001, 10,
    'ServiceRequest_latitude_check'
);

SELECT pg_temp.test_request_geo(
    'R09_longitude_too_low', 36, -180.001,
    'ServiceRequest_longitude_check'
);

SELECT pg_temp.test_request_geo(
    'R10_longitude_too_high', 36, 180.001,
    'ServiceRequest_longitude_check'
);

-- =====================================================
-- 13. ServiceRequest incomplete coordinates: 2 tests
-- =====================================================

SELECT pg_temp.test_request_geo(
    'R11_missing_longitude', 36, NULL,
    'ServiceRequest_coordinates_complete_check'
);

SELECT pg_temp.test_request_geo(
    'R12_missing_latitude', NULL, 10,
    'ServiceRequest_coordinates_complete_check'
);

-- =====================================================
-- 14. ServiceRequest non-finite values: 6 tests
-- =====================================================

SELECT pg_temp.test_request_geo(
    'R13_latitude_nan', 'NaN', 10,
    'ServiceRequest_latitude_check'
);

SELECT pg_temp.test_request_geo(
    'R14_latitude_infinity', 'Infinity', 10,
    'ServiceRequest_latitude_check'
);

SELECT pg_temp.test_request_geo(
    'R15_latitude_negative_infinity', '-Infinity', 10,
    'ServiceRequest_latitude_check'
);

SELECT pg_temp.test_request_geo(
    'R16_longitude_nan', 36, 'NaN',
    'ServiceRequest_longitude_check'
);

SELECT pg_temp.test_request_geo(
    'R17_longitude_infinity', 36, 'Infinity',
    'ServiceRequest_longitude_check'
);

SELECT pg_temp.test_request_geo(
    'R18_longitude_negative_infinity', 36, '-Infinity',
    'ServiceRequest_longitude_check'
);

-- =====================================================
-- 15. Update tests: 4 tests
-- =====================================================

DO $$
DECLARE
    v_constraint TEXT;
    v_state TEXT;
    v_rows INTEGER;
BEGIN
    DELETE FROM pg_temp.geo_user_test;
    DELETE FROM pg_temp.geo_request_test;

    INSERT INTO pg_temp.geo_user_test
    VALUES (36.8065, 10.1815, 15);

    INSERT INTO pg_temp.geo_request_test
    VALUES (36.8065, 10.1815);

    -- Reject partial professional geography update.

    v_constraint := NULL;
    v_state := NULL;

    BEGIN
        UPDATE pg_temp.geo_user_test
        SET "serviceRadiusKm" = NULL;
    EXCEPTION
        WHEN check_violation THEN
            GET STACKED DIAGNOSTICS
                v_constraint = CONSTRAINT_NAME,
                v_state = RETURNED_SQLSTATE;
    END;

    INSERT INTO pg_temp.geo_test_results
    VALUES (
        'U32_reject_partial_update',
        'rejected',
        CASE
            WHEN v_state IS NULL THEN 'accepted'
            ELSE 'rejected'
        END,
        'User_serviceArea_complete_check',
        v_constraint,
        v_state,
        COALESCE(
            v_state = '23514'
            AND v_constraint = 'User_serviceArea_complete_check',
            FALSE
        )
    );

    -- Accept complete professional geography removal.

    UPDATE pg_temp.geo_user_test
    SET "serviceLatitude" = NULL,
        "serviceLongitude" = NULL,
        "serviceRadiusKm" = NULL;

    GET DIAGNOSTICS v_rows = ROW_COUNT;

    INSERT INTO pg_temp.geo_test_results
    VALUES (
        'U33_clear_complete_area',
        'accepted',
        'accepted',
        NULL,
        NULL,
        NULL,
        v_rows = 1
    );

    -- Reject partial service request update.

    v_constraint := NULL;
    v_state := NULL;

    BEGIN
        UPDATE pg_temp.geo_request_test
        SET "longitude" = NULL;
    EXCEPTION
        WHEN check_violation THEN
            GET STACKED DIAGNOSTICS
                v_constraint = CONSTRAINT_NAME,
                v_state = RETURNED_SQLSTATE;
    END;

    INSERT INTO pg_temp.geo_test_results
    VALUES (
        'R19_reject_partial_update',
        'rejected',
        CASE
            WHEN v_state IS NULL THEN 'accepted'
            ELSE 'rejected'
        END,
        'ServiceRequest_coordinates_complete_check',
        v_constraint,
        v_state,
        COALESCE(
            v_state = '23514'
            AND v_constraint =
                'ServiceRequest_coordinates_complete_check',
            FALSE
        )
    );

    -- Accept complete service request coordinate removal.

    UPDATE pg_temp.geo_request_test
    SET "latitude" = NULL,
        "longitude" = NULL;

    GET DIAGNOSTICS v_rows = ROW_COUNT;

    INSERT INTO pg_temp.geo_test_results
    VALUES (
        'R20_clear_coordinates',
        'accepted',
        'accepted',
        NULL,
        NULL,
        NULL,
        v_rows = 1
    );
END;
$$;

-- =====================================================
-- 16. Detailed test results
-- =====================================================

SELECT
    test_name,
    expected_result,
    actual_result,
    actual_constraint,
    sqlstate_code,
    passed
FROM pg_temp.geo_test_results
ORDER BY test_name;

-- =====================================================
-- 17. Summary
-- =====================================================

SELECT
    CASE
        WHEN test_name LIKE 'U%' THEN 'User'
        ELSE 'ServiceRequest'
    END AS entity,
    COUNT(*) AS total,
    COUNT(*) FILTER (WHERE passed) AS passed,
    COUNT(*) FILTER (WHERE NOT passed) AS failed
FROM pg_temp.geo_test_results
GROUP BY 1
ORDER BY 1;

SELECT
    COUNT(*) AS total_tests,
    COUNT(*) FILTER (WHERE passed) AS passed_tests,
    COUNT(*) FILTER (WHERE NOT passed) AS failed_tests
FROM pg_temp.geo_test_results;

-- =====================================================
-- 18. Final assertions
-- =====================================================

DO $$
DECLARE
    v_total INTEGER;
    v_failed INTEGER;
BEGIN
    SELECT COUNT(*),
           COUNT(*) FILTER (WHERE NOT passed)
    INTO v_total, v_failed
    FROM pg_temp.geo_test_results;

    IF v_total <> 53 THEN
        RAISE EXCEPTION
            'Expected 53 tests, received %', v_total;
    END IF;

    IF v_failed <> 0 THEN
        RAISE EXCEPTION
            '% geographic tests failed', v_failed;
    END IF;

    RAISE NOTICE 'ALL 53 GEOGRAPHIC TESTS PASSED';
END;
$$;

ROLLBACK;

SELECT 'STAGE 16.7.4 SQL TESTS PASSED' AS final_status;
