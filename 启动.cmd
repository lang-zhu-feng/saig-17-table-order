@echo off
setlocal
set "LOCAL_ONLY=1"
chcp 65001 >nul
cd /d "%~dp0"
set "PYTHONUTF8=1"
if not defined PYTHON_EXE set "PYTHON_EXE=python"
if not defined LOCAL_ONLY set "LOCAL_ONLY=1"
"%PYTHON_EXE%" -B -S -c "import sys, sqlite3; assert sys.version_info >= (3,10);sys.path.insert(0,'vendor');import qrcode"
if errorlevel 1 (
  echo 请安装 Python 3.10 或更高版本并加入 PATH，检查 vendor 目录，或设置 PYTHON_EXE。
  if not defined SAIG_HEADLESS pause
  exit /b 1
)
"%PYTHON_EXE%" -B -S launch.py
if errorlevel 1 (
  if not defined SAIG_HEADLESS pause
  exit /b 1
)
