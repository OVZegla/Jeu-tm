# Références et provenance — Jalon 0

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

- `blender/nsx_na1.py` : modèle léger **original** construit par script, sans scan ni maillage tiers, à partir des cotes publiées et de proportions estimées.
- Aucun logo ni badge ajouté ; la variante sans badge est donc celle par défaut.
- Dossier de photos de référence (profil, face, 3/4, détails) : **à constituer** pour la phase native, avec provenance par image.

## Son

- Synthèse WebAudio **approximative** : allumage V6 = tr/min ÷ 20, harmoniques, couche VTEC au-dessus de 5 800 tr/min, admission, pneus, vent.
- Aucun enregistrement utilisé. Recherche d'enregistrements C30A sous licence : **à faire** (phase native).
