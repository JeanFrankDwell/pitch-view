@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 goto failed
node build.mjs || goto failed
node --env-file-if-exists=.env start.mjs
exit /b
:failed
echo Please install Node.js 24 and run from the project directory.
pause
