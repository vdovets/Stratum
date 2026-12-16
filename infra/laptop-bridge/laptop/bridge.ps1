<#
.SYNOPSIS
  Windows-сторона моста «ноутбук → сервер»: демон MCP и обратный SSH-туннель.

.DESCRIPTION
  dgs — приложение Windows, поэтому сенсор Perplexity живёт здесь же:
  `pwm serve-mcp` поднимает MCP на 127.0.0.1:8000, а обратный туннель отдаёт его
  серверу на 172.20.0.1:8410 и заодно пускает агента с сервера по SSH (8411).

  Тот же ssh даёт ноутбуку вход к серверным сервисам без публикации портов:
  127.0.0.1:1080 — SOCKS5 (через него виден 3x-ui на 127.0.0.1:2053),
  127.0.0.1:13389 — RDP до 127.0.0.1:3389 (XRDP после установки).

  Публичных портов нет: туннель идёт изнутри наружу, правило файрвола для 22/tcp
  включать не нужно.
.EXAMPLE
  .\bridge.bat -Status      # что поднято, чего не хватает (и есть ли задача/туннель)
  .\bridge.bat              # = -All: сенсор + туннель; туннель переподключается сам
  .\bridge.bat -InstallTask # автозапуск при входе в Windows (батарея разрешена)
  .\bridge.bat -Stop        # остановить pwm и ssh моста
  .\bridge.bat -RemoveTask  # снять задачу автозапуска
#>
param(
  [switch]$All,
  [switch]$Sensor,
  [switch]$Tunnel,
  [switch]$Status,
  [switch]$InstallTask,
  [switch]$Stop,
  [switch]$RemoveTask,
  [string]$ServerHost = '82.23.177.216',
  [int]$ServerPort = 2222,
  [string]$ServerUser = 'agent',
  [string]$KeyPath = "$env:USERPROFILE\.ssh\id_ed25519_hostkey_de",
  [string]$BridgeIp = '172.20.0.1',
  [int]$McpPort = 8410,
  [int]$SshBackPort = 8411,
  [int]$LocalMcpPort = 8000,
  [int]$SocksPort = 1080,
  [int]$RdpPort = 13389
)
$BatPath = if ($env:DSH_BRIDGE_BAT) { $env:DSH_BRIDGE_BAT } else { $PSCommandPath }

$ErrorActionPreference = 'Stop'

function Write-Step($text) { Write-Host "== $text" }
function Test-Command($name) { $null -ne (Get-Command $name -ErrorAction SilentlyContinue) }

function Resolve-Pwm {
  if (Test-Command pwm) { return 'pwm' }
  if (Test-Command uv) {
    try {
      $bin = (& uv tool dir --bin 2>$null | Select-Object -First 1)
      if ($bin -and (Test-Path $bin)) {
        $env:Path = "$bin;$env:Path"
        if (Test-Command pwm) { return 'pwm' }
      }
    } catch { }
  }
  return $null
}

function Test-McpPort {
  if (-not (Test-Command Get-NetTCPConnection)) { return $false }
  $listening = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -eq $LocalMcpPort }
  return [bool]$listening
}

function Test-LocalPort([int]$port) {
  if (-not (Test-Command Get-NetTCPConnection)) { return $false }
  $listening = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -eq $port }
  return [bool]$listening
}

function Show-Status {
  Write-Step 'состояние'
  $pwm = Resolve-Pwm
  if ($pwm) {
    $version = (& $pwm --version 2>$null | Select-Object -First 1)
    Write-Host ("pwm:            {0}" -f $version)
  } else {
    Write-Host 'pwm:            нет (uv tool install perplexity-web-mcp-cli)'
  }
  Write-Host ("MCP на :{0}:    {1}" -f $LocalMcpPort, $(if (Test-McpPort) { 'слушает' } else { 'не слушает' }))
  Write-Host ("ключ:           {0}" -f $(if (Test-Path $KeyPath) { 'есть' } else { "нет ($KeyPath)" }))
  Write-Host ("sshd (обратный доступ): {0}" -f $(try {
      (Get-Service sshd -ErrorAction Stop).Status
    } catch { 'не установлен' }))
  if (Test-Command Get-CimInstance) {
    $needle = "$BridgeIp`:$McpPort`:127.0.0.1`:$LocalMcpPort"
    $tun = Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and $_.CommandLine -match [regex]::Escape($needle) }
    Write-Host ("туннель:        {0}" -f $(if ($tun) { 'ssh запущен' } else { 'нет' }))
  }
  Write-Host ("локально:       socks 127.0.0.1:{0} {1}, RDP 127.0.0.1:{2} {3}" -f $SocksPort, $(if (Test-LocalPort $SocksPort) { 'слушает' } else { 'не слушает' }), $RdpPort, $(if (Test-LocalPort $RdpPort) { 'слушает' } else { 'не слушает' }))
  $task = Get-ScheduledTask -TaskName 'dsh-laptop-bridge' -ErrorAction SilentlyContinue
  Write-Host ("задача:         {0}" -f $(if ($task) { [string]$task.State } else { 'нет (bridge.bat -InstallTask)' }))
}

function Start-Sensor {
  $pwm = Resolve-Pwm
  if (-not $pwm) { throw 'pwm не установлен: uv tool install perplexity-web-mcp-cli' }
  Write-Step "сенсор: pwm serve-mcp на 127.0.0.1:$LocalMcpPort"
  # Коннекторы аккаунта выключены: иначе любой локальный агент видит данные
  # корпоративных коннекторов (см. infra/laptop-bridge/README.md).
  $env:PWM_CONNECTORS_ENABLED = '0'
  & $pwm serve-mcp --transport streamable-http
}

