@echo off
cd /d "%~dp0"
title Publish Five Ports
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Get the LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)
node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=19)?0:1)"
if errorlevel 1 (
  echo Your Node.js is too old for publishing. Get the newest LTS version from https://nodejs.org and try again.
  pause
  exit /b 1
)
set WRANGLER_SEND_METRICS=false
echo Getting the publishing tool. The first time takes a few minutes...
if not exist node_modules\qrcode call npm install
if errorlevel 1 goto failed
call npx --yes wrangler@4.176.2 whoami 2>nul | findstr /i "logged in" | findstr /i /v "not logged" >nul
if not errorlevel 1 goto publish
echo.
echo Your browser will open now. Sign in to Cloudflare, or create a free account.
echo Confirm your email address first, then press Allow.
echo.
call npx --yes wrangler@4.176.2 login
if errorlevel 1 goto failed
:publish
echo.
echo Publishing. If it asks for a workers.dev name, type a short one, like your own name.
echo.
call npx --yes wrangler@4.176.2 deploy
if errorlevel 1 goto failed
echo.
echo ==============================================
echo  DONE. Your link is the line above that ends in workers.dev
echo  It works with this laptop turned off.
echo  A brand new link can need a few minutes before it opens.
echo ==============================================
pause
exit /b 0
:failed
echo.
echo It did not finish. Take a photo of this window and send it to Claude.
pause
exit /b 1
