@echo off
setlocal
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo Setting up the control bridge (admin)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm 'https://raw.githubusercontent.com/vdovets/Stratum/main/infra/dsh-laptop/windows/control-bridge.ps1' -UseBasicParsing | iex"
echo.
echo Done. Press any key to close.
pause >nul
