# Compte rendu des essais — Jalon 0 + rendu réaliste (2026-12-05)

## Rendu réaliste (three.js, ressources Poly Haven)

Exécuté dans le conteneur cloud : Chromium (Playwright) en rendu logiciel SwiftShader. **Aucun GPU réel, aucun iPhone.** Les performances sur iPhone restent à mesurer par l'utilisateur.

| Essai | Résultat |
|---|---|
| Chargement du HTML autonome (15,1 Mo, ressources en base64, aucune requête réseau) | Prêt en environ 1,3 s, moteur `three` (WebGL2) |
| Atelier : vues 3/4, face, profil, peinture | Rendu OK : sol, briques, props et voiture bâchée Poly Haven, ombre de la NSX |
| Route de jour, 4 points du tracé | Asphalte texturé, accotements, forêt, herbe, rochers, poteaux et câbles, montagnes dans la brume, ombres des arbres |
| Nuit | Ciel étoilé, faisceaux des phares escamotables, halo des phares et feux arrière, catadioptres |
| Triangles par image (passe d'ombre comprise) | Environ 0,4 à 0,7 million selon la vue, qualité Standard |
| `tests/e2e.mjs` complet avec ce moteur | Tout passe, 0 erreur console (détail ci-dessous) |
| Repli : WebGL simple (`#webgl`) et Canvas 2D (`#canvas2d`) | Conservés ; le Canvas 2D passe dans l'e2e |

Pour les longues séquences simulées, l'e2e ne dessine que la dernière image : SwiftShader calcule sur le CPU et ne suit pas ce moteur en temps réel. La physique n'en dépend pas.


Tout a été exécuté dans le conteneur cloud :
- **Navigateur** : Chromium (Playwright) en rendu logiciel SwiftShader, vue paysage 844×390, tactile émulé.
- **Physique** : Node sans affichage.

**Aucun essai sur un vrai iPhone / Safari n'a été fait. Ce test reste à faire par l'utilisateur.**

## Navigateur — `tests/e2e.mjs`

| Essai | Résultat |
|---|---|
| Jouer → rendu réaliste, audio démarré après le geste | OK (`three`, AudioContext `running`) |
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
| Repli Canvas 2D (`#canvas2d`) | Rendu et conduite OK, 0 erreur (29 i/s pendant que l'autre onglet charge le moteur réaliste) |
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
- Rendu réaliste :
  - il demande WebGL2 (Safari 15 ou plus récent) et beaucoup de mémoire graphique ;
  - sur un iPhone ancien, choisir « Qualité 3D : Légère » ou « Rendu : Simple » dans la pause ;
  - la carrosserie de la NSX reste une modélisation par script (lissée), pas un modèle d'atelier.
