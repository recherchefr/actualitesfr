# Formulaire de contact : Worker Cloudflare et base D1

Reçoit les messages de la page `contact/` du site, les valide (objet connu, champs, consentement, pot de miel, délai
minimal de 3 secondes), limite à 5 envois par jour et par connexion (empreinte quotidienne salée de l'adresse IP,
l'adresse n'est jamais conservée) et les range dans D1. Aucun e-mail envoyé, aucun KV, offre gratuite Cloudflare.

- `index.mjs` : le Worker (fichier autonome). Routes : `POST /contact`, `GET /messages` (jeton `ADMIN_TOKEN`),
  `GET /sante`. Purge quotidienne : messages de plus de 12 mois, empreintes de plus de 2 jours.
- `schema.sql` : tables `messages` et `limites` (idempotent).
- Tests : `test/contact.test.mjs` (requêtes SQL exécutées sur le schéma réel avec le SQLite intégré à Node).

## Mise en service (porteur du projet)

1. Dans le compte Cloudflare du projet, créer un jeton d'API limité à ce compte : Workers Scripts (édition) et D1
   (édition).
2. Dans le dépôt GitHub, Settings > Secrets and variables > Actions, créer les secrets `CLOUDFLARE_API_TOKEN`,
   `CLOUDFLARE_ACCOUNT_ID`, `CONTACT_SALT` (chaîne aléatoire) et `CONTACT_ADMIN_TOKEN` (32 caractères au moins).
3. Lancer le workflow « Formulaire de contact » (Actions > Formulaire de contact > Run workflow). Il crée la base si
   besoin, applique le schéma, téléverse le Worker et affiche son adresse.
4. Créer la variable du dépôt `CONTACT_ENDPOINT` avec l'adresse affichée (`https://actualites-contact.<sous-domaine>.workers.dev/contact`).
   Au build suivant, le formulaire envoie en ligne ; avant, il prépare le message dans la messagerie du visiteur.

Lecture des messages : console D1 du tableau de bord Cloudflare (base `actualites-contact`), ou
`curl -H "Authorization: Bearer <CONTACT_ADMIN_TOKEN>" https://actualites-contact.<sous-domaine>.workers.dev/messages`.
