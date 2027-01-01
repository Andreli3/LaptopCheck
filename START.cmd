@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title LaptopCheck
if exist "runtime\node.exe" (
  "runtime\node.exe" "app\server.js"
) else (
  where node.exe >nul 2>&1
  if errorlevel 1 (
    echo Для запуска исходного кода нужен Node.js 24 x64 или runtime\node.exe.
    pause
    exit /b 1
  )
  node.exe "app\server.js"
)
if errorlevel 1 pause
