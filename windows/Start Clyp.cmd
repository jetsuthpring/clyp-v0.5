@echo off
rem Starts Clyp (the editing engine and the app) and opens it in the browser.
cd /d "%~dp0"
set CHERE_INVOKING=1
"%~dp0runtime\git\bin\bash.exe" -l start-clyp.sh %*
if errorlevel 1 pause
