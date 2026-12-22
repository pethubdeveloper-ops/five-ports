@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist node_modules call npm install
where cloudflared >nul 2>nul
if not errorlevel 1 goto play
if exist "%~dp0cloudflared.exe" goto play
if exist "%ProgramFiles(x86)%\cloudflared\cloudflared.exe" goto play
if exist "%ProgramFiles%\cloudflared\cloudflared.exe" goto play
if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\cloudflared.exe" goto play
echo First time only: installing Cloudflare Tunnel, the free tool that makes the public link.
winget install -e --id Cloudflare.cloudflared
:play
set OPEN_BROWSER_ONLINE=1
node play-online.js
pause
