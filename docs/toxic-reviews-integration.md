# Avis et modération V4 dans HomeFix TN

## Configuration locale

Configurer le fichier `.env` de la racine à partir de `config/toxic-reviews.env.example`. Utiliser l’URL de base FastAPI et la même clé que dans `ml-service/toxic_reviews/.env`. Ces deux variables sont réservées au serveur Next.js.

```dotenv
TOXIC_REVIEWS_API_URL=http://127.0.0.1:8000
TOXIC_REVIEWS_API_KEY=
```

Renseigner la valeur de la clé dans le fichier local, puis exécuter les commandes suivantes. Sous Windows, arrêter au préalable le serveur Next.js s’il verrouille le moteur Prisma pendant la génération.

```powershell
npx prisma migrate deploy
npm run db:generate
npm run dev
```

## Publication et modération

Un client connecté peut déposer plusieurs avis depuis **Voir profil → Avis clients → Laisser un avis**. Chaque nouvel avis référence le professionnel. **Mes avis** affiche les avis de leur auteur, y compris les avis historiques, et permet de les modifier pendant sept jours. Une note sans texte est publiée directement. Pour un nouveau texte ou un texte modifié, Next.js enregistre l’avis et appelle `POST /predict` côté serveur avec un délai maximal de deux secondes. Seul le commentaire est transmis au service.

| Résultat | Commentaire | Note | Modération Admin |
| --- | --- | --- | --- |
| `low` | Publié | Comptabilisée si elle existe | Publication normale |
| `medium` | Publié | Comptabilisée si elle existe | Signalement interne dans **Signalés** |
| `high` | En attente | Comptabilisée si elle existe | Signalement interne. Publier ou masquer le commentaire après lecture |
| Service indisponible ou réponse invalide | En attente d’analyse | Comptabilisée si elle existe | Dans **Non publiés**, ouvrir le menu et choisir **Relancer l’analyse V4** |

Pour vérifier le mode dégradé, arrêter FastAPI, envoyer un avis avec une note et un commentaire, vérifier la note sur le profil professionnel et l’absence du texte, puis redémarrer FastAPI et relancer l’analyse depuis **Admin → Avis et modération**. Un résultat tardif est appliqué uniquement à la version du texte qu’il a analysée tant que l’avis attend son résultat. Le signalement automatique est unique par avis. Le classement d’un signalement ne publie pas automatiquement un commentaire en attente.

La migration ajoute les champs du résultat V4 et un identifiant d’analyse. Les avis existants gardent leurs valeurs et leur état de publication. Les signalements manuels gardent leur auteur et leur contrainte d’unicité par avis et par auteur.

## Tests

```powershell
npm run build
node --import dotenv/config --import ./tests/helpers/register-ts.mjs --test tests/toxic-reviews.integration.test.mjs
```

Le test lance une instance Next.js isolée et utilise PostgreSQL avec ses propres données temporaires. Il répond avec un double HTTP pour déclencher les trois niveaux et simuler les erreurs. Définir `TOXIC_REVIEWS_TEST_LIVE=1` avant la commande pour vérifier également le score issu du service FastAPI configuré.
