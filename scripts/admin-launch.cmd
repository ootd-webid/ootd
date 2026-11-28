@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js 22 atau lebih baru diperlukan. Unduh dari https://nodejs.org/
  pause
  exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<22)process.exit(1)"
if errorlevel 1 (
  echo Perbarui Node.js ke versi 22 atau lebih baru.
  pause
  exit /b 1
)
node server.cjs --open
if errorlevel 1 pause
endlocal
