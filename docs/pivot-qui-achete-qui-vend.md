# Pivot « Qui achète, qui vend » : décisions, sources et modèle (7 et 8 décembre 2026)

Document de référence pour tout agent qui reprend le chantier. Les décisions marquées « validé » viennent du porteur du projet ; le reste est hypothèse ou recommandation.

## 1. Produit

**Validé** : une alerte quotidienne sur les transactions de dirigeants, les franchissements de seuil et les cessions, reliée aux fiches milliardaires. Extension validée : suivre aussi les portefeuilles publics américains (élus du Congrès, grands fonds 13F).

Promesse : savoir le jour même qui, parmi les dirigeants, les grands actionnaires, les élus américains et les grands fonds, a acheté ou vendu, pour combien, et le prouver par le document officiel.

Pourquoi ce choix résiste aux assistants IA : la valeur est dans la donnée structurée, datée, historisée et poussée au bon moment (alerte), pas dans un résumé. Un assistant peut résumer un article ; il ne prévient pas un gestionnaire de patrimoine le matin même que le dirigeant de son client a vendu.

**Validé** : États-Unis en premier. France et Belgique conservées mais secondaires (« un peu anecdotique mais à prendre en compte »).

## 2. Sources officielles par pays

| Pays | Ce qu'on suit | Source | Délai de déclaration | Conditions à respecter |
|---|---|---|---|---|
| États-Unis | Transactions de dirigeants et actionnaires de plus de 10 % | SEC, Form 4 (XML) | 2 jours ouvrés après l'opération | Accès équitable EDGAR : User-Agent identifié, 10 requêtes/s au plus |
| États-Unis | Intention de vente de titres restreints | SEC, Form 144 | avant ou au moment de l'ordre | idem |
| États-Unis | Franchissement de 5 % | SEC, Schedule 13D et 13G | selon le formulaire | idem |
| États-Unis | Portefeuilles des gérants de plus de 100 M$ | SEC, 13F (trimestriel) | 45 jours après la fin du trimestre | idem |
| États-Unis | Transactions des élus | House Clerk (PTR), Senate eFD | STOCK Act | **Usage commercial interdit sauf diffusion au grand public par un média** (5 U.S.C. § 13107(c), rappelé sur le site du House Clerk ; action civile possible du ministère de la Justice). Section gratuite et éditoriale uniquement. Conditions du Sénat à lire avant automatisation. |
| France | Opérations des dirigeants (art. 19 MAR), franchissements de seuils | AMF ; données ouvertes DILA `echanges.dila.gouv.fr/OPENDATA/AMF/` | variable | Licence des jeux DILA à confirmer et noter |
| Belgique | Transactions des dirigeants, participations importantes | FSMA | variable | Conditions de réutilisation à vérifier |
| Monde | Identifiants d'entités | GLEIF (LEI) | continu | CC0 |
| Monde | Couverture presse (volume, liens) | GDELT DOC API | quelques minutes à heures | Les droits GDELT ne couvrent pas les articles eux-mêmes : liens uniquement |

Règle de présentation : distinguer date d'opération, date de déclaration et date de collecte ; afficher le code de transaction ; ne qualifier d'« achat » ou de « vente » que les codes P et S du Form 4 ; toujours lier le document officiel.

## 3. X (source sociale prioritaire, validé)

Ce qui existe et que l'API couvre (documentation officielle consultée le 7 déc. 2026, à revalider dans la console avant activation) :
- **Spaces** (salons audio en direct) : `GET /2/spaces/search`, recherche dans le titre, filtre par état (en direct, programmé), champs titre, animateurs, nombre d'auditeurs. Aucune transcription constatée dans la documentation.
- **Communities** (groupes par thème) : `GET /2/communities/search`, recherche par nom et description, 100 résultats par page au plus, nombre de membres.
- **Cashtags** ($TICKER) : pages interactives ; programme partenaires lancé aux États-Unis le 15 sept. 2026.
- **Publications** : recherche récente, déjà codée dans `lib/x.mjs`.

