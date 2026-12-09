# Actualités.fr · instructions pour les agents (Claude, Codex, ChatGPT)

Dépôt du nouveau projet Actualités.fr « Qui achète, qui vend », repris de zéro le 9 décembre 2026.
Plusieurs agents peuvent intervenir : lire `RELAIS.md` (état courant, priorités, journal) avant toute action,
et `docs/concurrence-et-positionnement.md` pour le positionnement.

## 1. Mandat

Média financier en français : chaque matin, les cessions, achats et intentions de vente déclarés par les dirigeants
(France, Belgique, États-Unis), lus et contextualisés, reliés aux fiches milliardaires d'actualites.fr.
Persona payant proposé : banquiers privés, CGP, family offices (signaux de liquidité). Audience gratuite :
investisseurs particuliers et journalistes. Priorité aux revenus rapides, à la fiabilité et à la résistance face aux
assistants IA (données structurées, historiques, alertes utiles au travail, pas de résumés génériques).

Décisions du porteur du projet (ne pas les redemander) : X est la source sociale prioritaire, Bluesky abandonné ;
budget 25 €/mois maximum tout compris ; Cloudflare uniquement en offre gratuite, aucun KV ; les fiches milliardaires
restent sur l'ancien site (dépôt verityWt/actualites-milliards) et ne sont pas modifiées d'ici.

## 2. Règles non négociables

1. Aucun chiffre, aucune transaction, aucun nom, aucune citation, aucun contact non issu d'une source ouverte et datée.
   En cas d'échec de collecte : garder l'ancien état, signaler sa fraîcheur et l'erreur.
2. Aucun test non exécuté, déploiement non constaté ou dépense non vérifiée annoncé comme fait. Copier la sortie réelle
   des commandes dans `RELAIS.md`.
3. `SEC_USER_AGENT` : `Actualites.fr Intelligence contact@actualites.fr` (fourni par le porteur du projet). Ne jamais
   inventer de contact.
4. X désactivé tant que `X_BEARER_TOKEN` et `X_MONTHLY_BUDGET_USD` ne sont pas fournis. Aucun scraping, aucune interface
   alternative.
5. Élus américains (STOCK Act) : diffusion au grand public uniquement (5 U.S.C. § 13107(c)), jamais dans une offre
   payante ni un flux vendu.
6. Données personnelles : uniquement la fonction et les déclarations publiques, jamais de coordonnées ni d'adresse.
   Avis juridique (RGPD) requis avant de vendre l'offre Pro.
7. Aucun service payant, aucun envoi d'e-mail, aucune prospection, aucune création de compte sans accord écrit.
8. Aucun conseil en investissement, aucune promesse de performance.
9. Style : français, jamais de tiret cadratin, copy « aspirine » (douleur concrète, déclencheur d'action).

## 3. Organisation

```
lib/            moteur : net (client HTTP borné, liste blanche), parse (GDELT, SEC, GLEIF), xml, form4, edgar-index,
                identity, signals, store, render (aussi utilisé par le navigateur), x, pipeline,
                amf et pdf (déclarations AMF), edgar-current (flux SEC), congres et zip (élus de la Chambre, STOCK Act),
                senat (élus du Sénat, site eFD après accord), pages (sociétés, dirigeants, lettre du matin), elus,
                milliardaires, institution (pages légales et méthode), contact (formulaire), intelligence (offre pro),
                gabarit (en-tête et pied de page communs), site (assemblage), marches, journal
worker/contact/ Worker Cloudflare et base D1 du formulaire de contact (déployé par .github/workflows/contact.yml)
collect.mjs     collecte : node collect.mjs --state <dossier>
core.mjs        compatibilité avec l'API du premier jet
config/         portfolio.json (22 sociétés suivies), sources.json (sources et conditions), milliardaires.json
                (CIK des fortunes vérifiés sur la SEC, règle familiale AMF, groupes cotés suivis)
data/           forbes2026-top200.psv, milliardaires-groupes.psv (provenance dans data/LISEZMOI.md)
fixtures/house/ rapports réels de la Chambre des représentants (provenance et SHA-256 dans le README)
fixtures/senat/ page d'accord, liste et rapports réels du Sénat (provenance et SHA-256 dans le README)
fixtures/sec/   documents EDGAR réels pour les tests (provenance et SHA-256 dans le README)
test/           tests node:test
site/           home (index.html), Radar (radar/), styles des pages générées (assets/) ; scripts/build.mjs construit
                dist/ (avec --data <copie de la branche donnees> : pages sociétés, dirigeants, lettre et archive)
docs/           positionnement, pivot, branche de données, archives
.github/workflows/  ci (tests), collect (horaire, branche donnees), pages (prévisualisation), contact (Worker du formulaire)
```

Ajouter un hôte réseau = l'ajouter à la liste blanche de `lib/net.mjs`, avec un test. Toute nouvelle source :
adaptateur dans `lib/`, fixtures réelles avec provenance, tests, entrée dans `config/sources.json`, conditions de
réutilisation dans `docs/`. Une fixture fictive n'est admise que pour tester une logique, et doit le dire.

## 4. Commandes

```bash
npm test          # node --test test/*.test.mjs
npm run build     # site statique dans dist/
npm run collect   # collecte réelle dans .state/ (réseau requis)
```

Node 20 ou plus. Aucune dépendance npm à ce jour : en ajouter une seulement si indispensable, licence notée.

## 5. Git, déploiement, agilité

- `main` est la production. Tout changement passe par une branche (`claude/<sujet>`, `codex/<sujet>`) et une demande de
  fusion ; le workflow `ci` doit être vert avant fusion.
- Commits en français, préfixés par le domaine (`Collecte :`, `Site :`, `Docs :`).
- La collecte horaire publie sur la branche orpheline `donnees` (un commit écrasé à chaque passage) : ne jamais la
  fusionner ni l'éditer à la main.
- Prévisualisation : GitHub Pages (https://recherchefr.github.io/actualitesfr/), robots exclus. Le domaine actualites.fr
  sert encore l'ancien site : bascule uniquement sur validation du porteur du projet.
- Cycles d'une semaine, une livraison visible par cycle.

## 6. Fin de cycle obligatoire

Ajouter une entrée en tête du journal de `RELAIS.md` (modèle fourni), mettre à jour l'état courant, committer, pousser.
Un cycle sans entrée de relais n'existe pas pour l'agent suivant.
