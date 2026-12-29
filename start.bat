@echo off
cd /d "%~dp0"
where node >nul 2>nul || set "PATH=C:\Program Files\nodejs;%PATH%"
if not exist node_modules call npm install
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i=0; $i -lt 90; $i++) { try { Invoke-WebRequest -UseBasicParsing http://localhost:5173/api/health -TimeoutSec 60 | Out-Null; Start-Process http://localhost:5173; break } catch { Start-Sleep 1 } }"
call npm run dev
pause
