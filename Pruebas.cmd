@echo off
cd /d "%~dp0"
node --test test.mjs studio.test.mjs public.test.mjs changes.test.mjs multi.test.mjs release.test.mjs sync.test.mjs migrate.test.mjs providers.test.mjs && node smoke.cjs && node multi-ui.cjs
pause
