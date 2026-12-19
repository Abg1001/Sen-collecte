@echo off
chcp 65001 >nul
title SEN Collecte
cd /d "%~dp0"

if exist .env findstr /b /i /c:"DATABASE_URL" .env >nul 2>&1 && (
  echo ATTENTION : un fichier .env existe, l'application chercherait PostgreSQL.
  echo Renommez-le en .env.ancien puis relancez ce fichier.
  pause
  exit /b 1
)

echo [1/3] Verification des composants ^(rapide si deja installes^)...
call npm install --no-audit --no-fund
if errorlevel 1 ( echo Echec de l'installation. & pause & exit /b 1 )

rem On reconstruit l'application a chaque nouvelle version du dossier.
set "STAMP=.next\version.txt"
for /f %%v in ('node scripts/version.mjs') do set "VER=%%v"
set "NEED=1"
if exist "%STAMP%" ( findstr /x /c:"%VER%" "%STAMP%" >nul 2>&1 && set "NEED=0" )
if not exist ".next\BUILD_ID" set "NEED=1"
if "%NEED%"=="1" (
  echo [2/3] Preparation de l'application, patientez 1 a 2 minutes...
  if exist .next rmdir /s /q .next
  call npm run build
  if errorlevel 1 ( echo Echec de la preparation. & pause & exit /b 1 )
  >".next\version.txt" echo %VER%
)

echo [3/3] Demarrage.
echo.
echo SEN Collecte : ouvrez http://localhost:3000
echo Premier lancement : mot de passe provisoire dans data\mot-de-passe-initial.txt
echo Pour arreter : fermez cette fenetre.
echo.
call npm start
pause
