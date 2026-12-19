@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "PYTHONUTF8=1"
if not defined PYTHON_EXE set "PYTHON_EXE=python"
set "LOCAL_ONLY=1"
call "%~dp0启动.cmd"
exit /b %errorlevel%
