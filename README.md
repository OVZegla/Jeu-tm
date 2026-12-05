# Thon Mayo Touge — jalon 0

Jeu de conduite touge 3D, jouable dans le navigateur : un seul fichier HTML autonome, sans réseau au lancement.

- **Jeu** : `thon-mayo-touge.html`, généré par `node tools/build.mjs` à partir de `src/` et `exports/nsx_na1_web.json`.
- **Modèle** : `blender/nsx_na1.py` (bpy) produit `.blend`, `.glb`, l'export web compact et les rendus.
- **Essais** :
  - `node tests/physics.mjs`
  - `NODE_PATH=$(npm root -g) node tests/e2e.mjs <dossier_captures>`
- **Documentation** : `docs/REFERENCES.md` (valeurs publiées / hypothèses) et `docs/RAPPORT_ESSAIS.md`.

Commandes :
- **Tactile** : flèches de direction (ou pavé glissant), GAZ, FREIN (marche arrière à l'arrêt en boîte auto), FREIN À MAIN.
- **Clavier** : flèches / ZQSD / WASD, Espace = frein à main, E / C = monter / descendre un rapport (boîte manuelle), R = remise en piste, N = jour/nuit, P = pause, T = télémétrie.
