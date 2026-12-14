<#
.SYNOPSIS
  Windows-сторона моста «ноутбук → сервер»: демон MCP и обратный SSH-туннель.

.DESCRIPTION
  dgs — приложение Windows, поэтому сенсор Perplexity живёт здесь же:
  `pwm serve-mcp` поднимает MCP на 127.0.0.1:8000, а обратный туннель отдаёт его
  серверу на 172.20.0.1:8410 и заодно пускает агента с сервера по SSH (8411).

  Публичных портов нет: туннель идёт изнутри наружу, правило файрвола для 22/tcp
  включать не нужно.

.EXAMPLE
  .\bridge.ps1 -Status      # что поднято, чего не хватает
  .\bridge.ps1 -All         # сенсор + туннель (окно держать открытым)
  .\bridge.ps1 -InstallTask # автозапуск при входе в систему
#>
param(
  [switch]$All,
  [switch]$Sensor,
  [switch]$Tunnel,
  [switch]$Status,
  [switch]$InstallTask,
  [string]$ServerHost = '82.23.177.216',
  [int]$ServerPort = 2222,
  [string]$ServerUser = 'agent',
  [string]$KeyPath = "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de",
  [string]$BridgeIp = '172.20.0.1',
  [int]$McpPort = 8410,
  [int]$SshBackPort = 8411,
  [int]$LocalMcpPort = 8000
)

$ErrorActionPreference = 'Stop'

function Write-Step($text) { Write-Host "== $text" }
function Test-Command($name) { $null -ne (Get-Command $name -ErrorAction SilentlyContinue) }

function Show-Status {
  Write-Step 'состояние'
  if (Test-Command pwm) {
    $version = (& pwm --version 2>$null | Select-Object -First 1)
    Write-Host ("pwm:            {0}" -f $version)
  } else {
    Write-Host 'pwm:            нет (uv tool install perplexity-web-mcp-cli)'
  }

  $listening = @()
  if (Test-Command Get-NetTCPConnection) {
    $listening = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
      Where-Object { $_.LocalPort -in @($LocalMcpPort) }
  }
  Write-Host ("MCP на :{0}:    {1}" -f $LocalMcpPort, $(if ($listening) { 'слушает' } else { 'не слушает' }))

  Write-Host ("ключ:           {0}" -f $(if (Test-Path $KeyPath) { 'есть' } else { "нет ($KeyPath)" }))
  Write-Host ("sshd (обратный доступ): {0}" -f $(try {
      (Get-Service sshd -ErrorAction Stop).Status
    } catch { 'не установлен' }))
}

function Start-Sensor {
  if (-not (Test-Command pwm)) {
    throw 'pwm не установлен: uv tool install perplexity-web-mcp-cli'
  }
  Write-Step "сенсор: pwm serve-mcp на 127.0.0.1:$LocalMcpPort"
  # Коннекторы аккаунта выключены: иначе любой локальный агент видит данные
  # корпоративных коннекторов (см. infra/laptop-bridge/README.md).
  $env:PWM_CONNECTORS_ENABLED = '0'
  & pwm serve-mcp --transport streamable-http
}

function Start-Tunnel {
  if (-not (Test-Path $KeyPath)) { throw "нет ключа: $KeyPath" }
  if (-not (Test-Command ssh)) { throw 'нет ssh.exe (компонент OpenSSH Client в Windows)' }
  Write-Step "туннель: $BridgeIp`:$McpPort -> 127.0.0.1`:$LocalMcpPort, $BridgeIp`:$SshBackPort -> 127.0.0.1:22"
  & ssh -N -T `
    -o ExitOnForwardFailure=yes `
    -o ServerAliveInterval=30 `
    -o ServerAliveCountMax=3 `
    -R "$BridgeIp`:$McpPort`:127.0.0.1`:$LocalMcpPort" `
    -R "$BridgeIp`:$SshBackPort`:127.0.0.1:22" `
    -i $KeyPath -p $ServerPort "$ServerUser@$ServerHost"
}

function Install-Task {
  $self = $PSCommandPath
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$self`" -All"
  $trigger = New-ScheduledTaskTrigger -AtLogOn
  Register-ScheduledTask -TaskName 'dsh-laptop-bridge' -Action $action -Trigger $trigger `
    -Description 'Мост «ноутбук → сервер»: сенсор Perplexity и обратный SSH-туннель' -Force | Out-Null
  Write-Host 'готово: задача dsh-laptop-bridge при входе в систему (сенсор + туннель)'
}

if ($Status -or (-not $All -and -not $Sensor -and -not $Tunnel -and -not $InstallTask)) {
  Show-Status
  return
}

if ($InstallTask) { Install-Task; return }

if ($All) {
  # Сенсор в отдельном окне, туннель — в этом: так видно, что именно упало.
  Start-Process powershell.exe -ArgumentList @(
    '-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit',
    '-File', $PSCommandPath, '-Sensor'
  ) | Out-Null
  Start-Sleep -Seconds 3
  Start-Tunnel
  return
}

if ($Sensor) { Start-Sensor; return }
if ($Tunnel) { Start-Tunnel; return }
