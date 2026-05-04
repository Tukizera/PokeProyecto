@echo off
cd /d "%~dp0prodex-desktop"
echo Compilando ProDex portable, esto puede tardar unos minutos...
npm run dist:portable
echo.
echo Listo! El archivo esta en: prodex-desktop\release\ProDex-portable.exe
pause
