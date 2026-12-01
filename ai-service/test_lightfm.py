import numpy as np
from scipy.sparse import coo_matrix
from lightfm import LightFM

print("Création d'une petite matrice...", flush=True)

data = np.array([1, 1, 1, 1, 1, 1], dtype=np.int32)
rows = np.array([0, 0, 1, 1, 2, 2])
cols = np.array([0, 1, 1, 2, 2, 3])

matrix = coo_matrix(
    (data, (rows, cols)),
    shape=(3, 4),
    dtype=np.int32
).tocsr()

print("Matrice créée :", matrix.shape, flush=True)

model = LightFM(
    no_components=5,
    loss="warp",
    random_state=42
)

print("Début du test WARP...", flush=True)

model.fit(
    matrix,
    epochs=1,
    num_threads=1,
    verbose=True
)

print("TEST REUSSI : LightFM fonctionne !", flush=True)
