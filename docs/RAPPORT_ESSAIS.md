# Compte rendu des essais — Jalon 0 (2026-12-05)

Tout a été exécuté dans le conteneur cloud :
- **Navigateur** : Chromium (Playwright) en rendu logiciel SwiftShader, vue paysage 844×390, tactile émulé.
- **Physique** : Node sans affichage.

**Aucun essai sur un vrai iPhone / Safari n'a été fait. Ce test reste à faire par l'utilisateur.**

## Navigateur — `tests/e2e.mjs`

| Essai | Résultat |
|---|---|
| Jouer → rendu WebGL, audio démarré après le geste | OK (`webgl`, AudioContext `running`) |
| Garage, vue profil : glisser 2 points de l'aile, forme régénérée | OK, aile valide |
| Point tiré dans le pneu | Interférence détectée, bouton « Monter » désactivé |
| Annuler, miroir conservé, montage | OK, aile montée (576 tri) |
| Turbo avec admission directe | Refusé : « Incompatible avec : Admission directe » |
| Multi-touch : direction + gaz, puis + frein à main (3 doigts) | OK, entrées simultanées |
| Relâcher, perte de focus | Toutes les entrées retombent à 0 |
| Montée du col de jour (pilote automatique) | 42 km/h en 2e après 14 s, sur la route |
| Drift scripté (frein à main + contre-braquage, script à 30 Hz) | Glisse amorcée (69°), puis le script finit contre la glissière (voir ci-dessous) |
| Remise en piste | OK, voiture replacée sur la chaussée |
| Nuit : phares escamotables levés, montée de nuit | OK, 68 km/h en 2e, sur la route |
| Retour au garage | OK |
| Rechargement de la page | Aile montée, pièces, LSD 60 %, nuit, brouillon éditable : tout conservé |
| localStorage refusé | Jeu jouable, message « sauvegarde indisponible » |
| Repli Canvas 2D (`#canvas2d`) | Rendu et conduite OK, 50–56 i/s, 0 erreur |
| Portrait | Écran « Tourne ton téléphone » affiché |
| Console | 0 erreur |

## Physique sans affichage — `tests/physics.mjs`

| Essai | Résultat |
|---|---|
| 0–100 km/h, série | 5,87 s (5,94 s sans TCS) |
| 0–100 km/h, prépa atmo | 5,76 s |
| 0–100 km/h, turbo | 5,39 s |
| 400 m DA, série | 13,93 s |
| Freinage 100→0 | 39,6 m |
| Drift, contre-braquage franc | Max 31,7°, rattrapé, pas de tête-à-queue |
| Drift, contre-braquage trop faible | La voiture tourne jusqu'à 90° |
| Autobloquant 0 / 25 / 60 / 100 % (écart de vitesse des roues AR) | 36,8 / 5,6 / 2,6 / 0 rad/s |
| Tour complet, pilote automatique | Environ 86 s, 0 contact mur, en série, turbo, sans TCS et prépa + LSD 60 % |
| Voiture bloquée contre la glissière | Correctif : frottement de Coulomb, la marche arrière dégage la voiture |

## Limites connues

- Physique plane : pas de suspension par roue. Le relief agit par la pente et le transfert de charge.
- Glissières modélisées comme un couloir le long de la route : la collision se fait au centre de la voiture, pas sur sa carrosserie.
- Le drift scripté de l'e2e n'est pas rattrapé avant la glissière : la route fait 7,2 m de large et le script ne relève pas les gaz. La reprise d'adhérence est vérifiée dans l'essai physique.
- Son : synthèse approximative, pas un enregistrement de C30A.
