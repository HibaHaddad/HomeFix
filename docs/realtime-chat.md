# Messagerie Client–Professionnel

La messagerie utilise le cookie HttpOnly `session` existant et les modèles PostgreSQL `ServiceRequest`, `ChatMessage`, `ClientAttachment` et `ClientNotification`. Aucun message de démonstration n’est injecté.

## Démarrage

```sh
npm install --legacy-peer-deps
npm run db:generate
npx prisma migrate deploy
npm run dev
```

`npm run dev` démarre Next.js et Socket.IO sur le même port. `npm run build` puis `npm start` permet aussi ce mode avec un serveur Node persistant. Les modifications de `server.ts` et des services qu’il importe nécessitent un redémarrage du serveur de développement.

Les sorties de développement sont isolées dans `.next-dev` et celles de production dans `.next`. Un build peut ainsi être vérifié sans supprimer les fichiers que le serveur de développement utilise pour rendre ses pages.

Variables : `DATABASE_URL`, `JWT_SECRET`, éventuellement `PORT`, `HOSTNAME` et `APP_ORIGIN` (origine publique exacte, par exemple `https://homefix.example`). Derrière un proxy, configurer `APP_ORIGIN`, le transfert des cookies et la montée de connexion WebSocket sur `/socket.io/`. Utiliser HTTPS pour le GPS et les cookies sécurisés.

## Déploiement Vercel et Render

Déployer le service Socket.IO Render et l’application Next.js Vercel depuis la racine du même dépôt. Render exécute une instance Node avec le transport WebSocket et le polling. Vercel exécute le build Next.js standard.

| Champ | Render | Vercel |
| --- | --- | --- |
| Type | Web Service, Node, Free, une instance | Projet Next.js, Node 24.x |
| Répertoire racine | Racine du dépôt | Racine du dépôt |
| Installation | Incluse dans le build | `npm ci --legacy-peer-deps --include=dev` |
| Build | `npm ci --legacy-peer-deps --include=dev && npm run db:generate` | `npm run db:generate && npm run build` |
| Démarrage | `npm run start:socket` | Commande par défaut du framework |
| Vérification de santé | `/health` | Vérification Vercel du déploiement |

| Variable | Plateforme | Valeur |
| --- | --- | --- |
| `DATABASE_URL` | Render et Vercel | Même URL Neon poolée avec TLS |
| `JWT_SECRET` | Vercel | Secret de session existant |
| `APP_ORIGIN` | Vercel | Origine exacte qui sert l’interface, par exemple `https://homefix.vercel.app` |
| `CHAT_SOCKET_URL` | Vercel | Origine HTTPS du service Render, par exemple `https://homefix-socket.onrender.com` |
| `NEXT_PUBLIC_CHAT_SOCKET_URL` | Vercel | Même origine Render, intégrée au build du navigateur |
| `CHAT_ALLOWED_ORIGINS` | Render | Origines Next.js exactes autorisées, séparées par des virgules |
| `CHAT_TOKEN_SECRET` | Render et Vercel | Secret de signature commun, aléatoire, au moins 32 caractères |
| `CHAT_RELAY_SECRET` | Render et Vercel | Autre secret commun et aléatoire, au moins 32 caractères |
| `NODE_VERSION` | Render | `24.13.0` |
| `NODE_ENV` | Render | `production` |

Les trois secrets sont distincts. Render fournit `PORT`. Les commandes de build génèrent le client Prisma à partir du schéma existant. Ajouter une origine de prévisualisation seulement si elle doit pouvoir accéder au chat. Les deux processus doivent cibler la même base pour un environnement donné.

Le navigateur échange son cookie de session avec Next.js contre un JWT d’une minute destiné à Socket.IO. Le JWT est transmis dans la négociation Socket.IO. Les photos du chat sont envoyées directement à Render avec un JWT distinct et sont relues en flux depuis l’API privée Next.js. Les routes Next.js relaient leurs événements vers Render par HTTPS authentifié après validation de leurs écritures. Les messages et notifications persistés peuvent être relus après reconnexion si un événement temps réel a été manqué. La présence est conservée en mémoire sur l’unique instance Render.

Pour simuler les deux services localement, utiliser une base de test et deux terminaux. Définir les deux secrets communs, `APP_ORIGIN=http://127.0.0.1:3000`, `CHAT_ALLOWED_ORIGINS=http://127.0.0.1:3000`, `CHAT_SOCKET_URL=http://127.0.0.1:4000` et `NEXT_PUBLIC_CHAT_SOCKET_URL=http://127.0.0.1:4000`. Lancer `npm run dev:web` puis `npm run start:socket`. Renseigner `DIRECTORY_TEST_URL` et `SOCKET_TEST_URL` avec ces deux origines avant `npm run test:chat`.

## Comportement et confidentialité

- « Contacter » ouvre ou crée un fil privé unique par couple client/professionnel. La migration rattache la clé canonique au plus ancien fil MESSAGE existant ; les éventuels autres anciens fils restent consultables sans suppression ni fusion destructive.
- Les messages partent par Socket.IO avec accusé serveur et reprise automatique. Un nonce stable empêche leur duplication si l’accusé se perd. Après un échec, réessayer le même contenu conserve ce nonce jusqu’à confirmation. Les brouillons non confirmés ne survivent pas à une fermeture de l’onglet.
- L’historique paginé est relu à l’ouverture et à la reconnexion, ce qui récupère aussi les messages manqués et leurs statuts.
- ✓ signifie enregistré, ✓✓ reçu par une session du destinataire, ✓✓ bleu lu. Le navigateur émet la lecture seulement lorsque le chat est affiché, l’onglet visible et la fenêtre active. Seuls les identifiants chargés sont concernés ; un GET d’historique ne marque rien comme lu.
- Les images ont un aperçu avant envoi, une limite de 8 Mo et une vérification de signature JPEG/PNG/WebP. Les données sont stockées en base, hors du répertoire public. Chaque téléchargement authentifie de nouveau un participant ; les réponses sont privées et non mises en cache. La limite historique de 20 pièces jointes par demande est conservée.
- Le GPS nécessite une confirmation volontaire et l’autorisation native du navigateur. Les coordonnées sont validées côté serveur et réservées aux participants dans les API. La carte utilise OpenStreetMap : le fournisseur reçoit les coordonnées nécessaires à son affichage, ce qui est indiqué à la confirmation du partage.
- Les événements de conversation, de saisie, de livraison et de lecture vérifient l’accès côté serveur. La connexion vérifie le JWT, le rôle et le statut du compte ; une expiration de session ferme la connexion. Une limite de paquets réduit le spam.
- Les notifications persistantes utilisent le modèle existant ; un avis dans l’application apparaît aussi en temps réel dans les deux espaces. Aucune notification système n’est activée sans demande utilisateur.

## Validation

Avec le serveur lancé, définir `DATABASE_URL` et `DATABASE_URL_UNPOOLED` vers PostgreSQL de test ainsi que `JWT_SECRET` pour cet environnement :

```sh
npm run test:chat
node --import dotenv/config --import ./tests/helpers/register-ts.mjs --test tests/client-workspace.integration.test.mjs tests/directory.integration.test.mjs
```

Les tests créent des utilisateurs temporaires dans la base configurée et les suppriment ensuite. Ils vérifient les deux sens de communication, le refus des sessions anonymes et des tiers, la déduplication, les accusés, la saisie, les photos privées, les coordonnées et la récupération après déconnexion. `DIRECTORY_TEST_URL` permet de cibler un autre port.
