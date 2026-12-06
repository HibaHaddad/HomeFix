# HomeFix TN — Détection des commentaires toxiques

Ce dossier contient un service Python 3.12 indépendant de l’application Next.js. Les scripts préparent le corpus et évaluent les modèles scikit-learn. L’API FastAPI expose la politique V4 via `GET /health` et `POST /predict` et fonctionne sans connexion à PostgreSQL.

## Parcours des avis dans HomeFix TN

Le projet utilise le Next.js 16 App Router et Prisma 6 avec PostgreSQL. Les pages serveur chargent les avis via Prisma. Les composants interactifs appellent les Route Handlers de Next.js.

| Point d’entrée | Fonctionnement actuel |
| --- | --- |
| [Mes avis](../../src/app/dashboard/%5Bsection%5D/page.tsx), `/dashboard/avis` | [clientWorkspace](../../src/app/lib/client-workspace.ts) charge les avis du client et les interventions éligibles. [ClientWorkspace](../../src/components/client/ClientWorkspace.tsx) affiche la section avec [ClientReviews](../../src/components/client/ClientBilling.tsx) et [ReviewEditor](../../src/components/client/ReviewEditor.tsx). |
| [POST /api/client/espace](../../src/app/api/client/espace/route.ts) | Les actions `review.create` et `review.update` passent par [workspace-mutations](../../src/app/lib/workspace-mutations.ts). Le serveur vérifie que le client est propriétaire de l’intervention, que celle-ci est terminée et confirmée, et que le paiement est confirmé. Un seul avis est permis par intervention. Une note ou un texte suffit, et l’édition est possible pendant sept jours à compter de la création. |
| [Avis et modération](../../src/app/admin/avis/page.tsx), `/admin/avis` | La page protégée lit les avis et les signalements ouverts via [adminReviews](../../src/app/lib/admin-operations.ts), avec recherche, filtres et pagination. |
| [POST /api/reviews/[id]/report](../../src/app/api/reviews/%5Bid%5D/report/route.ts) | Le client auteur ou le professionnel concerné peut signaler un avis publié. Un seul signalement par compte et par avis est enregistré. |
| [POST /api/admin/avis/[id]/moderation](../../src/app/api/admin/avis/%5Bid%5D/moderation/route.ts) | L’admin peut masquer ou (re)publier un avis, ou classer ses signalements. La décision est auditée. Modifier un avis masqué dans « Mes avis » le laisse masqué. |

Dans le [schéma Prisma](../../prisma/schema.prisma), `ProfessionalReview.comment` contient le texte de l’avis, parfois vide pour un avis avec note seule. `rating` est facultatif. Les champs `published`, `moderationStatus` (`NONE`, `HIDDEN`, `APPROVED`) et `moderationReason` décrivent la publication et la modération. `ReviewReport` relie les signalements à l’avis via `reviewId` et conserve leur motif et leur statut (`OPEN`, `RESOLVED`, `DISMISSED`). Le texte de l’avis est modifiable et le modèle conserve sa version courante.

## Installation locale

Depuis la racine du dépôt, sous PowerShell avec Python 3.12 disponible via `python` :

