@echo off
cd /d "%~dp0"
node portable.mjs
if errorlevel 1 pause
