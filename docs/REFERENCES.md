# Références et provenance — Jalon 0 + rendu réaliste

Statut : les sources ci-dessous ont été consultées **par recherche web (extraits de résultats)**, pas en lecture intégrale.
Chaque valeur « publiée » est à revérifier sur la page source avant la phase native.

## Valeurs publiées (Honda NSX E-NA1, 5MT, 1990)

| Grandeur | Valeur | Source |
|---|---|---|
| Dimensions L×l×H | 4 430 × 1 810 × 1 170 mm | Factbook Honda 1990.09 |
| Empattement | 2 530 mm | Factbook Honda 1990.09 |
| Masse 5MT | 1 350 kg | Factbook Honda 1990.09 |
| Moteur | C30A, V6 DOHC VTEC, 2 977 cm³, 90,0 × 78,0 mm, 10,2:1 | Factbook, page moteur C30A |
| Puissance | 280 PS / 7 300 tr/min (4AT : 265 PS / 6 800) | Factbook, page C30A |
| Couple | 30,0 kgm (≈ 294 N·m) / 5 400 tr/min | Factbook |
| Rapports 5MT | 3,071 · 1,952 · 1,400 · 1,033 · 0,771 · AR 3,186 | Factbook, j-garage |
| Pont 5MT | 4,062 (identique dans le dossier de presse Acura 1991) | j-garage, Acura |
| Pneus | AV 205/50ZR15 · AR 225/50ZR16 | j-garage |