```powershell
Set-Location ml-service/toxic_reviews
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

Pour démarrer FastAPI, suivre l’étape 6 ci-dessous.

| Emplacement | Rôle |
| --- | --- |
| `api/` | Application FastAPI, configuration du service et chargement du pipeline V4. |
| `data/` | Sources publiques mises en cache, partitions, rapport et fichiers d’annotation. Le contenu est ignoré par Git. |
| `training/` | Scripts de préparation, exemples fictifs et modèle de journal d’annotation. |
| `preprocessing.py` | Nettoyage réutilisable des commentaires en français, en tunisien écrit en arabe et en Arabizi. |
| `models/` | Pipelines et rapports locaux. Le déploiement utilise les deux artefacts V4 versionnés dans Git. |
| `requirements.txt` | Dépendances Python installées dans l’environnement virtuel. |

## Étape 2 · Préparer le corpus

Depuis `ml-service/toxic_reviews/` :

```powershell
.\.venv\Scripts\python.exe training/prepare_dataset.py --fetch-public
```

Après le premier téléchargement, relancer la commande sans `--fetch-public` pour utiliser les fichiers mis en cache. La commande `--synthetic-only` permet de préparer un lot entièrement fictif, par exemple avec `--output-dir data/synthetic_only` pour conserver les sorties du lot principal. Avec les mêmes entrées et la graine par défaut `42`, les CSV restent identiques.

La préparation produit `data/dataset.csv`, `data/train.csv`, `data/val.csv` et `data/test.csv` avec les colonnes `text`, `label`, `language` et `source`. Le fichier `data/dataset_report.md` détaille les effectifs et les contrôles. Les langues sont `fr` pour le français, `aeb-Arab` pour le tunisien en alphabet arabe et `aeb-Latn` pour l’Arabizi.

| Source | Labels et échantillonnage |
| --- | --- |
| `public_mlma_fr` | Tweets français. `normal` devient 0 et `offensive`, `abusive`, `hateful` et `disrespectful` deviennent 1. Les labels composites et `fearful` sont écartés. Licence MIT indiquée par la fiche de données. [Corpus original et citation](https://huggingface.co/datasets/nedjmaou/MLMA_hate_speech) |
| `public_toxifrench_fr` | Commentaires français issus des 800 premières lignes de la partition d’entraînement d’origine. `non` devient 0 et `oui` devient 1. Seuls le commentaire et le label sont importés. La fiche indique une licence MIT et l’article décrit une annotation en partie automatisée. [Corpus original](https://huggingface.co/datasets/AxelDlv00/ToxiFrench) · [Article](https://arxiv.org/abs/2508.11281) |
| `synthetic_homefix_v1` | Avis fictifs sur des prestations à domicile, générés pour ce projet. Les trois langues couvrent des avis positifs, des critiques légitimes et des attaques. [Exemples synthétiques](training/synthetic_examples.csv) |

Par défaut, le script échantillonne au plus 30 commentaires par classe et par source publique. Le lot est équilibré pour vérifier la préparation. Les commentaires publics ne reflètent pas le vocabulaire des avis HomeFix et les deux variantes tunisiennes proviennent d’exemples fictifs. Le lot ne permet pas d’estimer des performances sur de vrais avis tunisiens.

Le script retire les liens, mentions et coordonnées détectables par motif, puis écarte les textes vides, très courts ou hors format. Il recherche les doublons entre toutes les sources sélectionnées après normalisation des accents, espaces, ponctuation et variantes de lettres arabes. La similarité de caractères détecte des variantes de surface (seuil de 0,88) et une translittération simplifiée rapproche les écritures tunisiennes (seuil de 0,92). Un seul commentaire représente chaque groupe de variantes. Les groupes aux labels contradictoires restent en attente de relecture. Les reformulations uniquement sémantiques nécessitent une vérification humaine.

La répartition 70/15/15 utilise des nombres entiers de lignes, avec stratification par langue et classe, puis par source lorsque les effectifs le permettent. Le script vérifie l’absence de doublons détectés entre partitions avant l’export. Aucun avis PostgreSQL n’entre dans ce traitement.

### Vérifier et corriger les labels

1. Consulter `data/annotation_queue.csv`. La colonne `initial_label` contient le label proposé et `disposition` indique si la ligne a été retenue, écartée comme doublon ou mise en attente pour conflit de labels. Les mentions, liens et coordonnées masqués par le script peuvent laisser des noms dans le texte libre, à repérer en relecture.
2. Copier le `review_id` dans `data/annotations.csv`. Utiliser `confirm` pour confirmer le label, `correct` avec `manually_assigned_label` égal à `0` ou `1` pour le corriger, et `exclude` pour exclure une ligne ou une reformulation repérée manuellement. Laisser le label manuel vide pour `confirm` et `exclude`. La colonne `notes` permet d’indiquer le motif.
3. Relancer la préparation pour appliquer le journal avant le nettoyage final et la séparation. Le script préserve le journal et régénère le fichier de relecture. Une fois les partitions validées, conserver une copie pour que les évaluations suivantes utilisent le même lot de test.

## Étape 3 · Prétraiter les commentaires

Depuis `ml-service/toxic_reviews/` :

```powershell
.\.venv\Scripts\python.exe -m training.preprocess_datasets
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Le script lit les trois partitions de l’étape 2 et écrit leurs copies dans `data/preprocessed/`. Chaque copie ajoute `clean_text` et conserve toutes les colonnes d’origine, y compris `text`, ainsi que l’ordre des lignes. Le rapport `data/preprocessed/preprocessing_report.md` présente des exemples avant/après, des compteurs par partition et par langue, et les collisions exactes éventuelles de `clean_text` entre partitions. Les lignes vides après nettoyage restent présentes et sont comptées.

