
from math import radians, sin, cos, asin, sqrt, isfinite


def haversine(lat1, lon1, lat2, lon2):

    # Validation des coordonnees
    for lat, lon in [(lat1, lon1), (lat2, lon2)]:

        if not (
            isfinite(lat)
            and isfinite(lon)
            and -90 <= lat <= 90
            and -180 <= lon <= 180
        ):
            raise ValueError("Coordonnees invalides")

    # Conversion en radians
    a = radians(lat1)
    b = radians(lat2)

    # Formule de Haversine
    h = (
        sin((b - a) / 2) ** 2
        + cos(a) * cos(b)
        * sin(radians(lon2 - lon1) / 2) ** 2
    )

    # Rayon terrestre moyen en kilometres
    earth_radius = 6371.0088

    return (
        earth_radius
        * 2
        * asin(sqrt(min(1, max(0, h))))
    )