function Start-Tunnel {
  if (-not (Test-Path $KeyPath)) { throw "нет ключа: $KeyPath" }
  if (-not (Test-Command ssh)) { throw 'нет ssh.exe (компонент OpenSSH Client в Windows)' }
  $localForwards = -not ((Test-LocalPort $SocksPort) -or (Test-LocalPort $RdpPort))
  if ($localForwards) {
    Write-Step "туннель: $BridgeIp`:$McpPort -> 127.0.0.1`:$LocalMcpPort, $BridgeIp`:$SshBackPort -> 127.0.0.1:22; локально socks 127.0.0.1:$SocksPort, RDP 127.0.0.1:$RdpPort"
  } else {
    Write-Host "внимание: локальный порт $SocksPort или $RdpPort занят — туннель поднимается только для сенсора (без SOCKS/RDP)"
    Write-Step "туннель: $BridgeIp`:$McpPort -> 127.0.0.1`:$LocalMcpPort, $BridgeIp`:$SshBackPort -> 127.0.0.1:22"
  }
  $sshArgs = @('-N', '-T', '-o', 'ExitOnForwardFailure=yes', '-o', 'ServerAliveInterval=30', '-o', 'ServerAliveCountMax=3')
  if ($localForwards) {
    $sshArgs += @('-L', "127.0.0.1`:$RdpPort`:127.0.0.1:3389", '-D', "127.0.0.1`:$SocksPort")
  }
  $sshArgs += @('-R', "$BridgeIp`:$McpPort`:127.0.0.1`:$LocalMcpPort", '-R', "$BridgeIp`:$SshBackPort`:127.0.0.1:22", '-i', $KeyPath, '-p', "$ServerPort", "$ServerUser@$ServerHost")
  & ssh @sshArgs
}

function Stop-Tunnel {
  # Убираем только ssh-туннели моста (по строке проброса), чтобы не плодить старые.
  if (Test-Command Get-CimInstance) {
    $needle = "$BridgeIp`:$McpPort`:127.0.0.1`:$LocalMcpPort"
    Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and $_.CommandLine -match [regex]::Escape($needle) } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
}

function Stop-Sensor {
  if (Test-Command Get-CimInstance) {
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -and $_.CommandLine -match 'serve-mcp' } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  }
}

function Install-Task {
  $bat = $env:DSH_BRIDGE_BAT
  $self = if ($bat) { $bat } else { $PSCommandPath }
  $user = "$env:USERDOMAIN\$env:USERNAME"
  $arg = if ($bat) { "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -Command `"& '$self' -All`"" } else { "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$self`" -All" }
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument $arg
  $trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
  $principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Highest
  $settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName 'dsh-laptop-bridge' -Action $action -Trigger $trigger `
    -Principal $principal -Settings $settings `
    -Description 'Мост «ноутбук → сервер»: сенсор Perplexity и обратный SSH-туннель' -Force | Out-Null
  Write-Host 'готово: задача dsh-laptop-bridge при входе пользователя в Windows (сенсор + туннель, работает от батареи)'
}

function Remove-Task {
  Unregister-ScheduledTask -TaskName 'dsh-laptop-bridge' -Confirm:$false -ErrorAction SilentlyContinue
  Write-Host 'задача dsh-laptop-bridge снята'
}

if ($Status -or (-not $All -and -not $Sensor -and -not $Tunnel -and -not $InstallTask -and -not $Stop -and -not $RemoveTask)) {
  Show-Status
  return
}

if ($InstallTask) { Install-Task; return }
if ($RemoveTask) { Remove-Task; return }
if ($Stop) { Stop-Tunnel; Stop-Sensor; Write-Host 'мост остановлен (pwm и ssh моста); задача не тронута — снять: -RemoveTask'; return }

if ($All) {
  if (-not (Resolve-Pwm)) { throw 'pwm не установлен: uv tool install perplexity-web-mcp-cli' }
  if (-not (Test-Path $KeyPath)) { throw "нет ключа: $KeyPath" }
  if (-not (Test-Command ssh)) { throw 'нет ssh.exe (компонент OpenSSH Client в Windows)' }
  Stop-Tunnel
  if (Test-McpPort) {
    Write-Host "MCP уже слушает :$LocalMcpPort — сенсор не перезапускаю"
  } else {
    # Сенсор в отдельном окне: видно его лог; при падении окно остаётся (-NoExit).
    if ($env:DSH_BRIDGE_BAT) {
      Start-Process -FilePath 'cmd.exe' -ArgumentList '/k', "`"$BatPath`" -Sensor" | Out-Null
    } else {
      Start-Process powershell.exe -ArgumentList @(
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-NoExit',
        '-File', $PSCommandPath, '-Sensor'
      ) | Out-Null
    }
    Start-Sleep -Seconds 3
  }
  # Туннель ведём в этом окне и переподключаем при обрыве (Ctrl+C — остановить).
  while ($true) {
    try { Start-Tunnel } catch { Write-Host ("туннель: " + $_.Exception.Message) }
    Write-Host 'туннель завершился — переподключаюсь через 5 с (Ctrl+C — остановить)'
    Start-Sleep -Seconds 5
  }
}

if ($Sensor) { Start-Sensor; return }
if ($Tunnel) { Start-Tunnel; return }