Tarif relevé le 7 déc. 2026 : 0,005 $ par publication, Space, Community ou liste lue. Crédits offerts aux nouveaux comptes (montant à confirmer dans la console). Aucun compte développeur ni budget engagé.

Usage retenu, compatible avec 25 €/mois : X sert de **déclencheur et de contexte**, jamais d'index exhaustif. Après un dépôt officiel sur une société suivie : une recherche de Spaces et de publications sur son nom ou son ticker ; affichage « On en parle sur X » avec lien. Cartographie hebdomadaire des Communities finance.

Levier d'acquisition recommandé (non validé) : animer notre propre Space hebdomadaire « Qui a acheté, qui a vendu cette semaine », puis le republier en podcast, avec renvoi vers la newsletter.

## 4. Modèle économique (hypothèses, aucun client ni revenu à ce jour)

| Offre | Prix envisagé | Contenu | Données utilisables |
|---|---|---|---|
| Lecteur | 0 € | Home, newsletter quotidienne, articles | Toutes, y compris élus (diffusion au grand public) |
| Sponsoring newsletter | à définir | Un sponsor par envoi, clairement signalé | |
| Pro | 29 € HT/mois | Alertes personnalisées par société, dirigeant ou fonds ; historique ; exports | SEC, AMF, FSMA. **Pas les données d'élus.** |
| Cabinet | 149 € HT/mois, essai 14 jours | Plusieurs utilisateurs, listes de clients et prospects à surveiller | idem |
| Sur mesure | dès 299 € | Études, surveillance de portefeuille | idem |

Cible prioritaire pour le payant : gestionnaires de patrimoine, banquiers privés, family offices, relations investisseurs, journalistes financiers. Accroche « aspirine » utilisée sur la maquette : « Votre client vient de vendre ses actions. Un concurrent l'appelle peut-être déjà. »

Concurrents à étudier avant de fixer les prix (positionnement et tarifs non vérifiés ici) : OpenInsider, secform4.com, Fintel, WhaleWisdom, Quiver Quantitative, Capitol Trades, Unusual Whales, InsiderScreener. Certains vendent des données d'élus : leur base juridique est à examiner, pas à présumer.

Mesures à suivre : inscrits newsletter, taux d'ouverture, essais Pro et Cabinet, conversions, revenus encaissés, coût par alerte, exactitude (erreurs signalées et corrigées).

## 5. Home

Maquette : `intelligence/site/home/index.html` (version web adaptée à l'iPhone, servie en prévisualisation sous `/radar/home/`, `noindex`). Une version canvas éditable existe côté Claude (artefact privé du porteur du projet).

- Sections : bandeau des derniers dépôts ; article principal (Berkshire, 13F) ; inscription newsletter ; quatre cartes de mouvements (dirigeants US, seuils FR/BE, élus américains, grands fonds) ; « Signaux d'attention » (X publications, X Spaces et Communities, presse mondiale GDELT, Wikipédia), marqués « Activation en cours », sans chiffres ; fortunes liées ; offres ; bandeau de confiance.
- Identité : Newsreader (titres), Inter (texte), IBM Plex Mono (données) ; bleu marine `#0B1F3A`, accent or `#E2B04A` sur fond marine seulement, « .fr » du logo `#8A5A00` ; achat `#1E3A8A` sur `#E0E9FF`, vente `#9A3412` sur `#FDEADB`.
- Les faits affichés ont été vérifiés le 7 déc. 2026 sur les sources citées dans la page. Ils sont datés : les revérifier ou les remplacer par des données collectées avant toute mise en production.
- Mise en production : uniquement sur validation explicite du porteur du projet.

## 6. Ce qui a été écarté

- Bluesky (décision du porteur du projet, 7 déc. 2026).
- Résumés génériques d'actualité (substituables par les assistants IA).
- Indexation exhaustive de X (incompatible avec le budget).
- Toute présentation de données de marché en temps réel non licenciées, tout conseil d'investissement.
