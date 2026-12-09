# Données de référence

| Fichier | Contenu | Provenance |
|---|---|---|
| `forbes2026-top200.psv` | `rang|nom|fortune en milliards de dollars|âge|pays|secteur`, 200 lignes | Forbes, World's Billionaires 2026, données au 1er mars 2026, repris du dépôt des fiches (verityWt/actualites-milliards, `data/`). Estimations publiées par Forbes, citées comme telles. L'âge n'est pas affiché. |
| `milliardaires-groupes.psv` | `nom|groupes` (noms d'entreprises seulement), 200 lignes | Colonnes 1 et 2 de `data/details-fr.psv` du dépôt des fiches (rédaction Actualites.fr, 24 novembre 2026). Les autres colonnes (rôle, note) ne sont pas reprises : elles n'ont pas été revérifiées. |

Rattachement des déclarations aux fortunes : `config/milliardaires.json` (identifiants CIK relevés le 9 décembre 2026 sur
les pages « Ownership » de la SEC, règle familiale pour l'AMF, groupes cotés suivis).
