@echo off
setlocal
chcp 65001 >nul
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
if "%~1"=="" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0bridge.ps1" -All
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0bridge.ps1" %*
)
if errorlevel 1 pause
