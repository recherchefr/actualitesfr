# Actualités.fr · Qui achète, qui vend

Chaque matin, les cessions, achats et intentions de vente déclarés par les dirigeants en France, en Belgique et aux
États-Unis, avec ce qui les rend importants : montant, fonction, ventes groupées, ventes programmées, déclarations
tardives, et le lien vers le document officiel.

- Prévisualisation du site : https://recherchefr.github.io/actualitesfr/ (non indexée)
- Données publiées par la collecte : branche [`donnees`](https://github.com/recherchefr/actualitesfr/tree/donnees)
- Positionnement et concurrence : [`docs/concurrence-et-positionnement.md`](docs/concurrence-et-positionnement.md)
- État du chantier et priorités : [`RELAIS.md`](RELAIS.md)

## Sources

SEC EDGAR (formulaires 4 et 144, dépôts des sociétés, index quotidien), GLEIF (identités juridiques, CC0),
GDELT (métadonnées de couverture presse, liens uniquement). En cours : déclarations des dirigeants publiées par l'AMF
(BDIF) et la FSMA. X activable sous plafond budgétaire.

## Développement

```bash
npm test
npm run build
npm run collect   # réseau requis
```

Aucune dépendance. Node 20 ou plus. Les informations publiées sont tirées de déclarations réglementaires publiques ;
elles ne constituent ni un conseil en investissement ni une recommandation.
