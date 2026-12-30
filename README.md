# DYNARISK · Inventaire floristique de l’île Panchout à Yerres

[Carte publique](https://ilyashammouti.github.io/webmap-SYAGE/)

La carte fonctionne sur un hébergement statique, sans compilation. Pour la lancer depuis la racine du dépôt, exécuter `python3 -m http.server 8000 --bind 127.0.0.1`, puis ouvrir le port 8000 dans le navigateur.

## Déplacer un groupe

1. Activer **Modifier les points**.
2. Cliquer ou toucher chaque point à inclure. Une coche signale les points sélectionnés. Toucher à nouveau un point le retire du groupe.
3. Pour ajouter plusieurs points à la fois, choisir **Rectangle** (icône en pointillés sur mobile) et tracer un cadre sur la carte. Seuls les points des couches et espèces affichées sont sélectionnés. Masquer un point par un filtre le retire de la sélection.
4. Faire glisser un point coché pour déplacer le groupe. La flèche de retour annule le déplacement entier. La croix désélectionne les points sans annuler leur déplacement. Glisser un point non sélectionné le déplace seul et désélectionne le groupe précédent.
5. Choisir **Enregistrer** pour conserver les positions dans le navigateur ou **Annuler** pour abandonner la session.

Au clavier, Tab permet de passer d’un point à l’autre, Entrée ou Espace de changer sa sélection et les flèches de déplacer le groupe depuis un point sélectionné. Échap quitte le mode rectangle ou vide la sélection.

## Corriger une position

1. Choisir **Modifier les points** pour déplacer plusieurs observations, ou ouvrir une fiche et choisir **Déplacer ce point** pour zoomer sur une observation. Si plusieurs fiches occupent les mêmes coordonnées, utiliser le sélecteur en haut de la fiche.
2. Faire glisser le point à la souris ou au doigt. Au clavier, sélectionner un point avec Tab et utiliser les flèches. Maintenir Maj pour avancer de dix pixels.
3. Utiliser la flèche de retour ou Ctrl+Z (⌘+Z sur Mac) pour annuler le dernier déplacement. **Annuler** abandonne toute la session en cours.
4. Choisir **Enregistrer** pour conserver les nouvelles positions dans le navigateur. Pour retrouver les coordonnées du relevé, ouvrir la fiche, choisir **Rétablir la position initiale** et enregistrer.

Les corrections restent dans le stockage local du navigateur pour cette origine. Effacer les données du site supprime les corrections. Elles ne sont pas publiées sur GitHub Pages et ne sont pas synchronisées entre appareils.

**Exporter** télécharge les 220 observations, même si un filtre est actif, en GeoJSON (WGS 84, longitude puis latitude). Chaque point conserve son identifiant et ses métadonnées. Les 30 points d’espèces envahissantes sont inclus une seule fois. La couche rouge les met en évidence dans l’inventaire complet. Pour les isoler, laisser cette couche active et masquer les points d’inventaire.

Les polygones et les statistiques des zones correspondent au relevé initial. Les déplacements ne modifient pas ces données.

## Fichiers et vérification

- `inventory.js` contient les observations, les surfaces, les zones et l’index de recherche de l’inventaire d’origine. Conserver les identifiants des points lors des mises à jour pour maintenir le lien avec les positions locales.
- `map.js` pilote Leaflet, la recherche, les corrections et l’export. `index.html` et `style.css` définissent l’interface.
- `python3 tests/test_map.py` lance les tests fonctionnels avec Python, Playwright et Chromium. Le serveur de test est temporaire et les requêtes vers les services externes sont bloquées pendant les tests. Au besoin, installer ces outils avec `python3 -m pip install playwright` et `python3 -m playwright install chromium`.

## Sources

Les fonds en ligne proviennent d’[OpenStreetMap](https://www.openstreetmap.org/copyright) et d’Esri World Imagery. Les fiches conservent les sources Pl@ntNet et SW Maps de l’inventaire.

Le fond de secours local `assets/plan-ign.jpg` couvre les environs de l’île. Il provient du [Plan IGN](https://www.data.gouv.fr/datasets/plan-ign), © IGN 2026, [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). L’[extrait WMS en projection EPSG:3857](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLES=&CRS=EPSG:3857&BBOX=275608.565,6224722.058,279430.416,6226871.85&WIDTH=3200&HEIGHT=1800&FORMAT=image/jpeg) est moins détaillé que les tuiles en ligne aux niveaux de zoom élevés.

Les licences de [Leaflet 1.9.4](assets/leaflet/LICENSE) et de la [police Manrope](assets/manrope-LICENSE.txt) accompagnent les fichiers locaux.
