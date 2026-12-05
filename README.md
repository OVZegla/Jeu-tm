# Thon Mayo Touge — jalon 0 + rendu réaliste

Jeu de conduite touge 3D, jouable dans le navigateur : un seul fichier HTML autonome, sans réseau au lancement.

- **Jeu** : `thon-mayo-touge.html` (environ 15 Mo), généré par `npm install && node tools/build.mjs`.
  - sources : `src/js` (jeu), `src/r3` (rendu réaliste three.js) et `assets/` (pack Poly Haven CC0) ;
  - `node tools/build.mjs --lite` produit la version légère sans rendu réaliste.
- **Ressources** : chaîne Poly Haven, à lancer dans l'ordre :
  - `tools/fetch_assets.py` ;
  - puis, avec le python de Blender (bpy + numpy + Pillow) : `process_models.py`, `bake_impostors.py`, `pack_assets.py` (ce dernier lance aussi `slim_assets.py`).
- **Modèle** : `blender/nsx_na1.py` (bpy) produit `.blend`, `.glb`, l'export web compact et les rendus. Le rendu réaliste utilise le modèle « Honda NSX 1990 » de Lexyc16 (Sketchfab, CC BY 4.0), converti par `blender/nsx_sketchfab.py` (format binaire compact gzip, `assets/car/`) ; voir `docs/REFERENCES.md`.
- **Essais** :
  - `node tests/physics.mjs`
  - `NODE_PATH=$(npm root -g) node tests/e2e.mjs <dossier_captures>`
- **Documentation** : `docs/REFERENCES.md` (valeurs publiées / hypothèses) et `docs/RAPPORT_ESSAIS.md`.

Commandes :
- **Tactile** : flèches de direction (ou pavé glissant), GAZ, FREIN (marche arrière à l'arrêt en boîte auto), FREIN À MAIN.
- **Clavier** : flèches / ZQSD / WASD, Espace = frein à main, E / C = monter / descendre un rapport (boîte manuelle), R = remise en piste, N = jour/nuit, P = pause, T = télémétrie.
