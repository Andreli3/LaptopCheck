@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
if not exist "optional\LibreHardwareMonitor\LibreHardwareMonitor.exe" (
  echo LibreHardwareMonitor не установлен в папку optional. См. docs\optional-tools.md.
  pause
  exit /b 1
)
echo Дополнительный монитор температур. На чужом ноутбуке получите разрешение.
echo Не отключайте защиту Windows и не ставьте драйверы без согласия владельца.
echo Нажмите любую клавишу для запуска или закройте окно для отмены.
pause >nul
start "" "%~dp0optional\LibreHardwareMonitor\LibreHardwareMonitor.exe"
