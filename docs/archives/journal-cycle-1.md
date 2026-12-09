# Journal des cycles Actualites.fr Intelligence

Chaque cycle consigne l'état constaté, les décisions, les preuves et la priorité suivante. Les résultats non vérifiés sont signalés comme tels.

## Cycle du 7 décembre 2026 (Claude)

### État constaté avant intervention

- `main` : `d7501b4` (fiches milliardaires, commits réguliers de l'automatisation des fiches). Aucun workflow présent sur `main` ; les deux workflows historiques (`biography-ci.yml`, `research-quality.yml`) sont encore enregistrés côté GitHub mais leurs fichiers ont été retirés, dernières exécutions en échec (25 novembre).
- `intelligence-v1` : fondation du 7 décembre (`e00dd87` à `49718d1`) et décision « X en première ligne » (`3d8f338`).
- Production : actualites.fr servi par le Worker `actualites-domaine`, origine `actualites-milliardaires.pages.dev`. Les branches ont des déploiements de prévisualisation Pages (`intelligence-v1.actualites-milliardaires.pages.dev` répond).
- Cloudflare : 68 Workers et 9 espaces KV listés ; aucun Worker ni espace KV propre à Intelligence. Quotas KV non consultables avec les outils disponibles.
- Tâches planifiées Claude : aucune. Les automatisations ChatGPT du dossier ne sont pas visibles depuis cet environnement.
- Tests existants : 4 sur 4 réussis (première exécution attestée).
- Réseau de l'environnement de développement : GDELT, SEC, GLEIF inaccessibles (liste blanche) ; la validation sur données réelles est donc confiée à GitHub Actions.

### Décisions

- Collecte via GitHub Actions (dépôt public : minutes gratuites) et publication sur la branche orpheline `intelligence-data`, un seul commit remplacé à chaque passage, préfixe `[CF-Pages-Skip]` : aucun build Pages, aucun KV, aucun Worker.
- Interface statique `/radar/` lisant les données publiées ; ajout unique au build historique : copie du dossier `intelligence/site`.
- Portefeuille de 22 entreprises reliées aux fiches (`portfolio.json`) pour rapprocher Intelligence et le chantier milliardaires.
- Identités sans fusion risquée : LEI accepté seulement en correspondance exacte, unique, dans le pays attendu ; CIK contrôlé par le nom SEC.
- SEC : identification `Actualites.fr Intelligence contact@actualites.fr` (contact déclaré par le porteur du projet), remplaçable par la variable `SEC_USER_AGENT`.
- X : connecteur construit, désactivé sans jeton ni budget, présélection par signal GDELT, conformément à `x-first-strategy.md`.
- Aucun texte IA publié dans ce cycle : bulletin et alertes sont des gabarits alimentés par des enregistrements sourcés.

### Preuves

- Tests hors ligne : 14 sur 14 réussis localement (`node --test intelligence/*.test.mjs`).
- Build historique : succès ; mêmes anomalies SEO qu'avant (16 pages), page `/radar/` ajoutée sans anomalie.
- Interface : contrôlée avec données synthétiques (bureau et mobile), aucune erreur console.
- Commits poussés sur `intelligence-v1` : `336f9c8` (module) et `50ca3d5` (workflow et copie `/radar/`).
- Collecte réelle : **non exécutée**. L'exécution GitHub Actions 47832809855 a échoué sans démarrer, annotation GitHub : « The job was not started because your account is locked due to a billing issue. » Les exécutions des workflows historiques du 25 novembre présentent le même échec sans étape. Aucune donnée réelle n'a donc été publiée ; la branche `intelligence-data` n'existe pas encore et la page Radar affiche honnêtement l'absence de données.
- Prévisualisation Cloudflare Pages de `50ca3d5` : suite de vérification « Cloudflare Workers and Pages » restée en file d'attente plus de 45 minutes, sans exécution (les commits précédents étaient construits en 30 secondes). Cause non vérifiable sans accès au tableau de bord Pages (quota mensuel, déploiements suspendus ou incident).

### Blocages

1. Compte GitHub verrouillé pour un problème de facturation : à régler par le titulaire du compte (paramètres de facturation GitHub). Tant qu'il persiste, aucune collecte automatique ne peut tourner sur GitHub Actions, y compris pour un dépôt public.
2. Construction Pages non démarrée pour `intelligence-v1` : vérifier l'onglet Déploiements du projet `actualites-milliardaires`.

### Priorités suivantes

1. Après déblocage de la facturation GitHub : relancer le workflow (une poussée sur `intelligence-v1` suffit), lire le premier `status.json` réel ; corriger requêtes GDELT, raisons sociales GLEIF non résolues et éventuelles discordances SEC.
2. Activer le déclencheur horaire en ajoutant le seul fichier de workflow sur `main` (commit préfixé `[CF-Pages-Skip]`), pas avant le déblocage pour éviter un échec par heure.
3. Sources officielles hors États-Unis (AMF/ESEF, registres nationaux) pour les sociétés non SEC.
4. Bulletins par client (portefeuilles séparés) pour les pilotes ; puis synthèse IA strictement liée aux preuves.
