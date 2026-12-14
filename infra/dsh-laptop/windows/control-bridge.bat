@echo off
setlocal
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo Setting up the control bridge (admin)...
powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='https://raw.githubusercontent.com/vdovets/Stratum/main/infra/dsh-laptop/windows/control-bridge.ps1'; $s=$null; for($i=0;$i -lt 3 -and -not $s;$i++){ try { $s=(Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 20).Content } catch { Start-Sleep -Seconds 3 } }; if(-not $s){ Write-Host 'No internet or GitHub unreachable: script not downloaded.'; exit 1 }; Invoke-Expression $s"
echo.
pause