Liens :
- [Honda factbook NSX 1990.09 — caractéristiques](https://www.honda.co.jp/factbook/auto/NSX/19900913/ns90-036.html)
- [Honda — C30A, histoire des moteurs VTEC](https://www.honda.co.jp/sportscar/vtec_history/C30A/)
- [Honda Global — C30A NSX VTEC DOHC](https://global.honda/en/tech/engine/car/C30A_NSX_vtec_DOHC/)
- [j-garage — fiche NSX](https://j-garage.com/honda/nsxspec1.html)
- [Acura — dossier de presse NSX 1991](https://acuranews.com/en-US/releases/1991-acura-nsx-introduction)

Divergence signalée : pont 4AT 4,066 (j-garage) ou 4,428 (Acura US). Non utilisée, le jeu ne simule que la 5MT.

## Hypothèses de simulation (paramètres de jeu, non publiés)

- Voies AV 1 510 / AR 1 530 mm : à vérifier.
- Porte-à-faux avant 0,90 m (modèle Blender) : estimé.
- Rayons de roue 0,293 / 0,316 m : calculés depuis les cotes de pneus.
- Répartition 42/58, hauteur du centre de gravité 0,46 m, inertie de lacet 2 150 kg·m², inertie moteur 0,16 kg·m².
- Rupteur 8 000 tr/min, Cx 0,32, surface frontale 1,80 m², efforts de freinage, frein à main 1 600 N·m, braquage 33°.
- Courbe de couple pleine charge **estimée**. Seuls les points 294 N·m @ 5 400 et 280 PS @ 7 300 sont publiés. Bascule VTEC supposée à 5 800 tr/min.
- Pneus (Pacejka simplifié), autobloquant à friction, TCS, ABS : modèles de jeu.
- Pièces (admission, échappement, ECU, turbo 0,6 bar) : gains **fictifs de démonstration**, affichés « estimation » dans le garage.

## Modèle 3D

- **Rendu réaliste (three.js)** : « [Honda NSX 1990](https://sketchfab.com/3d-models/honda-nsx-1990-1cc15628a00a4739a6b6c01128927c8d) » par **Lexyc16** (Sketchfab), licence **CC BY 4.0** (attribution obligatoire), réalisé sous Blender 2.90, publié le 14/11/2020. Téléchargé par l'API Sketchfab (GLB) dans `assets_src/nsx_sketchfab/` (non versionné, métadonnées dans `model_info.json`).
  Modifications (`blender/nsx_sketchfab.py`, `tools/car_textures.py`) : mise à l'échelle uniforme sur l'empattement publié (2,530 m, facteur 1,4768), axes du jeu, une seule roue gardée comme gabarit (le jeu place et braque les quatre, rayon ramené aux pneus 205/50R15 et 225/50R16), décimation des pièces denses (≈ 50 500 triangles au total), phares escamotables séparés gauche/droite avec la charnière et l'angle (28,6°) tirés de l'animation du modèle, textures recadrées. Les logos, plaques et marquages du modèle d'origine sont conservés à la demande de l'utilisateur (usage personnel).
  À noter : la texture des feux arrière du modèle est une photo, et les jantes sont des jantes maille d'accessoire, pas les jantes d'origine NA1.
- `blender/nsx_na1.py` : modèle léger **original** construit par script, sans scan ni maillage tiers, à partir des cotes publiées et de proportions estimées. Il sert aux rendus WebGL1 et Canvas 2D, et de secours au rendu réaliste (navigateur sans `DecompressionStream`).
- Ce modèle léger n'a ni logo ni badge.
- Dossier de photos de référence (profil, face, 3/4, détails) : **à constituer** pour la phase native, avec provenance par image.

## Ressources graphiques du rendu réaliste (Poly Haven, CC0)

Toutes les ressources tierces viennent de [Poly Haven](https://polyhaven.com) sous licence **CC0** (domaine public, sans attribution obligatoire ; les auteurs sont cités par courtoisie). Elles sont téléchargées par `tools/fetch_assets.py`, qui garde la liste complète dans `assets_src/provenance.json`. Elles sont ensuite réduites et converties par `tools/process_models.py`, `tools/bake_impostors.py`, `tools/pack_assets.py` et `tools/slim_assets.py`, puis embarquées dans le HTML (`assets/manifest.json`).

| Rôle dans le jeu | Ressource | Auteurs |
|---|---|---|
| HDRI (ciel et éclairage de jour) | [`kloofendal_48d_partly_cloudy_puresky`](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal, Jarod Guest |
| HDRI (ciel et éclairage de nuit) | [`kloppenheim_02_puresky`](https://polyhaven.com/a/kloppenheim_02_puresky) | Greg Zaal, Jarod Guest |
| HDRI (reflets dans l’atelier) | [`autoshop_01`](https://polyhaven.com/a/autoshop_01) | Oliksiy Yakovlyev |
| Texture : route et parking | [`asphalt_02`](https://polyhaven.com/a/asphalt_02) | Rob Tuytel |
| Texture : accotements, terre caillouteuse | [`forest_ground_04`](https://polyhaven.com/a/forest_ground_04) | Rob Tuytel, Rico Cilliers |
| Texture : herbe | [`sparse_grass`](https://polyhaven.com/a/sparse_grass) | Amal Kumar |
| Texture : aiguilles sous les sapins | [`forest_leaves_04`](https://polyhaven.com/a/forest_leaves_04) | Rob Tuytel |
| Texture : roche des talus | [`rock_face_03`](https://polyhaven.com/a/rock_face_03) | Dario Barresi, Rico Cilliers |
| Texture : sol de l’atelier | [`garage_floor`](https://polyhaven.com/a/garage_floor) | Jenelle van Heerden |
| Texture : bardage de l’atelier | [`corrugated_iron`](https://polyhaven.com/a/corrugated_iron) | Jenelle van Heerden, Dimitrios Savva |
| Texture : rideau métallique | [`painted_metal_shutter`](https://polyhaven.com/a/painted_metal_shutter) | Dario Barresi, Rico Cilliers, Charlotte Baglioni |
| Texture : murs en brique | [`painted_brick`](https://polyhaven.com/a/painted_brick) | Amal Kumar |
| Modèle : sapins (imposteurs 8 vues × 3 variantes) | [`fir_sapling_medium`](https://polyhaven.com/a/fir_sapling_medium) | Rob Tuytel, Rico Cilliers |
| Modèle : touffes d’herbe (imposteurs) | [`grass_medium_01`](https://polyhaven.com/a/grass_medium_01) | Rob Tuytel, Rico Cilliers |
| Modèle : rochers moussus | [`rock_moss_set_01`](https://polyhaven.com/a/rock_moss_set_01) | Kless Gyzen |
| Modèle : rochers moussus | [`rock_moss_set_02`](https://polyhaven.com/a/rock_moss_set_02) | Kless Gyzen |
| Modèle : fougères | [`fern_02`](https://polyhaven.com/a/fern_02) | Rob Tuytel, Rico Cilliers |
| Modèle : buissons | [`shrub_04`](https://polyhaven.com/a/shrub_04) | Rico Cilliers |
| Modèle : souches | [`tree_stump_01`](https://polyhaven.com/a/tree_stump_01) | Rob Tuytel |
| Modèle : troncs morts | [`dead_tree_trunk`](https://polyhaven.com/a/dead_tree_trunk) | Rob Tuytel |
| Modèle : poteaux électriques | [`modular_electricity_poles`](https://polyhaven.com/a/modular_electricity_poles) | James Ray Cock |
| Modèle : séparateurs béton | [`concrete_road_barrier`](https://polyhaven.com/a/concrete_road_barrier) | Amal Kumar |
| Modèle : lampadaires | [`street_lamp_01`](https://polyhaven.com/a/street_lamp_01) | Josh Dean |
| Modèle : pneus usagés | [`old_tyre`](https://polyhaven.com/a/old_tyre) | MP |
| Modèle : panneau sol glissant | [`WetFloorSign_01`](https://polyhaven.com/a/WetFloorSign_01) | Fran Calvente |
| Modèle : cartons | [`cardboard_box_01`](https://polyhaven.com/a/cardboard_box_01) | Rahul Chaudhary |
| Modèle : servante d’atelier | [`tool_cart`](https://polyhaven.com/a/tool_cart) | Savva Zakharov |
| Modèle : chariot de rangement | [`industrial_storage_cart`](https://polyhaven.com/a/industrial_storage_cart) | Jule Bielitz |
| Modèle : gonfleur | [`tire_pump`](https://polyhaven.com/a/tire_pump) | Garrison Gager |
| Modèle : suspensions d’atelier | [`hanging_industrial_lamp`](https://polyhaven.com/a/hanging_industrial_lamp) | Kuutti Siitonen |
| Modèle : extincteur | [`korean_fire_extinguisher_01`](https://polyhaven.com/a/korean_fire_extinguisher_01) | UM JOORIN |
| Modèle : voiture bâchée | [`covered_car`](https://polyhaven.com/a/covered_car) | MP |
| Modèle : appliques murales | [`industrial_wall_lamp`](https://polyhaven.com/a/industrial_wall_lamp) | Kuutti Siitonen |

Transformations faites, sans aucun changement de licence :
- textures ramenées à 512 ou 1024 px ;
- modèles décimés ;
- cartes alpha des feuillages fusionnées dans la couleur de base ;
- sapins et herbe rendus en imposteurs (Blender Cycles) ;
- HDRI réduites à 512×256 (jour) et 256×128 (nuit, atelier), avec le soleil plafonné pour les ombres.

Le ciel affiché est l'hémisphère haut des mêmes HDRI.

Créé pour le jeu, sans ressource tierce :
- les rails, poteaux de balisage, panneaux de virage et miroirs ;
- la route et le terrain, construits sur les données du tracé ;
- le bâtiment de l'atelier et son enseigne ;
- la NSX.

La NSX vient de `blender/nsx_na1.py`. La version `--hd` (`exports/nsx_na1_hd.json`, environ 15 000 triangles) reprend les mêmes cotes que la version légère, avec un maillage plus dense et plus de détails.

## Son

- Synthèse WebAudio **approximative** : allumage V6 = tr/min ÷ 20, harmoniques, couche VTEC au-dessus de 5 800 tr/min, admission, pneus, vent.
- Aucun enregistrement utilisé. Recherche d'enregistrements C30A sous licence : **à faire** (phase native).
