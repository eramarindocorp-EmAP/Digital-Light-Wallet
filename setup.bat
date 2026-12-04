@echo off
setlocal
cd /d "%~dp0"
title Digital Light Wallet - Deployment Wizard
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js belum terpasang. Instal Node.js versi 18 atau lebih baru.
  pause
  exit /b 1
)
node deploy-all.js
if errorlevel 1 echo Deployment wizard berhenti. Periksa pesan di atas.
pause
endlocal