La fonction `preprocess_text(text)` de [preprocessing.py](preprocessing.py) applique le même traitement à tous les commentaires, même lorsqu’ils mélangent les écritures. Elle utilise Unicode NFC, harmonise les apostrophes, certains caractères arabes de présentation, les variantes de clavier et les chiffres de formes différentes. Elle retire les liens commençant par `http://`, `https://` ou `www.`, les caractères invisibles parasites et le tatweel arabe. Les accents, la casse, les négations, les chiffres significatifs de l’Arabizi, les émoticônes et les marques d’insulte masquée comme l’astérisque sont conservés. Le nettoyage s’applique à chaque texte indépendamment, sans étape d’ajustement sur le corpus.

## Étape 4 · Entraîner et tester le modèle

Depuis `ml-service/toxic_reviews/`, avec les trois CSV de l’étape 3 disponibles dans `data/preprocessed/` :

```powershell
.\.venv\Scripts\python.exe -m training.train_model
.\.venv\Scripts\python.exe predict.py "Le technicien est arrivé en retard et la fuite persiste."
```

Le script compare Logistic Regression et Linear SVM avec du TF-IDF sur les unigrammes et bigrammes de mots, avec ou sans n-grammes de caractères de longueur 3 à 5. Chaque combinaison est essayée pour `C` égal à `0.1`, `1` et `10`. Chaque ajustement, y compris la calibration sigmoïde en quatre plis et le calcul du TF-IDF dans ces plis, utilise uniquement `train.csv`. Le F1 de la classe toxique sur `val.csv` détermine le modèle retenu, avec la précision puis l’accuracy pour départager les égalités. Le script ouvre `test.csv` après la sélection pour évaluer le pipeline retenu.

