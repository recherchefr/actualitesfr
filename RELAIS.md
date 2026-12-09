# Relais entre agents : Actualités.fr

Point d'entrée unique pour reprendre le chantier. Lire dans l'ordre : État courant, Décisions en attente, Priorités,
Journal (entrée la plus récente en premier).

## État courant (9 décembre 2026, Claude)

| Élément | État vérifié |
|---|---|
| Dépôt | `recherchefr/actualitesfr`, public, créé le 9 déc. 2026 par le porteur du projet. Import initial du moteur, du site et des docs depuis `verityWt/actualites-milliards` (dossier `intelligence/`, branche `intelligence-v1`), sans l'historique de l'ancien site. |
| Tests | `npm test` : 85 réussis, 0 échec, 0 ignoré (9 déc. 22:10 UTC, environnement Claude). |
| Collecte | Workflow `collect.yml` horaire (cron :17) vers la branche `donnees`, exécutions réelles constatées le 9 déc. (17:35, 17:43, 17:55, 18:05 UTC à la main ; 19:27 UTC première exécution planifiée constatée). À 19:27 la SEC a répondu 429 dès le premier appel (12 appels ignorés par le coupe-circuit) : à surveiller, l'adresse partagée de GitHub Actions peut être limitée par la SEC. GDELT : budget de 8 appels par exécution et pause de 3 h après un 429 (constaté à 18:05 : pause jusqu'à 21:05 UTC). Index EDGAR des 2 à 4 déc. en erreur avant le correctif de PR #4 : relus automatiquement 3 h après (à constater). |
| Dirigeants (Form 4) | Validé en réel le 9 déc. : première collecte GitHub (518 dépôts, 483 transactions du portefeuille), 3 transactions contrôlées contre le XML SEC (identiques). Flux « Latest Filings » ajouté (PR #1) : l'index quotidien arrive avec plusieurs jours de retard et répond 403 quand il manque. |
| AMF | Lecteur livré (`lib/amf.mjs`, `lib/pdf.mjs`) : liste BDIF, PDF convertis par pdftotext, lecture prudente (remises d'actions de performance, allers-retours, ventes liées à un plan, hors marché, déclarations tardives). Validé en direct depuis l'environnement Claude le 9 déc. (40 déclarations, 0 erreur) et depuis GitHub Actions le 9 déc. à 17:55 UTC (61 appels, 0 erreur : pas de blocage des IP non françaises constaté). |
| Marque et home | Nom du site : Actualites.fr (sans accent), sous-titre « Actualités financières » (demande du porteur du projet, 9 déc.). Home : bandeau d'état en direct, salle de scan (comptes à rebours marchés, scan, lettre ; radar des opérations sur 7 jours ; journal du dernier passage), Wall Street avant Paris. Calendriers NYSE et Euronext Paris 2026 et 2027 dans `lib/marches.mjs`, à prolonger fin 2027. |
| Site | Home v2 corrigée (Wendel : remise d'actions de performance, pas un achat). Pages générées depuis la branche `donnees` (PR #5) : `societe/<slug>/`, `dirigeant/<slug>/`, annuaires `societes/` et `dirigeants/`, lettre du matin `lettre/<date>/` (HTML et Markdown) et archive `lettre/`. Workflow Pages : reconstruit après chaque collecte ; tant que Pages n'est pas activé, construit sans déployer (constaté le 9 déc., run 48373528093 : 151 sociétés, 305 déclarants, déploiement ignoré). Aperçu complet publié sur l'artefact privé du porteur du projet. |
| Lettre du matin | Arrêtée par la collecte dans `public/lettres/<date>.json` au premier passage après 6 h (Paris) chaque jour ouvré, jamais réécrite ; attente jusqu'à 10 h si SEC ou AMF en retard, puis publication avec avertissement. Première lettre attendue le 10 déc. 2026 (à constater). Aucun envoi par e-mail. |
| Lecture prudente | Requalifiés : achats automatiques ESPP, réinvestissement de dividendes, plan retraite (sortis des achats et des achats groupés : les 30 « acheteurs » TSMC du 9 déc. étaient l'ESPP) ; signalés : ventes pour régler l'impôt, date d'opération postérieure à la déclaration (Eramet). Proches d'un dirigeant (personnes physiques) : nom non repris, aucune page. |
| Élus américains | Chambre des représentants (PR #11) et Sénat (PR #14). Chambre : index du Clerk relu toutes les 6 h, rapports PTR des 60 derniers jours, 25 par passage ; constaté en production le 9 déc. à 21:21 UTC (20 rapports, 152 opérations, 5 papier). Sénat : site eFD, conditions d'utilisation acceptées au nom du projet par son porteur le 9 déc. 2026 ; session, liste des PTR reçus depuis 60 jours, 20 rapports par passage ; validé en réel depuis l'environnement Claude le 9 déc. à 22:02 UTC (19 appels sans erreur, 17 rapports, 156 opérations), pas encore constaté en production. L'État du sénateur n'est pas donné par la liste eFD. Partie gratuite uniquement (5 U.S.C. § 13107(c)). |
| Milliardaires | Page `milliardaires/` : 200 fortunes Forbes 2026, 32 reliées par CIK relevé le 9 déc. sur les pages « Ownership » de la SEC, 3 familles par règle AMF (LVMH, L'Oréal, Kering), 31 groupes cotés suivis (`config/milliardaires.json`). Déclarations conjointes (fonds Blackstone, Berkshire) et détention indirecte signalées. Collecte : lignes de ces personnes et groupes gardées 400 jours (portée `milliardaire`, 10 lignes requalifiées constatées à 21:21 UTC). |
| Pied de page et pages légales | Pied de page commun (home injectée au build, pages) ; pages `a-propos/`, `methode/`, `sources/`, `corrections/`, `mentions-legales/`, `cgu/`, `confidentialite/`, adaptées de `legal.json` de l'ancien site. Directeur de la publication : « Pierre Thoney », orthographe confirmée par le porteur du projet le 9 déc. 2026 (22:41, heure de Bruxelles). Adresse électronique retirée du pied de page et des pages (demande du porteur du projet, 9 déc.) : formulaire `contact/` à la place ; adresse conservée dans les mentions légales seules (LCEN, art. 19 : adresse électronique de l'éditeur exigée pour une activité de commerce électronique). |
| Formulaire de contact | Page `contact/` (objet, coordonnées professionnelles, consentement, pot de miel, délai minimal). Worker Cloudflare et base D1 prêts (`worker/contact/`, tests sur le schéma réel), déploiement par `.github/workflows/contact.yml` : **non déployé**, secrets à fournir par le porteur du projet (voir `worker/contact/LISEZMOI.md`). En attendant, le formulaire prépare le message dans la messagerie du visiteur. |
| Intelligence Pro | Page `intelligence/` : statut honnête par fonction (disponible, en préparation, prévu), cas d'usage, couverture relevée au build (sociétés, déclarants, documents lus, rapports d'élus, fortunes reliées, état des sources), garde-fous, offres ; appel « Demander une démonstration » vers `contact/?objet=pro`. Reprend l'esprit de /intelligence/ de l'ancien site, qui reste en ligne et intact. |
| X | Désactivé (pas de compte développeur ni de budget). |
| Coûts | 0 € constaté. |
| Ancien dépôt | `verityWt/actualites-milliards` : 6 commits locaux de Claude jamais poussés (jeton invalide). Leur contenu est repris ici ; l'ancien dépôt n'est plus la source de vérité du chantier. |

## Décisions en attente du porteur du projet

1. Valider le persona et l'offre (`docs/concurrence-et-positionnement.md`), dont la priorité redonnée à l'AMF et la FSMA.
2. Activer GitHub Pages (Settings > Pages > Source : GitHub Actions).
3. Compte développeur X et plafond mensuel (dans 25 €/mois).
4. Outil de lettre d'information (offre gratuite) et adresse d'expédition.
5. Bascule du domaine actualites.fr vers ce site (et compte Cloudflare) : plus tard, sur validation.
6. Avis juridique : RGPD pour l'offre Pro ; élus américains.
7. Formulaire de contact : fournir les secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (compte Cloudflare du projet), `CONTACT_SALT`, `CONTACT_ADMIN_TOKEN`, lancer le workflow « Formulaire de contact », puis créer la variable `CONTACT_ENDPOINT`. Numéro de téléphone de l'hébergeur GitHub non repris faute de source officielle.

## Priorités

1. Constater la première lettre arrêtée (10 déc., après 05:00 UTC) et la relecture des index EDGAR des 2 à 4 déc. Si la SEC répond encore 429 depuis GitHub Actions : pause courte et reprise à l'exécution suivante plutôt qu'échec, comme pour GDELT.
2. Formulaire 144 (intentions de vente à Wall Street : signal de liquidité avant la vente), puis Schedule 13D et 13G.
3. Alertes par société suivie (liste de surveillance du client), flux Atom par société : base de l'offre Pro.
4. GDELT : si la pause reste la règle depuis GitHub Actions, passer aux fichiers bruts GDELT 2.0 (sans limite de débit).
5. FSMA (Belgique).
6. 13F trimestriel ; État des sénateurs (liste eFD par État, une fois par semaine).
7. X Spaces et publications, derrière le plafond budgétaire.

## Modèle d'entrée de relais

```
### AAAA-MM-JJ HH:MM UTC, <agent> (<modèle si connu>)
- Commits : <hash court> <message>
- Tests exécutés : <commande> → <sortie réelle résumée>
- Collecte réelle : oui/non, sources OK, sources en erreur, fraîcheur
- Déploiement constaté : oui/non, URL vérifiée
- Coûts et quotas : <montants constatés ou « aucun »>
- Fait : <liste courte>
- Non fait / bloqué : <liste et raison>
- Prochaine priorité : <une ligne>
```

## Journal

### 2026-12-09 22:10 UTC, Claude (Opus 5.5) : Sénat, formulaire de contact, Intelligence Pro
- Demandes du porteur du projet (22:49 heure de Bruxelles) : remplacer l'adresse contact@actualites.fr par un formulaire très professionnel ; accepter au nom du projet les conditions d'accès du site du Sénat (« oui ») ; garder l'esprit de https://actualites.fr/intelligence/ qui « fait sérieux ».
- Fait : `lib/senat.mjs` (accord, liste, rapports, papier signalé), `lib/net.mjs` (`send` : POST, cookies, redirection sur demande), étape 6 ter de la collecte ; `worker/contact/` + `.github/workflows/contact.yml` + `lib/contact.mjs` ; `lib/intelligence.mjs` ; pied de page et pages légales renvoyant au formulaire ; navigation « Intelligence Pro » ; appel de l'offre pro « Demander une démonstration ».
- Tests exécutés : `npm test` → 85 réussis, 0 échec (dont `test/senat.test.mjs` 5 sur fixtures réelles, `test/contact.test.mjs` 4 sur le schéma SQL réel).
- Collecte réelle : Sénat validé depuis l'environnement Claude (19 appels, 0 erreur, 17 rapports, 156 opérations) ; production à constater après fusion.
- Vérifications : page /intelligence/ de l'ancien site lue le 9 déc. (statut honnête des fonctions, « aucune alerte n'est actuellement envoyée », transparence de couverture) ; LCEN art. 19 : adresse électronique exigée pour une activité de commerce électronique, d'où son maintien dans les mentions légales seules.
- Déploiement constaté : non (GitHub Pages inactif ; Worker du formulaire non déployé faute de secrets).
- Coûts et quotas : aucun.
- Non fait / bloqué : Worker du formulaire (secrets) ; État des sénateurs ; e-mail de notification des messages (non prévu sans accord).
- Prochaine priorité : constater le Sénat en production et la lettre du 10 déc. ; formulaire 144.

### 2026-12-09 21:45 UTC, Claude (Opus 5.5) : directeur de la publication
- Demande du porteur du projet : écrire « Pierre Thoney » dans les mentions légales.
- Fait : `lib/institution.mjs`, test ajouté dans `test/site.test.mjs`, état courant et décisions en attente mis à jour.
- Tests exécutés : `npm test` → 74 réussis, 0 échec (dont la nouvelle assertion sur les mentions légales).
- Prochaine priorité : inchangée (lettre du 10 déc., remplissage des élus, formulaire 144).

### 2026-12-09 21:40 UTC, Claude (Opus 5.5) : élus américains, milliardaires, pied de page et pages légales
- Demandes du porteur du projet : pied de page complet comme les grands sites financiers ; suivi des achats et ventes des personnes tenues de déclarer aux États-Unis ; partie milliardaires et leurs groupes, en reprenant les données de l'ancien site.
- Commits : `bc0b31f` (adaptateur Chambre), `5b467cd` puis PR #11 fusionnée `166605d` ; finitions sur `claude/finitions-elus-milliardaires` (home : une ligne par fortune et par dépôt, bons du Trésor lisibles ; tableaux longs repliés).
- Tests exécutés : `npm test` → 74 réussis, 0 échec (dont `test/congres.test.mjs` 6 et `test/site.test.mjs` 8, sur rapports PTR réels). CI GitHub verte sur PR #11 (run 48407797776).
- Collecte réelle : oui. Locale (environnement Claude, Chambre seule) : 80 rapports, 66 lus (555 opérations), 14 sur papier. Production : collecte lancée à la main à 21:21 UTC, `house` 26 appels sans erreur, 20 rapports, 152 opérations, 5 rapports papier ; SEC 316 appels sans erreur ; AMF OK ; GDELT partiel (1 erreur).
- Vérifications : un rapport signalé hors délai (Hageman, WY00, 20035776, déposé le 23 nov. pour des opérations de février à septembre) relu dans son PDF : dates conformes. CIK des 32 fortunes relevés sur les pages « Ownership » de la SEC (sorties conservées dans l'environnement de travail, synthèse dans `config/milliardaires.json`).
- Déploiement constaté : non (GitHub Pages toujours inactif ; build post-collecte constaté, run 48408832930 : 318 sociétés, 504 déclarants, 152 opérations d'élus, 20 déclarations de milliardaires). Aperçu republié sur l'artefact privé (version 1796852201-cf7f) : l'artefact plafonne à 512 fichiers, il contient donc les pages principales, les 318 sociétés et les 161 dirigeants les plus cités ; les 343 autres pages dirigeants n'existent que dans le site construit.
- Coûts et quotas : aucun.
- Non fait / bloqué : Sénat (conditions d'accès à accepter par le porteur du projet) ; numéro de téléphone de GitHub dans les mentions légales (pas de source officielle) ; Belgique retirée des textes de la home tant que la FSMA n'est pas branchée.
- Prochaine priorité : constater la lettre du 10 déc. et le remplissage des élus (25 rapports par heure), puis formulaire 144.

### 2026-12-09 20:50 UTC, Claude (Opus 5.5) : scan visible, Wall Street en avant, journal d'analyse
- Demandes du porteur du projet : nom Actualites.fr sans accent, préciser « actualités financières », mettre Wall Street en avant, montrer le scan et l'analyse (scans en cours, radar, comptes à rebours, infos qui se mettent à jour).
- Commits : PR #9 `28814e7` (`lib/journal.mjs`, `lib/marches.mjs`, `site/assets/salle.mjs`, home refaite, marque, lettre avec Wall Street d'abord).
- Tests exécutés : `npm test` → 60 réussis, 0 échec (local) ; CI GitHub sur PR #9 : 60 réussis, 0 échec, 0 ignoré.
- Sources vérifiées : NYSE « Holidays & Trading Hours » (jours fériés et clôtures à 13 h 2026-2027, séance 9 h 30 à 16 h) ; Euronext, calendrier 2026 et 2027 (colonne Paris) ; heure de clôture des demi-séances (14 h 05) tirée d'un calendrier tiers, Euronext ne la publie que sur son portail clients.
- Collecte réelle : oui, 20:44 UTC (déclenchée après la fusion) : SEC 319 appels OK, 0 erreur ; AMF OK ; 176 nouvelles opérations ; `journal.json` publié (120 entrées : 71 ventes, 43 achats, 5 autres, 1 écartée). Le 429 SEC de 19:27 ne s'est pas reproduit. Correctif de PR #4 constaté en réel : index EDGAR des 2, 3 et 4 déc. lus (870, 1 188 et 526 dépôts ; 610, 1 182 et 525 restant à lire, 300 par passage).
- Déploiement constaté : aperçu de l'artefact privé republié en entier (marque dans toutes les pages) ; GitHub Pages toujours à activer.
- Coûts et quotas : aucun.
- Prochaine priorité : lettre du 10 déc. ; formulaires 144 (intentions de vente, Wall Street) et 13D/13G.

### 2026-12-09 20:20 UTC, Claude (Opus 5.5) : identité vert bouteille et or
- Demande du porteur du projet : « des couleurs de winners, un design plus pro ».
- Commits : PR #7 `7c19a30` (home, pages générées et Radar : vert bouteille, or, Bodoni Moda et Archivo hébergées sur le site, chiffres de la collecte en direct sur la home ; variables CSS du Radar rétablies).
- Tests exécutés : `npm test` → 54 réussis, 0 échec (local) ; CI GitHub sur PR #7 : 54 réussis, 0 échec, 0 ignoré.
- Contrôle visuel : captures 1280 px et 390 px de la home, d'une page société, de la lettre et du Radar ; aucun débordement horizontal, polices chargées.
- Collecte réelle : première exécution planifiée constatée à 19:27 UTC ; SEC 429 sur cette exécution (voir état courant).
- Déploiement constaté : aperçu de l'artefact privé mis à jour (home, styles, polices). GitHub Pages toujours à activer.
- Coûts et quotas : aucun.
- Prochaine priorité : lettre du 10 déc. et comportement de la SEC depuis GitHub Actions.

### 2026-12-09 18:25 UTC, Claude (Opus 5.5) : index EDGAR réparé, GDELT sous budget, pages et lettre du matin
- Commits : PR #4 `8f6b962` (index EDGAR à en-tête sur deux lignes, GDELT sous budget avec pause) ; PR #5 `f278ad2` (pages sociétés et dirigeants, lettre du matin, lecture prudente renforcée, proches non nommés).
- Tests exécutés : `npm test` → 54 réussis, 0 échec (local) ; CI GitHub sur PR #5 : 54 réussis, 0 échec, 0 ignoré.
- Collecte réelle : oui, 18:05 UTC (déclenchée à la main après PR #4) : SEC 15 OK, AMF 41 OK, 0 erreur ; GDELT 429 puis pause jusqu'à 21:05 UTC. Bogue trouvé sur données réelles : les index quotidiens EDGAR de décembre 2026 étaient tous rejetés (en-tête sur deux lignes) ; vérifié corrigé sur les index réels du 2 déc. (870 dépôts) et du 4 déc. (526).
- Contrôles sur données réelles : 30 achats TSMC du 9 déc. = achats ESPP par l'administrateur du plan (notes F1) ; Eramet, « 25 novembre 2027 » tel que déclaré (PDF 2026DD1164472) ; noms AMF « AUBEPAR INDUSTRIES SE SE » et « KITIS Président » tels que déclarés.
- Déploiement constaté : workflow Pages vert sur main (construit, non déployé : Pages pas activé). Aperçu complet (home, lettre d'essai marquée « aperçu », 151 sociétés, 305 déclarants) publié sur l'artefact privé.
- Coûts et quotas : aucun.
- Non fait / bloqué : GitHub Pages (activation par le porteur du projet) ; première lettre réelle à constater le 10 déc.
- Prochaine priorité : constater la lettre du 10 déc., puis Schedule 13D/13G et formulaire 144.

### 2026-12-09 18:05 UTC, Claude (Opus 5.5) : constat de la collecte avec AMF
- Commits : PR #2 `0360623` fusionnée après CI verte (46 tests, 0 échec, conversion PDF testée sur le runner).
- Collecte réelle : GitHub Actions, 17:55 UTC : SEC 71 appels OK, 0 erreur ; AMF 61 appels OK, 0 erreur ; GDELT 429 ; 94 transactions ajoutées. `dirigeants.json` publié : États-Unis 20 achats et 20 ventes classés ; France 60 déclarations lues, 18 cessions, 19 achats ou souscriptions, 7 remises d'actions de performance, 6 déclarations tardives.
- Déploiement constaté : home de démonstration mise à jour sur l'artefact privé ; GitHub Pages toujours à activer.
- Coûts et quotas : aucun.
- Prochaine priorité : pages société et dirigeant, lettre du matin.

### 2026-12-09 17:50 UTC (heure approximative, corrigée), Claude (Opus 5.5) : validation réelle, flux SEC, lecteur AMF, home corrigée
- Commits : PR #1 `3ef699b` (Form 4 au fil de l'eau, index absent non bloquant, ordres regroupés) ; PR #2 (lecteur AMF, section France, home corrigée).
- Tests exécutés : `npm test` → 46 réussis, 0 échec ; CI GitHub verte sur PR #1.
- Collecte réelle : oui. GitHub Actions (17:35 UTC) : SEC 133 appels OK, GLEIF 22/22, GDELT 429. Environnement Claude : flux SEC du jour, 25 dépôts lus sur 25 ; AMF, 40 déclarations lues, 0 erreur.
- Contrôles : Tesla, Nvidia, Amazon (publié contre XML SEC : identiques) ; 11 déclarations AMF relues sur PDF.
- Déploiement constaté : non (GitHub Pages à activer par le porteur du projet).
- Coûts et quotas : aucun.
- Fait : flux « Latest Filings » ; index manquant (403) traité comme absent ; ordres regroupés par dépôt ; lecteur AMF ; vues France et États-Unis séparées ; bulletin et alertes France ; home corrigée (Wendel, Elior en démonstration).
- Non fait / bloqué : Pages ; validation AMF depuis GitHub Actions ; GDELT 429.
- Prochaine priorité : constater la collecte AMF sur GitHub, puis pages société et dirigeant et lettre du matin.

### 2026-12-09 17:45 UTC, Claude (Opus 5.5) : création du dépôt
- Commit : import initial (moteur, tests, fixtures SEC réelles, site, workflows, docs).
- Tests exécutés : `npm test` → 33 réussis, 0 échec ; `npm run build` → site construit dans `dist/`.
- Collecte réelle : non encore (première exécution déclenchée après la poussée, à constater).
- Déploiement constaté : non encore.
- Coûts et quotas : aucun.
- Fait : nouvelle arborescence (`lib/`, `test/`, `config/`, `site/`, `docs/`) ; liens des fiches milliardaires rendus absolus vers actualites.fr ; branche de données `donnees` ; prévisualisation GitHub Pages ; robots exclus.
- Historique antérieur (dépôt verityWt/actualites-milliards) : 7 déc. module Intelligence et pivot « Qui achète, qui vend » ; 8 déc. relais vers Codex et 3 commits d'un autre agent (dates strictes, clé LEI) ; 9 déc. module Form 4, correctif des documents SEC `xsl…`, home v2, analyse concurrentielle. Détail : `docs/archives/journal-cycle-1.md`.
- Prochaine priorité : priorité 1, puis lecteur AMF.
