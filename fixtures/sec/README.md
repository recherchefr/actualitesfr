# Jeux de test SEC : provenance

Documents réels déposés à la SEC (EDGAR), recopiés le 9 décembre 2026 depuis le dépôt public
[dgunning/edgartools](https://github.com/dgunning/edgartools) (licence MIT), commit
`257213538fa3200b739a8fdc9a3e3c00f9d753dd`. Contenu non modifié, sauf l'index (extrait de lignes, voir ci-dessous).
Les documents EDGAR sont publics. Ils servent uniquement aux tests : ne jamais les publier comme actualité.

| Fichier | Chemin d'origine dans edgartools | Contenu | SHA-256 |
|---|---|---|---|
| `form4-374water-2025-04-30.xml` | `data/ownership/374WaterForm4.xml` | Form 4, 374Water Inc. (SCWO), attribution d'actions gratuites, schéma X0508 avec case 10b5-1 | `6517d04a6984015e99fc021a042278b00818eefec04e1e191d4f65d21f1f14e6` |
| `form4-snowflake-2022-12-13.xml` | `data/form4.snow.xml` | Form 4, Snowflake Inc. (SNOW), exercice d'options puis ventes à prix moyen pondéré | `ce4e1d7e029402792cf56a963a6cde0267f083cca1955d441a8d7bb8d7634b63` |
| `form4-vertex-derive-2020-10-15.xml` | `data/ownership/VertexForm4.derivative-only.xml` | Form 4, Vertex Pharmaceuticals (VRTX), tableau des dérivés seul | `3cb6744042144ca67c4b478e81e5c15f6b9835b83a18cc0907e183ab67a8342f` |
| `soumission-0001127602-25-001055.txt` | `data/sgml/0001127602-25-001055.txt` | Soumission complète (en-tête SGML et XML intégré), Form 4, AAR Corp, 10 janv. 2025 | `06c615e698e56c348ef98b06770d914f5657f4879d82ba09221cd5be7d85e5a0` |
| `index-form-20200318-extrait.idx` | `data/index_files/form.20200318.idx` | Index quotidien EDGAR du 18 mars 2020 : lignes 1 à 13 (en-tête et deux dépôts), puis les 12 premières lignes « 4 », les 3 premières « 4/A », les 2 premières « SC 13G », « SC 13G/A » et « 144 » | `debcc719be0b5784441b91f60e1f83509e9f2e4cc0838d9c1f2255b3a84895ba` |

URL SEC d'origine : non indiquée par le dépôt source pour les fichiers XML. Pour la soumission AAR Corp,
le numéro d'enregistrement `0001127602-25-001055` figure dans le document lui-même.

## Documents téléchargés directement depuis sec.gov (9 décembre 2026)

| Fichier | URL d'origine | Contenu | SHA-256 |
|---|---|---|---|
| `flux-derniers-depots-20261209.xml` | `https://www.sec.gov/cgi-bin/browse-edgar?action=getcurrent&type=4&owner=only&start=0&count=100&output=atom` | Flux « Latest Filings » du 9 déc. 2026, 12:39 heure de New York : 100 entrées, 50 dépôts Form 4 et 4/A | `f130d84dd4a38aadc3558dbc1fe8b4ad96a4ad40bebf393011d04d3c1be005d5` |
| `form4-tesla-2026-12-08.xml` | `https://www.sec.gov/Archives/edgar/data/1318605/000110465926135696/tm2631517-1_4seq1.xml` | Form 4, Tesla, Vaibhav Taneja (directeur financier) : exercice le 5 déc., vente le 7 déc. | `350d79b8d92da8d1cbcd1c9d5ff26f1cff51adcffc4dafc4cce296830c704008` |
| `form4-nvidia-2026-11-19.xml` | `https://www.sec.gov/Archives/edgar/data/1045810/000169684126000016/wk-form4_1795470863.xml` | Form 4, Nvidia, Timothy S. Teter : plusieurs ventes le 19 nov. à des prix différents | `c7ee40386d6a142d3c644acc348ce994aaf1f57a1ce8207fa40e0b9148f73077` |
| `index-form-20261204-extrait.idx` | `https://www.sec.gov/Archives/edgar/daily-index/2026/QTR4/form.20261204.idx` | Index quotidien du 4 déc. 2026 (HTTP 200, 708 656 octets) : deux lignes de provenance ajoutées, les 11 premières lignes d'origine (en-tête sur deux lignes, format constaté en déc. 2026), une ligne « 1-A », les lignes des 3 premiers dépôts « 4 », du premier « 4/A » et la première « 144 » | `969216fa7ad59e16e1da784a8c78bcdc5d92dc314dbc9a2deccc44a34841b603` |
