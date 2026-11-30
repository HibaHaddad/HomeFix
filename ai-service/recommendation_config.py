
"""
Configuration du systeme de recommandation HomeFix V3.

Les parametres sont provisoires et devront etre
valides sur les donnees de validation.
"""

# ==========================================
# 1. CONFIGURATION GEOGRAPHIQUE
# ==========================================

DEFAULT_SEARCH_RADIUS_KM = 15.0

MIN_SEARCH_RADIUS_KM = 1.0

MAX_SEARCH_RADIUS_KM = 30.0

SUPPORTED_SEARCH_RADII_KM = (
    5.0,
    10.0,
    15.0,
    20.0,
    30.0
)


# ==========================================
# 2. CONFIGURATION DES RECOMMANDATIONS
# ==========================================

DEFAULT_TOP_K = 5

MAX_TOP_K = 20


# ==========================================
# 3. CONFIGURATION REPRODUCTIBILITE
# ==========================================

RANDOM_STATE = 42

