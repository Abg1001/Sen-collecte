# Déployer SEN Collecte sur Vercel

Vercel n'a pas de disque permanent : la base intégrée (dossier « data ») ne peut pas y fonctionner.
Il faut une base PostgreSQL gérée (gratuite chez Neon ou Supabase). L'application crée elle-même les tables,
le compte de sécurité restreint (RLS) et le Super Administrateur au premier démarrage.

## 1. Base de données (2 minutes)
- Option la plus simple : dans Vercel, onglet **Storage → Create → Neon (Postgres)**, reliez-la au projet.
  Vercel ajoute automatiquement la variable `DATABASE_URL`.
- Ou créez une base sur neon.tech / supabase.com et copiez l'URL de connexion (« Connection string »).
  Utilisez l'URL du compte propriétaire (ex. `neondb_owner`) : un seul compte suffit.

## 2. Projet Vercel
1. Envoyez le dossier du projet sur GitHub (sans `node_modules`, `.next`, `data`, `.env`).
2. vercel.com → **Add New → Project** → importez le dépôt (Framework : Next.js, détecté tout seul).
3. **Settings → Environment Variables** :
   | Variable | Valeur |
   |---|---|
   | `DATABASE_URL` | URL PostgreSQL (étape 1) |
   | `SUPERADMIN_PASSWORD` | mot de passe provisoire du Super Administrateur (≥ 10 caractères) |
   | `APP_URL` | l'adresse finale, ex. `https://sen-collecte.vercel.app` |
   | `LEGAL_OPERATOR`, `LEGAL_EMAIL`, `LEGAL_ADDRESS` | coordonnées de l'exploitant, affichées dans la politique de confidentialité (recommandé) |
   | `REGISTRATION_OPEN` | `false` pour fermer l'inscription libre (facultatif) |
   | `GOOGLE_MAPS_API_KEY` | facultatif (Google Satellite) |
   | `ANTHROPIC_API_KEY` | facultatif (analyse IA des documents importés) |
4. **Deploy**. Ouvrez l'adresse, connectez-vous avec `superadmin` + `SUPERADMIN_PASSWORD` ; le changement de mot de passe est imposé.

## Notes
- Une seule variable de base suffit. L'application bascule elle-même vers le rôle restreint `sencollecte_app` pour chaque requête
  (c'est ce qui garantit l'isolation entre groupes). Si l'hébergeur interdit `CREATE ROLE`, l'erreur s'affiche dans les journaux (Logs).
- Région des fonctions : `cdg1` (Paris, la plus proche de Dakar) — modifiable dans `vercel.json`.
- Vercel limite le corps d'une requête à 4,5 Mo : les photos très lourdes ou documents importés > 4 Mo seront refusés.
- Ne jamais utiliser `SEED_DEMO` ni les comptes `stage2026` en production.
- Erreur « permission denied to set role » : corrigée dans cette version (le rôle est maintenant accordé automatiquement au compte de connexion).

- Si la page affiche « This page couldn't load » et que les logs parlent de `mkdir 'data'` : aucune variable de base n'est vue par l'application. Vérifiez dans **Settings → Environment Variables** que `DATABASE_URL` existe pour **Production**, puis **Deployments → ⋯ → Redeploy** (une variable ajoutée après coup ne s'applique qu'au déploiement suivant).
