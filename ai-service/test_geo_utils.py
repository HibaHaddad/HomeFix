
import unittest

from geo_utils import haversine


class GeoTests(unittest.TestCase):

    def test_zero(self):
        self.assertEqual(
            haversine(36, 10, 36, 10),
            0
        )

    def test_known(self):
        self.assertAlmostEqual(
            haversine(0, 0, 0, 1),
            111.195,
            places=3
        )

    def test_symmetry(self):
        self.assertAlmostEqual(
            haversine(36, 10, 35, 11),
            haversine(35, 11, 36, 10)
        )

    def test_invalid(self):
        for lat, lon in [
            (91, 10),
            (36, 181),
            (float("nan"), 10)
        ]:
            with self.assertRaises(ValueError):
                haversine(lat, lon, 36, 10)

    def test_antimeridian(self):
        self.assertAlmostEqual(
            haversine(0, 179, 0, -179),
            222.390,
            places=3
        )


if __name__ == "__main__":
    unittest.main()

