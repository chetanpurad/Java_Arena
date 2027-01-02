@echo off
cd /d "%~dp0.."
node scripts\loadtest.mjs %*
pause
