# Relais entre agents : Actualités.fr

Point d'entrée unique pour reprendre le chantier. Lire dans l'ordre : État courant, Décisions en attente, Priorités,
Journal (entrée la plus récente en premier).

## État courant (9 décembre 2026, Claude)

| Élément | État vérifié |
|---|---|
| Dépôt | `recherchefr/actualitesfr`, public, créé le 9 déc. 2026 par le porteur du projet. Import initial du moteur, du site et des docs depuis `verityWt/actualites-milliards` (dossier `intelligence/`, branche `intelligence-v1`), sans l'historique de l'ancien site. |
| Tests | `npm test` : 33 réussis, 0 échec (exécuté le 9 déc. dans l'environnement de Claude). |
| Collecte | Workflow `collect.yml` horaire vers la branche `donnees`. Première exécution réelle : à constater après la poussée initiale. |
| Dirigeants (Form 4) | Portefeuille et marché américain entier via l'index quotidien EDGAR. Testé sur documents réels, jamais exécuté sur le réseau réel avant ce dépôt. |
| AMF | En cours : API BDIF identifiée (`https://bdif.amf-france.org/back/api/v1/informations?TypesInformation=DD&From=0&Size=50`, champs `numero`, `datePublication`, `societes[].raisonSociale`, `documents[].path`), déclaration au format PDF (`/back/api/v1/documents/<path>`). Un tiers signale un blocage possible des adresses IP non françaises : à vérifier depuis GitHub Actions. |
| Site | Home v2 (persona professionnels du patrimoine) et Radar. Prévisualisation GitHub Pages : à constater après activation. |
| X | Désactivé (pas de compte développeur ni de budget). |
| Coûts | 0 € constaté. |
| Ancien dépôt | `verityWt/actualites-milliards` : 6 commits locaux de Claude jamais poussés (jeton invalide). Leur contenu est repris ici ; l'ancien dépôt n'est plus la source de vérité du chantier. |

## Décisions en attente du porteur du projet

1. Valider le persona et l'offre (`docs/concurrence-et-positionnement.md`), dont la priorité redonnée à l'AMF et la FSMA.
2. Autoriser `bdif.amf-france.org`, `www.sec.gov`, `data.sec.gov` dans les domaines de l'environnement Claude (validation sur données réelles depuis la session).
3. Compte développeur X et plafond mensuel (dans 25 €/mois).
4. Outil de lettre d'information (offre gratuite) et adresse d'expédition.
5. Bascule du domaine actualites.fr vers ce site (et compte Cloudflare) : plus tard, sur validation.
6. Avis juridique : RGPD pour l'offre Pro ; élus américains.

## Priorités

1. Constater la première collecte réelle (Form 4) et contrôler `dirigeants.json` contre trois dépôts ouverts à la main.
2. Déclarations AMF : lecteur BDIF (liste et PDF), repères (ventes groupées, fonction, déclaration tardive au-delà de 3 jours ouvrés), intégration dans `dirigeants.json` (section France, montants en euros).
3. Pages société et dirigeant statiques ; lettre du matin (gabarit et archive web).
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

### 2026-12-09 17:45 UTC, Claude (Opus 5.5) : création du dépôt
- Commit : import initial (moteur, tests, fixtures SEC réelles, site, workflows, docs).
- Tests exécutés : `npm test` → 33 réussis, 0 échec ; `npm run build` → site construit dans `dist/`.
- Collecte réelle : non encore (première exécution déclenchée après la poussée, à constater).
- Déploiement constaté : non encore.
- Coûts et quotas : aucun.
- Fait : nouvelle arborescence (`lib/`, `test/`, `config/`, `site/`, `docs/`) ; liens des fiches milliardaires rendus absolus vers actualites.fr ; branche de données `donnees` ; prévisualisation GitHub Pages ; robots exclus.
- Historique antérieur (dépôt verityWt/actualites-milliards) : 7 déc. module Intelligence et pivot « Qui achète, qui vend » ; 8 déc. relais vers Codex et 3 commits d'un autre agent (dates strictes, clé LEI) ; 9 déc. module Form 4, correctif des documents SEC `xsl…`, home v2, analyse concurrentielle. Détail : `docs/archives/journal-cycle-1.md`.
- Prochaine priorité : priorité 1, puis lecteur AMF.
