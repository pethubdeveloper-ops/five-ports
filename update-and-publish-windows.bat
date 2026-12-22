@echo off
setlocal
cd /d "%~dp0"
title Update and publish Five Ports
if exist ".git" (
  echo This folder is a Git copy. Use git pull instead, then run publish-to-internet-windows.bat.
  pause
  exit /b 1
)
echo Getting the newest version of the game...
set "TMPD=%TEMP%\five-ports-update"
if exist "%TMPD%" rmdir /s /q "%TMPD%"
mkdir "%TMPD%"
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ErrorActionPreference='Stop'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; $ProgressPreference='SilentlyContinue'; Invoke-WebRequest 'https://github.com/pethubdeveloper-ops/five-ports/archive/refs/heads/main.zip' -OutFile '%TMPD%\new.zip' -UseBasicParsing; Expand-Archive '%TMPD%\new.zip' '%TMPD%\new'"
if errorlevel 1 goto failed
if not exist "%TMPD%\new\five-ports-main\worker.js" goto failed
robocopy "%TMPD%\new\five-ports-main" "%~dp0." /E /XF update-and-publish-windows.bat /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto failed
rmdir /s /q "%TMPD%"
echo Updated. Publishing now...
call "%~dp0publish-to-internet-windows.bat"
exit /b
:failed
echo.
echo The update did not finish, so nothing was published. Check your internet and try again.
pause
exit /b 1
