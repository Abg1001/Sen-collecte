# Mot de passe oublié

SEN Collecte n'utilise plus PostgreSQL par défaut : il n'y a aucun mot de passe de base de données à retenir.

## Super Administrateur
1. Fermez la fenêtre du serveur.
2. Double-cliquez sur `Mot de passe oublie.bat` (ou `npm run reset-admin`, ou `npm run reset-admin -- MonNouveauMotDePasse`).
3. Notez le mot de passe provisoire affiché ; il sera à changer à la connexion.

## Administrateur de groupe ou enquêteur
Le Super Administrateur ouvre « Équipe et comptes » et réinitialise le compte (nouveau mot de passe provisoire).

## Sauvegarde
Serveur arrêté, copiez le dossier `data` : c'est toute la base. Pour restaurer, remettez ce dossier à sa place.

## Si vous avez un fichier `.env` avec `DATABASE_URL`
L'application cherche alors PostgreSQL. Renommez `.env` en `.env.ancien` pour revenir à la base intégrée.
