# SEN Collecte

« Collecter, géolocaliser, contrôler et valoriser les données »

## État d'avancement

| Fonction | État |
|---|---|
| Authentification, rôles, isolation des groupes (RLS) | Fait, testé |
| Communes, groupes, comptes, journal | Fait, testé |
| Import de n'importe quel document (Word, Excel, PDF même scanné, photo…) puis relecture ; groupes « A. », « B. » reconnus | Fait, testé |
| Éditeur : groupes codés, sélection de plusieurs questions et déplacement vers un groupe | Fait, testé |
| Zones d'intervention : dessin ou import GeoJSON/Shapefile, affectation aux enquêteurs, carte admin et carte enquêteur | Fait |
| Collecte mobile hors ligne, « sous réserve », validation et envoi de fin de journée | Fait, testé |
| Vérification ; l'agent voit la décision ; refaire/corriger et renvoyer une enquête non validée | Fait, testé |
| Exports xlsx / csv / geojson / GeoPackage / Shapefile / ZIP avec médias (points ouvrables dans QGIS) | Fait, testé |
| Notification à l'enquêteur à l'affectation d'une zone ; alerte sonore hors limite et formulaire bloqué | Fait, testé (logique) |
| Fond Google Satellite via l'API officielle Map Tiles (clé `GOOGLE_MAPS_API_KEY`) | Fait, non testé avec une vraie clé |
| Analyses : graphiques de tous types, interprétations automatiques, croisements, cartes thématiques, rapport imprimable | Fait, testé |
| Doublons, seuil de précision GPS à l'enregistrement, PDF natif, stockage objet | À faire |

## Accueil public, espaces personnels et projets (v1.1)
- `/` : page d'accueil publique ; `/inscription` : toute personne peut créer son propre espace (groupe indépendant, administrateur de son espace). Fermable avec `REGISTRATION_OPEN=false`.
- `/projets` : un administrateur crée des projets d'étude (7 types) avec des modèles de formulaires proposés ou un formulaire libre, et déclare la nature des données (personnelles, sensibles).
- `/confidentialite` et `/conditions` : politique de confidentialité et conditions d'utilisation ; l'acceptation est enregistrée à l'inscription. Renseignez `LEGAL_OPERATOR`, `LEGAL_EMAIL`, `LEGAL_ADDRESS`.
- Super Administrateur : onglets « Projets » (tous les projets, décisions conforme / en examen / suspendre / archiver / réactiver, motivées et journalisées) et « Espaces personnels ».
- Migrations 007 et 008 : ajouts uniquement, aucune table existante modifiée.

## Installation locale (sans PostgreSQL)

Prérequis : Node.js 22 ou plus. **Aucun fichier .env et aucun mot de passe de base de données.**

- Windows : double-cliquez sur `Demarrer SEN Collecte.bat`, puis ouvrez http://localhost:3000.
- Autre : `npm ci && npm run build && npm start`.

Au premier démarrage, le compte `superadmin` est créé ; son mot de passe provisoire est dans
`data/mot-de-passe-initial.txt` (à changer à la première connexion). Oublié : `Mot de passe oublie.bat`.
La base est le dossier `data` : sauvegarde = copier ce dossier serveur arrêté.

Essai avec deux communes d'exemple : définissez `SEED_DEMO=true` avant le premier démarrage
(comptes `hann_bel_air` / `grand_mbao`, mot de passe provisoire `stage2026`). **Jamais en production.**

Mise à jour d'une version déjà installée : copiez les nouveaux fichiers par-dessus, supprimez `.env` s'il contient `DATABASE_URL`,
puis relancez `Demarrer SEN Collecte.bat` : il réinstalle les composants et reconstruit l'application tout seul.

Fonds de carte : Plan (OpenStreetMap), Clair (Carto) et Satellite (Esri World Imagery) sont proposés sur toutes les cartes, avec une option « Noms de lieux ».
Ces services sont tiers : respectez leurs conditions d'utilisation (l'usage intensif ou commercial d'Esri peut demander une licence ArcGIS ;
OpenStreetMap exige un usage raisonnable). Hors connexion, seuls les contours et les points restent visibles, pas le fond.

PostgreSQL externe : au démarrage, le serveur applique tout seul les migrations manquantes si `DATABASE_OWNER_URL` est défini dans `.env`.
Sinon, lancez `npm run migrate` après chaque mise à jour.

Google Satellite : créez une clé Google Cloud avec « Map Tiles API » activée (facturation requise), puis créez un fichier `.env`
contenant uniquement `GOOGLE_MAPS_API_KEY=votre_clé`. La clé reste sur le serveur. Un sélecteur de fond apparaît alors sur les cartes.

Alerte hors limite : l'enquêteur dont les zones sont définies est bloqué hors de celles-ci (relevé GPS d'une précision de 100 m ou mieux,
confirmé deux fois de suite). Sans zone ni limite de commune, aucune restriction. La correction d'une enquête déjà envoyée n'est pas bloquée.

PostgreSQL externe (avancé) : voir `.env.example`.

## Tests

```bash
npm run build && npm test
```

Les tests utilisent une base intégrée jetable et le port 3100.
Ne les lancez pas sur le serveur de production.

## Mise en ligne

Derrière un proxy **HTTPS** (la géolocalisation l'exige) : `APP_URL=https://votre-domaine`. La base intégrée convient à une
instance unique ; pour plusieurs serveurs ou de gros volumes, utilisez PostgreSQL (voir `.env.example`).

**Vercel / Netlify** : suivez `docs/VERCEL.md` (une base PostgreSQL gérée type Neon + 3 variables d'environnement).

Voir `docs/ARCHITECTURE.md` pour le modèle de données, les rôles et la sécurité.
