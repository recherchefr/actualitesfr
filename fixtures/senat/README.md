# Fixtures : déclarations des sénateurs américains (STOCK Act, site eFD du Sénat)

Documents publics du site eFD du Secrétariat du Sénat (efdsearch.senate.gov), obtenus le 9 décembre 2026 avec
l'identification `Actualites.fr Intelligence contact@actualites.fr`, après acceptation des conditions d'utilisation
(« I understand the prohibitions on obtaining and use of financial disclosure reports »), acceptées au nom du projet
par son porteur le 9 décembre 2026. Usage limité à la diffusion d'information au grand public par un média
(5 U.S.C. § 13107(c)) : ces données ne vont ni dans une offre payante ni dans un flux vendu.

| Fichier | Obtenu depuis | Contenu |
|---|---|---|
| `accord-20261209.html` | `GET https://efdsearch.senate.gov/search/home/` | Page d'accord (formulaire `prohibition_agreement`, jeton CSRF de session, expiré) |
| `liste-ptr-20261209.json` | `POST https://efdsearch.senate.gov/search/report/data/` (`report_types=[11]`, reçus depuis le 10/10/2026) | 17 rapports de transactions périodiques électroniques |
| `ptr-66d86a8b-53af-49e8-b99d-95da7b3bdbe6.html` | `/search/view/ptr/66d86a8b-53af-49e8-b99d-95da7b3bdbe6/` | Tommy Tuberville, 3 ventes partielles, symbole dans le nom de l'actif |
| `ptr-2c6aa6e3-1d8d-4ac5-a68a-f9b181eec9f1.html` | `/search/view/ptr/2c6aa6e3-1d8d-4ac5-a68a-f9b181eec9f1/` | David H. McCormick, 9 opérations du conjoint, obligations municipales |
| `ptr-94c5f7b9-cdbc-40b4-aeba-de920da58588.html` | `/search/view/ptr/94c5f7b9-cdbc-40b4-aeba-de920da58588/` | John Boozman, 10 achats, symbole dans la colonne dédiée |
| `ptr-6aa5ccb2-ff27-491a-9314-778b9ab37964.html` | `/search/view/ptr/6aa5ccb2-ff27-491a-9314-778b9ab37964/` | Alan Armstrong, options |
| `ptr-9d3510cc-b11b-4777-a8a8-f0a58e886290.html` | `/search/view/ptr/9d3510cc-b11b-4777-a8a8-f0a58e886290/` | Richard Blumenthal, 33 opérations, actifs « Other » avec blocs société et description (non repris) |

SHA-256 (sortie de `sha256sum`) :

    ba36349e45a87df89238fd6e3988ff517338413f34a89393f258d27056cd3b5f  fixtures/senat/accord-20261209.html
    05df87ec5c352c3901d0a51323616114a22de005f429163dc977c5bebe1ed41b  fixtures/senat/liste-ptr-20261209.json
    cc3870a70fda930c05da72479a7002d3074f4acedf27048b43e1aa767d24e27d  fixtures/senat/ptr-2c6aa6e3-1d8d-4ac5-a68a-f9b181eec9f1.html
    3fe04a84f3e784e39d0d50d4803dc6fd9efcf2a4104f14835b6033b1e8efb65a  fixtures/senat/ptr-66d86a8b-53af-49e8-b99d-95da7b3bdbe6.html
    485bf6da0bd37783d213966b3a8755c3723395dfd0288bfd93c202dd8df8e3cf  fixtures/senat/ptr-6aa5ccb2-ff27-491a-9314-778b9ab37964.html
    0c366450c56d1622a682734937bf7e0b40afa6ec65ec50475fb7202a9e60e4eb  fixtures/senat/ptr-94c5f7b9-cdbc-40b4-aeba-de920da58588.html
    8997a2cf0860da8d744f50f334f44f2d2c7bc0424d5eb6d56d0282031896ad73  fixtures/senat/ptr-9d3510cc-b11b-4777-a8a8-f0a58e886290.html
