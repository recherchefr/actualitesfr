# Actualites.fr Intelligence : données publiées

Branche générée automatiquement par le workflow `Collecte horaire` du dépôt recherchefr/actualitesfr (code de la branche `main`). Ne pas modifier à la main : chaque exécution remplace cette branche par un commit unique.

- `public/latest.json` : vue consommée par la page Radar (entreprises suivies, identités vérifiées, documents officiels, couverture médiatique).
- `public/status.json` : état des sources et des 24 dernières exécutions, y compris les échecs.
- `public/bulletin.html` et `public/bulletin.md` : bulletin de veille daté.
- `public/alertes.xml` : flux Atom des documents officiels des 7 derniers jours, des achats et ventes de dirigeants du portefeuille et des hausses de couverture.
- `public/dirigeants.json` : « Qui achète, qui vend » : plus gros achats (code P) et ventes (code S) déclarés sur 7 jours, achats groupés, dernières opérations par société suivie, couverture de l'index EDGAR.
- `state/records.json` : état incrémental (dédoublonnage, dates de première et dernière observation).

Sources et conditions :

- Métadonnées médias : [GDELT Project](https://www.gdeltproject.org/), usage et redistribution autorisés avec citation. Les articles appartiennent à leurs éditeurs ; seuls titres, liens et métadonnées sont repris. Ces liens ne sont pas des faits vérifiés.
- Documents officiels : SEC EDGAR (données publiques américaines), dont les formulaires 4 des dirigeants.
- Identités juridiques : GLEIF, licence CC0.

Les indicateurs de couverture mesurent une attention médiatique ; ils ne constituent ni une donnée de marché ni un conseil en investissement.
