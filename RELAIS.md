# Relais entre agents : Actualités.fr

Point d'entrée unique pour reprendre le chantier. Lire dans l'ordre : État courant, Décisions en attente, Priorités,
Journal (entrée la plus récente en premier).

## État courant (9 décembre 2026, Claude)

| Élément | État vérifié |
|---|---|
| Dépôt | `recherchefr/actualitesfr`, public, créé le 9 déc. 2026 par le porteur du projet. Import initial du moteur, du site et des docs depuis `verityWt/actualites-milliards` (dossier `intelligence/`, branche `intelligence-v1`), sans l'historique de l'ancien site. |
| Tests | `npm test` : 46 réussis, 0 échec (9 déc., environnement Claude et GitHub Actions). |
| Collecte | Workflow `collect.yml` horaire vers la branche `donnees`. Première exécution réelle : à constater après la poussée initiale. |
| Dirigeants (Form 4) | Validé en réel le 9 déc. : première collecte GitHub (518 dépôts, 483 transactions du portefeuille), 3 transactions contrôlées contre le XML SEC (identiques). Flux « Latest Filings » ajouté (PR #1) : l'index quotidien arrive avec plusieurs jours de retard et répond 403 quand il manque. |
| AMF | Lecteur livré (`lib/amf.mjs`, `lib/pdf.mjs`) : liste BDIF, PDF convertis par pdftotext, lecture prudente (remises d'actions de performance, allers-retours, ventes liées à un plan, hors marché, déclarations tardives). Validé en direct depuis l'environnement Claude le 9 déc. (40 déclarations, 0 erreur) et depuis GitHub Actions le 9 déc. à 17:55 UTC (61 appels, 0 erreur : pas de blocage des IP non françaises constaté). |
| Site | Home v2 corrigée : exemples vérifiés sur les PDF AMF et XML SEC ; Wendel n'est plus présenté comme un achat (remise d'actions de performance). Prévisualisation GitHub Pages : activation demandée au porteur du projet (Settings > Pages > GitHub Actions), mon accès ne le permet pas. |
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

## Priorités

1. GDELT renvoie 429 depuis GitHub Actions : espacer ou réduire les requêtes.
2. Pages société et dirigeant statiques ; lettre du matin (gabarit et archive web).
4. Schedule 13D et 13G, formulaire 144.
5. FSMA (Belgique).
6. 13F trimestriel ; élus américains (section gratuite).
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

### 2026-12-09 18:05 UTC, Claude (Opus 5.5) : constat de la collecte avec AMF
- Commits : PR #2 `0360623` fusionnée après CI verte (46 tests, 0 échec, conversion PDF testée sur le runner).
- Collecte réelle : GitHub Actions, 17:55 UTC : SEC 71 appels OK, 0 erreur ; AMF 61 appels OK, 0 erreur ; GDELT 429 ; 94 transactions ajoutées. `dirigeants.json` publié : États-Unis 20 achats et 20 ventes classés ; France 60 déclarations lues, 18 cessions, 19 achats ou souscriptions, 7 remises d'actions de performance, 6 déclarations tardives.
- Déploiement constaté : home de démonstration mise à jour sur l'artefact privé ; GitHub Pages toujours à activer.
- Coûts et quotas : aucun.
- Prochaine priorité : pages société et dirigeant, lettre du matin.

### 2026-12-09 19:30 UTC, Claude (Opus 5.5) : validation réelle, flux SEC, lecteur AMF, home corrigée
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
