@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PYTHONUTF8=1"
if not defined PYTHON_EXE set "PYTHON_EXE=python"
if not defined TEST_PORT set "TEST_PORT=28117"
node test.cjs
exit /b %errorlevel%
