# Jeux de test AMF : provenance

Documents réels publiés par l'AMF dans la BDIF, téléchargés le 9 décembre 2026 depuis l'environnement de Claude.
Les fichiers `.txt` sont la sortie de `pdftotext -enc UTF-8` (poppler 24.02) sur chaque PDF : ils servent de texte de
référence aux tests du lecteur. Documents publics ; usage limité aux tests, jamais republiés comme actualité.

- `liste-bdif-dd-20261209.json` : réponse de `https://bdif.amf-france.org/back/api/v1/informations?TypesInformation=DD&From=0&Size=50`
  (50 déclarations publiées du 8 au 9 déc. 2026), SHA-256 `47ae6c062f1a2fc5e967842b2b1e6c3d9e56ce9a4fe8a71633f9bd5f3ca26e57`.

| Fichier | URL d'origine | SHA-256 |
|---|---|---|
| `2026DD1164571.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164571/5AD9AE0FE33BB88C2751B4629332E304B923815A489FA285D983DE276760FF9C.pdf` | `198680974130a91f84cc09eecce99b862f0ccb19face3bb0cfd8319ae6af5eb6` |
| `2026DD1164596.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164596/FC17C32E373F3F2D6F32E963750D2C4B7826336722DCE39352DA1E1C2030B568.pdf` | `a37ab2c194eccebef7c3370740b0911be371cf9c3f40123bf63ea2c26e77376f` |
| `2026DD1164716.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164716/4212242DAC1ACF9FC4215E5704D3A8B77EB0F869785D2E1BA55B017999F1E912.pdf` | `85c7a7d7f126530d865e3452b9363ace2ed141480ba1731af169e7ffa331588e` |
| `2026DD1164816.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164816/2A0AC7723DE7CCBF3C8B09A83F346C53926D96CB72FFF18FAA499464585F9D35.pdf` | `00ce50622fd3f4f3cb98647ec9caa45cc3fedab62b22de118edefd873f14ced0` |
| `2026DD1164861.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164861/BE303112546A906F7B7834996D2EFF6F3B02EA9000640C9A37A5086D982FD7E6.pdf` | `26eeac370d19424a73bca8d09b6152f7d654d758b9153338dfcda00cbf9f9d58` |
| `2026DD1164867.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164867/F7B550AD8714A098C2920B82620D1C1983D7C832E87D65F98D64937A1746FC01.pdf` | `75d59ce3a8ad3db4c2f22b570fdf2000e32d60da0e7611920a22d66fbc7e41b2` |
| `2026DD1164894.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164894/6DAAB88C913E053C3A3AE5A73F639CB456C57E08646452CFE3096B4DF07C8115.pdf` | `fc793d8a376d2ec314c62ff4833112ec322c36a74f49fed2d671818a6f2befd8` |
| `2026DD1164961.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164961/BB300FACB05D4C5E20B7E1945DD82D060EC665A63C64906D0D32FF35025F98C4.pdf` | `dd3baecc6c39617fd7213c5fe884f1bf1d26bcc720f888ef2475b75fd6719905` |
| `2026DD1164982.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1164982/08A531E5BA2B57F6DF1BD8012112BAAC4DE5321FF4BE672995CBE57F21D8326A.pdf` | `6fe211f4d9472d73643c84c3f6e9cbc9d370e73bfb0e49c2942abab9095308da` |
| `2026DD1165147.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1165147/A425F0191623734BB94BAE6F1DCD4EDED9D6F6C4EE266F43D0E0E92075AA7385.pdf` | `a7239cb6983ed0869044ebfbf1f9b90448e4d5bfc7a0aa7d173b3e1f3904b6d6` |
| `2026DD1165220.pdf` | `https://bdif.amf-france.org/back/api/v1/documents/2026/2026DD1165220/08585306661CE2FF7E84218DB674E84960C90C60599368F7698031BBBB778319.pdf` | `6ffcf78863298363c99cdf4d169b8dcbd196538d46869156a74372353d9a38e9` |

Cas couverts : cession sur le marché (Air Liquide, Unibail-Rodamco-Westfield), cessions liées à un plan d'actions de
performance (Dassault Systèmes, deux dirigeants le même jour), remises d'actions de performance (Wendel, AXA), achat
sur le marché (Nexans), souscription (Eramet), acquisition hors marché par une personne morale liée (Ubisoft),
parts de fonds d'actionnariat salarié (TotalEnergies), aller-retour du même jour déclaré tardivement (Elior).