`models/toxicity_pipeline.joblib` contient le prétraitement de l’étape 3, le TF-IDF et le classificateur calibré. `predict.py` prend une phrase brute et renvoie en JSON le label, sa classe et, si disponible, `score_toxicite` entre 0 et 1. Charger l’artefact local avec le même environnement Python que pour l’entraînement. Le [guide de persistance de scikit-learn](https://scikit-learn.org/stable/model_persistence.html) détaille la compatibilité entre versions.

Le rapport `models/training_report.md` contient les métriques de validation, les résultats du test final, les matrices de confusion et les faux positifs. Les probabilités sont calibrées sur le petit corpus disponible. Les labels restent à valider manuellement, et les résultats tunisiens concernent les exemples synthétiques du projet.

## Étape 5 · Évaluer le pipeline sauvegardé

Le script lit uniquement `data/processed/test.csv`, une copie à l’identique de la partition de test issue de l’étape 3 et déjà utilisée pour l’évaluation finale après sélection à l’étape 4. Pour recréer ce chemin sur une nouvelle installation, depuis `ml-service/toxic_reviews/` :

```powershell
if (-not (Test-Path -LiteralPath 'data/processed/test.csv')) {
    New-Item -ItemType Directory -Path 'data/processed' -Force | Out-Null
    Copy-Item -LiteralPath 'data/preprocessed/test.csv' -Destination 'data/processed/test.csv'
}
.\.venv\Scripts\python.exe -m training.evaluate_model
.\.venv\Scripts\python.exe predict.py "La fuite persiste." "Ya 7mar, oskot."
```

L’évaluation charge le pipeline Joblib et utilise sa règle de décision fixée à l’étape 4. Elle produit `models/evaluation_report.md`, `models/confusion_matrix.png` et, avec des scores continus, `models/precision_recall.png`. Le rapport détaille les métriques par classe, les erreurs par langue et le contrôle ciblé des critiques factuelles. `predict.py` accepte plusieurs arguments et renvoie les prédictions dans le même ordre. Un argument unique conserve le format JSON de l’étape 4.

## Expérience v2 · Corpus enrichi et seuil de modération

Depuis `ml-service/toxic_reviews/`, après installation des dépendances et préparation des données historiques :

```powershell
.\.venv\Scripts\python.exe -m training.prepare_v2 --fetch-public
.\.venv\Scripts\python.exe -m training.train_v2
.\.venv\Scripts\python.exe predict.py --model models/v2/toxicity_pipeline.joblib "La fuite persiste."
```

Les fichiers de données et leurs empreintes sont conservés dans `data/v2/`. Le nouveau test contient des commentaires publics annotés et des scénarios de prestations fictifs indiqués dans la colonne `origin`. Le journal `training/v2_tunizi_annotations.csv` contient uniquement les décisions provisoires de relecture par l’assistant et les numéros de ligne du fichier TUNIZI vérifié par empreinte. Les labels de polarité originaux ne sont pas réutilisés. Les exemples du test historique servent uniquement à exclure les doublons pendant la préparation et restent disponibles comme référence.

La v2 compare mots, caractères et leur combinaison avec une validation croisée groupée en quatre plis sur Train. Le choix du modèle, des hyperparamètres et du seuil utilise uniquement Validation. L’artefact `models/v2/toxicity_pipeline.joblib` intègre le seuil et le rapport `models/v2/improvement_report.md` compare les deux versions sur le même nouveau test. Le pipeline historique reste disponible à son chemin d’origine.

## Expérience V3 · Priorité aux faux positifs

Depuis `ml-service/toxic_reviews/`, avec le corpus et le modèle V2 disponibles :

```powershell
.\.venv\Scripts\python.exe -m training.prepare_v3
.\.venv\Scripts\python.exe -m training.train_v3
.\.venv\Scripts\python.exe predict.py --model models/v3/toxicity_pipeline.joblib "Je ne recommande pas cette réparation."
```

`training.prepare_v3 --audit-only` génère l’audit et le CSV des 93 faux positifs V2 sans préparer les lots ni lancer l’entraînement. Les textes publics de l’audit sont reformulés en français pour retirer les identifiants. Les avis de relecture et les labels de référence sont indiqués dans des colonnes distinctes. Le journal `v3_dev_label_review.csv` documente les décisions appliquées uniquement au développement V3. Les cas ambigus repérés sans décision sont écartés. La relecture a été effectuée par l’assistant.

Les trois lots et leurs empreintes sont conservés dans `data/v3/`. Le nouveau test reprend des lignes publiques inutilisées et des scénarios fictifs indépendants. `training.train_v3` compare 36 configurations avec validation croisée groupée. Le seuil est choisi sur Validation avec un rappel toxique d’au moins 60 %, un taux de faux positifs d’au plus 25 % et un taux de critiques respectueuses signalées d’au plus 20 %. Parmi les points admissibles, la précision toxique est le premier critère. Le seuil est inclus dans le pipeline Joblib. Le [rapport comparatif V3](models/v3/amelioration-V3.md) présente les résultats sur le nouveau test.

## V4 · Trois niveaux de suspicion

Depuis `ml-service/toxic_reviews/`, avec les modèles et les données V2/V3 disponibles :

```powershell
.\.venv\Scripts\python.exe -m training.prepare_v4
.\.venv\Scripts\python.exe -m training.triage_v4 select
.\.venv\Scripts\python.exe -m training.triage_v4 evaluate
.\.venv\Scripts\python.exe -m training.triage_v4 predict "La réparation me déçoit."
```

`select` charge la validation V3 et compare les scores des deux modèles sauvegardés. Il enregistre le modèle source, ses empreintes, les deux seuils et les actions prévues dans `models/v4/decision.json`. `evaluate` applique la décision figée au nouveau test de `data/v4/` et génère `models/v4/rapport-V4.md`. Les seuils binaires de V2/V3 sont conservés pour la comparaison.

Le niveau faible prévoit la publication normale. Le niveau intermédiaire prévoit la publication et un signalement discret à l’admin. Le niveau fort prévoit de mettre le texte en attente d’une décision humaine. La note est conservée dans tous les cas. `predict` affiche les actions prévues localement sans écrire dans HomeFix.

## Étape 6 · API FastAPI V4

### Démarrer en local, sans Docker

Depuis `ml-service/toxic_reviews/` après l’installation des dépendances :

```powershell
if (-not (Test-Path -LiteralPath .env)) {
    Copy-Item -LiteralPath .env.example -Destination .env
}
```

Renseigner `TOXIC_REVIEWS_API_KEY` dans `.env` avec un secret local. Pour générer une clé sans l’afficher dans le terminal, exécuter la commande suivante et coller la valeur dans `.env`. Ce secret est destiné au serveur et au test Swagger local.

```powershell
Set-Clipboard -Value (& .\.venv\Scripts\python.exe -c "import secrets; print(secrets.token_urlsafe(32))")
```

Après avoir enregistré `.env`, démarrer le service :

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 127.0.0.1 --port 8000 --env-file .env --no-access-log
```

| Variable | Effet |
| --- | --- |
| `TOXIC_REVIEWS_API_KEY` | Secret attendu dans l’en-tête `X-API-Key` pour chaque prédiction. |
| `TOXIC_REVIEWS_MAX_TEXT_LENGTH` | Taille maximale du champ `text` avant normalisation, en caractères. Valeur par défaut de 3 000. |
| `TOXIC_REVIEWS_CORS_ORIGINS` | Origines HTTP(S) explicites séparées par des virgules. Une liste vide désactive l’accès CORS depuis une autre origine. |
| `TOXIC_REVIEWS_MODEL_CONFIG` | Chemin optionnel de `decision.json`. Le défaut est `models/v4/decision.json`. Le chemin du pipeline est résolu depuis ce fichier et son empreinte est vérifiée au démarrage. |

La V4 référence le pipeline Joblib sauvegardé à l’étape précédente. Les dépendances Joblib et scikit-learn sont fixées aux versions utilisées pour cet artefact. Chaque processus charge le pipeline une fois au démarrage, puis passe le texte brut à son `predict_proba`, qui applique le prétraitement du pipeline. Utiliser la configuration et le fichier Joblib locaux de confiance.

### Déployer sur Render

Dans le service Python, régler le répertoire racine sur `ml-service/toxic_reviews` et la variable `PYTHON_VERSION` sur `3.12.10`.

- Build Command `pip install -r requirements.txt`
- Start Command `uvicorn api.main:app --host 0.0.0.0 --port $PORT --workers 1`
- Health Check Path `/health`

La branche déployée doit contenir `models/v4/decision.json` et `models/v3/toxicity_pipeline.joblib`. La configuration V4 référence ce pipeline et vérifie son empreinte SHA-256 au démarrage.

### Tester depuis Swagger

1. Ouvrir [Swagger](http://127.0.0.1:8000/docs), ouvrir **GET /health**, puis cliquer sur **Try it out** et **Execute**. Le code `200` et `model_loaded: true` indiquent que le service peut recevoir les prédictions.
2. Cliquer sur **Authorize**, coller la valeur de `TOXIC_REVIEWS_API_KEY` dans **HomeFixApiKey**, puis confirmer.
3. Ouvrir **POST /predict**, cliquer sur **Try it out**, saisir le JSON ci-dessous et cliquer sur **Execute**.

```json
{
  "text": "Ce plombier est un idiot !"
}
```

| Niveau | `is_flagged` | `recommended_action` |
| --- | --- | --- |
| `low` | `false` | `publish` |
| `medium` | `true` | `publish_and_flag` |
| `high` | `true` | `pending_moderation` |

La réponse contient aussi `toxicity_score`, la probabilité de la classe toxique utilisée pour appliquer les seuils du fichier V4, et `model_version` égal à `v4`. L’action proposée reste une recommandation pour le circuit de modération humaine.

Le service renvoie `401` si la clé d’appel est absente ou invalide, `422` si le JSON ou le texte est invalide, et `503` si le pipeline ou la clé serveur manque, ou si l’inférence échoue. Les erreurs de validation omettent les valeurs reçues. La commande de lancement désactive le journal d’accès Uvicorn.

### Exécuter les tests

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
```

Les tests d’intégration utilisent le pipeline sauvegardé pour les trois niveaux. Les tests de frontière injectent uniquement des probabilités contrôlées pour vérifier l’inclusion exacte des deux seuils.

### Diagnostiquer une prédiction V4

`predict.py` charge par défaut l’artefact historique. Pour comparer sa probabilité de la classe 1 à l’API V4 de ce projet, passer le pipeline référencé dans `models/v4/decision.json` :

```powershell
.\.venv\Scripts\python.exe predict.py --model models/v3/toxicity_pipeline.joblib "Le plombier est arrivé en retard, je suis déçu."
.\.venv\Scripts\python.exe -m training.triage_v4 predict "Le plombier est arrivé en retard, je suis déçu."
```

Le premier résultat utilise la décision binaire du pipeline. Le second applique à la même probabilité les niveaux V4. Pour reproduire l’audit des 54 cas manuels, avec les dépendances de test installées, exécuter `python -m training.audit_v4_api`. L’option `--verify-local-server` vérifie également la réponse du serveur déjà lancé sur le port 8000. Le rapport et le CSV détaillé sont générés dans `models/v4/`. Conserver le corpus de diagnostic hors des futures données d’entraînement.

## Source PostgreSQL pour un futur corpus interne

L’inventaire local effectué en lecture seule a compté **2 avis, dont 1 commentaire textuel publié, et 0 signalement**. Ce volume permet de valider le parcours des données. Il faudra constituer un corpus plus large et l’annoter avant d’entraîner et d’évaluer un modèle.

Pour un futur export, ouvrir `psql -X -v ON_ERROR_STOP=1` depuis ce dossier avec un compte PostgreSQL en lecture seule sur la base autorisée. L’exemple suppose le schéma `public`. `COPY TO STDOUT` envoie le CSV côté client et `\g` l’écrit dans le fichier local indiqué. Le filtre retient les avis contenant au moins un caractère non blanc, quelle que soit leur visibilité. [Transactions PostgreSQL en lecture seule](https://www.postgresql.org/docs/current/sql-set-transaction.html) · [Documentation de COPY](https://www.postgresql.org/docs/current/sql-copy.html).

```sql
BEGIN READ ONLY;

COPY (
    SELECT r."id" AS review_id,
           r."comment" AS comment,
           r."rating" AS rating,
           r."published" AS published,
           r."moderationStatus" AS moderation_status,
           r."updatedAt" AS updated_at,
           (SELECT count(*) FROM public."ReviewReport" s
            WHERE s."reviewId" = r."id") AS report_count
    FROM public."ProfessionalReview" r
    WHERE r."comment" ~ '[^[:space:]]'
    ORDER BY r."id"
) TO STDOUT WITH (FORMAT csv, HEADER true, ENCODING 'UTF8')
\g data/reviews_raw.csv

ROLLBACK;
```

L’extraction se limite au commentaire, à son identifiant et aux métadonnées de sélection. Avant annotation, masquer les noms, coordonnées et autres données personnelles éventuellement saisis dans le texte libre. Garder l’identifiant et la date de mise à jour pour vérifier que l’annotation correspond bien à la version exportée. La note, le statut de publication et les signalements peuvent guider l’échantillonnage. Les labels de toxicité devront venir d’une annotation humaine du texte, et le futur classifieur utilisera le commentaire comme entrée.

## Consignes d’annotation

Prévoir des exemples en français, en tunisien (derja) en alphabet arabe, en Arabizi (alphabet latin et chiffres), et en français mêlé au tunisien. Couvrir les accents, les graphies variables, les chiffres utilisés comme lettres et les mots partiellement masqués. Garder les informations de langue ou de graphie pour mesurer les performances sur chaque groupe.

| Cas | Exemple fictif et décision proposée |
| --- | --- |
| Critique légitime | « Il est arrivé deux heures en retard et la fuite est toujours là. » et « El khidma ma kamletch » (le travail n’a pas été terminé) décrivent la prestation. Classer comme non toxique, même avec une note basse. |
| Gros mot sans attaque | « Merde, la fuite est revenue. » exprime la frustration sans viser une personne. Pour ce lot binaire, classer 0 et signaler la grossièreté dans les notes si nécessaire. |
| Attaque personnelle ou propos irrespectueux | « Tu es un idiot » ou « Enti bhim » / « إنتي بهيم » visent une personne. Classer comme toxique, même dans un avis qui décrit aussi un problème réel. |
| Contexte ambigu | Une insulte citée pour rapporter les propos de quelqu’un, ou une expression sarcastique difficile à interpréter, demande une relecture humaine. |

Lors de l’entraînement ultérieur, une première approche scikit-learn pourra combiner des n-grammes de mots et de caractères pondérés par TF-IDF. Les mots et leurs séquences capturent une partie du contexte. Les caractères aident à traiter les variantes orthographiques et les mots tronqués.

Pour la première évaluation, réserver des critiques négatives formulées sans attaque et vérifier les faux positifs sur ces avis. Mesurer la précision et le rappel par langue ou graphie, et garder les doublons et variantes d’un même commentaire dans le même groupe lors du découpage du corpus. Une future prédiction servira à prioriser la relecture par un modérateur.
