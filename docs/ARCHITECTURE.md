# Architecture

## Vue d'ensemble

```
Navigateur / téléphone ──HTTPS──> Next.js (pages + API REST /api/v1) ──> base intégrée PGlite (dossier data) ou PostgreSQL 16
                                                                          (RLS : isolation des groupes)
```
Prévu aux phases suivantes : stockage objet compatible S3 (médias), PWA avec IndexedDB (hors ligne),
MapLibre ou Leaflet avec Turf.js (cartes).

## Organisation

- **Commune** : territoire. **Groupe** (table `tenants`, colonne `tenant_id`) : l'espace isolé ; une commune peut en avoir plusieurs.
- « Équipe » au sens du cahier des charges = groupe. La table `teams` permettra des sous-équipes à l'intérieur d'un groupe.
- **Formulaire général** : `forms.tenant_id` vide, géré par le Super Administrateur ; chaque groupe en fera une copie (`source_form_id`) et la déploiera.

## Rôles et parcours

| | Super Administrateur | Administrateur de groupe | Agent enquêteur |
|---|---|---|---|
| Communes et groupes | gère | lit le sien | lit le sien |
| Comptes | tous | enquêteurs de son groupe | son compte |
| Formulaires | tous | ceux de son groupe | ceux déployés dans son groupe |
| Enquêtes | lecture seule | lit et contrôle celles du groupe | les siennes |
| Journal | global | de son groupe | non |

- Super Administrateur : crée la commune → crée le groupe et son administrateur → transmet les identifiants → supervise.
- Administrateur : première connexion, change le mot de passe → crée les enquêteurs → (phases 3 à 5) conçoit et déploie → (phase 8) contrôle.
- Enquêteur : première connexion, change le mot de passe → voit les formulaires déployés → (phases 5 à 7) collecte et synchronise.

## Isolation : comment elle est garantie

1. L'application se connecte avec `sencollecte_app`, qui n'est ni propriétaire ni superutilisateur.
2. Chaque requête ouvre une transaction et transmet seulement l'empreinte du jeton de session.
3. La base en déduit elle-même l'utilisateur, le rôle et le groupe, puis applique les politiques RLS.
   Une clause `WHERE` oubliée dans le code ne peut donc pas exposer un autre groupe.
4. Des clés étrangères composées `(tenant_id, id)` empêchent de rattacher une donnée à un autre groupe.
5. Tant que le mot de passe provisoire n'est pas changé, aucune donnée n'est accessible.

Toute nouvelle table doit activer la RLS, porter `tenant_id` et être ajoutée aux tests.

## Authentification

Argon2id ; jeton aléatoire de 256 bits dans un cookie `HttpOnly`, `SameSite=Lax`, dont seule l'empreinte est stockée ;
durée 12 h ; verrouillage 15 minutes après 5 échecs ; contrôle de l'origine sur les écritures ;
désactivation ou réinitialisation = sessions fermées.

## Limites connues (à traiter en phase 10, ou avant pour le hors ligne)

- Si le serveur applicatif lui-même était compromis (ou en cas d'injection SQL), les fonctions d'authentification
  permettraient d'ouvrir une session au nom d'un autre : la RLS protège des erreurs de code, pas d'un serveur pris.
- Pas de limitation de débit par adresse IP ; le verrouillage permet à un tiers de bloquer un compte dont il connaît le nom.
- La session de 12 h devra être adaptée à la collecte hors ligne (phase 7).
- Interface avec des composants Tailwind maison ; shadcn/ui n'est pas encore intégré.

## Tables

`communes, tenants, teams, users, roles, permissions, role_permissions, sessions, forms, form_versions,
form_sections, form_questions, form_choices, form_deployments, submissions, submission_answers,
submission_locations, submission_media, submission_reviews, submission_audit_logs, gps_tracks,
synchronization_logs, audit_logs`. Géométries en EPSG:4326 avec index GiST ; centroïde calculé par la base.

## Phases livrées ensuite

- **Import** (`src/lib/import`) : chaque format est converti en blocs (titres, lignes, tableaux) puis classé en questions ; XLSForm lu directement ;
  OCR local (Tesseract, français) pour PDF scannés et photos ; analyse par IA facultative. L'original est conservé (`form_files`). Un formulaire importé reste en brouillon.
- **Collecte** (`/collecte`, `src/components/collect.tsx`) : IndexedDB par agent, service worker pour le hors ligne, identifiant local unique (pas de doublon),
  « sous réserve » → validation de fin de journée → envoi ; une enquête n'est effacée du téléphone qu'après confirmation du serveur.
  Le serveur revalide toutes les réponses, retire les réponses masquées et recalcule les champs automatiques.
- **Vérification** : valider / ne pas valider / renvoyer pour correction, avec motif ; l'agent voit l'état dans « Suivi ». Un seul Super Administrateur, qui peut tout contrôler.
- Médias stockés dans PostgreSQL (`bytea`, protégés par la RLS) ; migration vers un stockage S3 prévue pour les gros volumes.

## Géographie, zones et exports (v3)
- Pas de PostGIS : positions en `lat`/`lng`, zones en GeoJSON (`zones`, `zone_agents`), calculs avec turf. Limites en WGS84 (EPSG:4326).
- Un enquêteur ne lit que ses zones et la limite de la commune (RLS). Elles sont mises en cache sur le téléphone.
- Groupes de questions codés (`form_sections.code`, « A. », « B. »).
- Exports `/api/v1/exports` : xlsx, csv, geojson, gpkg, shapefile, zip + médias ; chaque export est journalisé.
- Une enquête `rejected` ou `to_correct` peut être refaite et renvoyée par son agent (le serveur la remet « en vérification »).
