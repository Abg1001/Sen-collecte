@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Fermez d abord le serveur (fenetre SEN Collecte), puis
pause
call npm run reset-admin
pause
