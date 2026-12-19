# Installation guidee de SEN Collecte sous Windows.
# Utilisation (dans le dossier sen-collecte) :
#   powershell -ExecutionPolicy Bypass -File .\installer-windows.ps1
$ErrorActionPreference = "Stop"

$psql = Get-ChildItem "C:\Program Files\PostgreSQL\*\bin\psql.exe" -ErrorAction SilentlyContinue | Sort-Object FullName | Select-Object -Last 1
if (-not $psql) { Write-Host "PostgreSQL est introuvable. Installez-le d'abord (postgresql.org/download/windows)." -ForegroundColor Red; exit 1 }
Write-Host "PostgreSQL trouve : $($psql.FullName)"

function Ask-Plain($text) {
  $s = Read-Host $text -AsSecureString
  [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))
}

# 1. Mot de passe du compte postgres (celui choisi a l'installation de PostgreSQL)
while ($true) {
  $owner = Ask-Plain "Mot de passe du compte 'postgres' (celui de l'installation de PostgreSQL)"
  $env:PGPASSWORD = $owner
  & $psql.FullName -U postgres -h localhost -d postgres -tAc "select 1" 2>$null | Out-Null
  if ($LASTEXITCODE -eq 0) { break }
  Write-Host "Mot de passe incorrect. Reessayez (ou desinstallez/reinstallez PostgreSQL avec un mot de passe que vous notez)." -ForegroundColor Yellow
}

# 2. Base de donnees et PostGIS
$exists = & $psql.FullName -U postgres -h localhost -d postgres -tAc "select 1 from pg_database where datname='sencollecte'"
if (-not $exists) { & $psql.FullName -U postgres -h localhost -d postgres -c "create database sencollecte" | Out-Null }
& $psql.FullName -U postgres -h localhost -d sencollecte -c "create extension if not exists postgis" 2>$null | Out-Null
if ($LASTEXITCODE -ne 0) {
  Write-Host "`nPostGIS n'est pas installe. Ouvrez 'Application Stack Builder' (menu Demarrer > PostgreSQL),"  -ForegroundColor Red
  Write-Host "choisissez Spatial Extensions > PostGIS, installez, puis relancez ce script." -ForegroundColor Red
  exit 1
}

# 3. Fichier .env
$appPwd = -join ((48..57) + (65..90) + (97..122) | Get-Random -Count 20 | ForEach-Object { [char]$_ })
$adminPwd = Read-Host "Mot de passe PROVISOIRE du super administrateur (au moins 10 caracteres, lettres et chiffres)"
$enc = [uri]::EscapeDataString($owner)
@"
DATABASE_OWNER_URL=postgres://postgres:$enc@localhost:5432/sencollecte
DATABASE_URL=postgres://sencollecte_app:$appPwd@localhost:5432/sencollecte
APP_URL=http://localhost:3000
SUPERADMIN_PASSWORD=$adminPwd
ANTHROPIC_API_KEY=
"@ | Set-Content -Encoding ascii .env
Write-Host "Fichier .env cree."

# 4. Installation, base, compilation
npm ci
npm run migrate
npm run seed
npm run build

Write-Host "`nTermine. Ouvrez http://localhost:3000" -ForegroundColor Green
Write-Host "Connexion : superadmin / (le mot de passe provisoire que vous venez de saisir). Il vous sera demande de le changer." -ForegroundColor Green
npm start
