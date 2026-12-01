import test from "node:test";
import assert from "node:assert/strict";

import {
  validateOptionalCoordinates,
  validateProfessionalServiceArea,
  validateServiceRadius,
} from "../src/lib/geographic-validation.ts";

test("absent coordinates preserve backward compatibility", () => {
  assert.equal(
    validateOptionalCoordinates(undefined, undefined),
    undefined
  );
});

test("null coordinates clear the location", () => {
  assert.deepEqual(
    validateOptionalCoordinates(null, null),
    { latitude: null, longitude: null }
  );
});

test("valid Tunis coordinates are accepted", () => {
  assert.deepEqual(
    validateOptionalCoordinates(36.8065, 10.1815),
    { latitude: 36.8065, longitude: 10.1815 }
  );
});

test("zero coordinates are valid", () => {
  assert.deepEqual(
    validateOptionalCoordinates(0, 0),
    { latitude: 0, longitude: 0 }
  );
});

test("coordinate boundaries are accepted", () => {
  for (const latitude of [-90, 90]) {
    for (const longitude of [-180, 180]) {
      assert.deepEqual(
        validateOptionalCoordinates(latitude, longitude),
        { latitude, longitude }
      );
    }
  }
});

const invalidCoordinates = [
  [91, 10],
  [-91, 10],
  [36, 181],
  [36, -181],
  [NaN, 10],
  [36, NaN],
  [Infinity, 10],
  [36, -Infinity],
  ["36", 10],
  [36, "10"],
  [true, 10],
  [36, false],
  [36, undefined],
  [undefined, 10],
  [null, 10],
  [36, null],
  [undefined, null],
  [null, undefined],
];

for (const [index, values] of invalidCoordinates.entries()) {
  test(`invalid coordinate pair ${index + 1} is rejected`, () => {
    assert.throws(
      () => validateOptionalCoordinates(...values),
      /GPS invalides/
    );
  });
}

test("missing service area does not modify the profile", () => {
  assert.equal(
    validateProfessionalServiceArea(
      undefined,
      undefined,
      undefined
    ),
    undefined
  );
});

test("service area can be cleared", () => {
  assert.deepEqual(
    validateProfessionalServiceArea(null, null, null),
    {
      serviceLatitude: null,
      serviceLongitude: null,
      serviceRadiusKm: null,
    }
  );
});

test("valid professional service area is accepted", () => {
  assert.deepEqual(
    validateProfessionalServiceArea(36.8, 10.2, 15),
    {
      serviceLatitude: 36.8,
      serviceLongitude: 10.2,
      serviceRadiusKm: 15,
    }
  );
});

test("minimum and maximum service radii are accepted", () => {
  assert.equal(validateServiceRadius(1), 1);
  assert.equal(validateServiceRadius(100), 100);
});

test("decimal service radius is accepted", () => {
  assert.equal(validateServiceRadius(12.5), 12.5);
});

const invalidRadii = [
  0,
  -1,
  0.99,
  100.01,
  101,
  NaN,
  Infinity,
  -Infinity,
  "15",
  true,
  null,
  undefined,
];

for (const [index, radius] of invalidRadii.entries()) {
  test(`invalid service radius ${index + 1} is rejected`, () => {
    assert.throws(
      () => validateServiceRadius(radius),
      /rayon/
    );
  });
}

const incompleteAreas = [
  [36, 10, undefined],
  [36, 10, null],
  [36, undefined, 15],
  [undefined, 10, 15],
  [null, null, 15],
  [36, null, 15],
  [null, 10, 15],
  [undefined, undefined, 15],
  [null, null, undefined],
];

for (const [index, area] of incompleteAreas.entries()) {
  test(`incomplete service area ${index + 1} is rejected`, () => {
    assert.throws(
      () => validateProfessionalServiceArea(...area)
    );
  });
}
